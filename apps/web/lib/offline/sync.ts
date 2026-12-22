import { api } from "@/lib/api";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";
import { db, type OutboxItem, outboxKey } from "./db";

// Sends the outbox to the idempotent `POST /sync` endpoint (PRD §20.1). Runs after each write
// (debounced), when the device comes back online and when the app returns to the foreground.
// Failed batches back off exponentially with jitter. An item leaves the outbox only after the
// server answers for it, and only if it wasn't changed again while the batch was in flight.

const BATCH_SIZE = 100;
const DEBOUNCE_MS = 400;
const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 5 * 60_000;

let currentUser: string | null = null;
let inFlight: Promise<void> | null = null;
let again = false;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** The user the sync loop currently works for, or null when signed out. */
export function syncUser(): string | null {
  return currentUser;
}

function schedule(delay: number) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    void run();
  }, delay);
}

/** Starts a sync soon. Safe to call often; while backing off after a failure it waits. */
export function requestSync(): void {
  if (!currentUser) return;
  if (inFlight) {
    again = true;
    return;
  }
  if (failures > 0 && timer !== undefined) return;
  schedule(DEBOUNCE_MS);
}

/** True only while the signed-in session still belongs to `clientId`. */
async function sessionIs(clientId: string): Promise<boolean> {
  if (currentUser !== clientId) return false;
  if (!isAuthConfigured) return true;
  const { data } = await getSupabase().auth.getSession();
  return data.session?.user.id === clientId;
}

type SyncRecords = Parameters<typeof api.sync.$post>[0]["json"]["records"];
type BatchResult = "sent" | "failed" | "invalid" | "waiting";

/** The record to send for an outbox item, or undefined when it's gone or someone else's. */
async function recordFor(
  clientId: string,
  item: OutboxItem,
): Promise<SyncRecords[number] | undefined> {
  const mine = <T extends { clientId: string }>(row: T | undefined) =>
    row && row.clientId === clientId ? row : undefined;
  switch (item.kind) {
    case "foodEntry": {
      const row = mine(await db.foodEntries.get(item.id));
      if (!row) return undefined;
      const { clientId: _c, ...entry } = row;
      return { kind: "foodEntry", ...entry };
    }
    case "nutritionCheckIn": {
      const row = mine(await db.checkIns.get(item.id));
      if (!row) return undefined;
      const { clientId: _c, ...checkIn } = row;
      return { kind: "nutritionCheckIn", ...checkIn };
    }
    case "favoriteMeal": {
      const row = mine(await db.favoriteMeals.get(item.id));
      if (!row) return undefined;
      const { clientId: _c, ...favorite } = row;
      return { kind: "favoriteMeal", ...favorite };
    }
    case "workoutSession": {
      const row = mine(await db.workoutSessions.get(item.id));
      if (!row) return undefined;
      // Where live mode is on this device (exercise, rest, swaps, the summary's PRs) isn't part of
      // the record.
      const {
        clientId: _c,
        focus: _f,
        rest: _r,
        swaps: _s,
        prs: _p,
        pulseSkipped: _k,
        ...session
      } = row;
      // Sessions saved before the readiness pulse existed have no readiness fields.
      return {
        kind: "workoutSession",
        ...session,
        readinessEnergy: session.readinessEnergy ?? null,
        readinessSoreness: session.readinessSoreness ?? null,
      };
    }
    case "note": {
      const row = mine(await db.notes.get(item.id));
      if (!row) return undefined;
      // When it was written stays on this device; the server keeps its own.
      const { clientId: _c, createdAt: _t, ...note } = row;
      return { kind: "note", ...note };
    }
    case "exerciseAvailability": {
      const row = mine(await db.availability.get(item.id));
      // A row saved before gyms (free text) has no lists; the server already turned its text
      // into a gym, so it isn't sent.
      if (!row || row.updatedAt === null || !row.gymIds || !row.notGymIds) return undefined;
      return {
        kind: "exerciseAvailability",
        id: row.exerciseId,
        gymIds: row.gymIds,
        notGymIds: row.notGymIds,
        updatedAt: row.updatedAt,
      };
    }
    case "loggedSet": {
      const row = mine(await db.loggedSets.get(item.id));
      if (!row) return undefined;
      const { clientId: _c, ...set } = row;
      // Sets saved before swaps or timed sets existed lack those fields.
      return {
        kind: "loggedSet",
        ...set,
        durationSeconds: set.durationSeconds ?? null,
        prescribedDurationSeconds: set.prescribedDurationSeconds ?? null,
        swappedFromExerciseId: set.swappedFromExerciseId ?? null,
      };
    }
  }
}

async function post(clientId: string, items: OutboxItem[]): Promise<BatchResult> {
  const records: SyncRecords = [];
  for (const item of items) {
    const record = await recordFor(clientId, item);
    if (record) records.push(record);
  }
  // A set or note whose session the server hasn't stored yet stays queued and is sent again.
  const waiting = new Set<string>();
  if (records.length > 0) {
    // The server files records under the token's user, so never send one user's rows with
    // another user's session (a sign-out and sign-in can land mid-run).
    if (!(await sessionIs(clientId))) return "failed";
    const res = await api.sync.$post({ json: { records } });
    if (res.status === 422) return "invalid";
    if (!res.ok) return "failed";
    for (const result of (await res.json()).results) {
      if (result.status !== "retry") continue;
      // An exercise's availability goes out under its exercise id; its outbox item is keyed by
      // `${clientId}:${exerciseId}`.
      const id = result.kind === "exerciseAvailability" ? `${clientId}:${result.id}` : result.id;
      waiting.add(outboxKey(result.kind, id));
    }
  }
  // Drop each answered item unless it was queued again after this batch was read.
  await db.transaction("rw", db.outbox, async () => {
    for (const item of items) {
      if (waiting.has(item.key)) continue;
      const current = await db.outbox.get(item.key);
      if (current && current.rev === item.rev) await db.outbox.delete(item.key);
    }
  });
  // Nothing moved: wait and back off instead of sending the same batch again at once.
  return waiting.size > 0 && waiting.size === items.length ? "waiting" : "sent";
}

/**
 * Sends a batch. When the server can't read it, halves it until the unreadable record is alone,
 * and drops only that one, so one bad record never blocks or discards the others.
 */
async function sendBatch(clientId: string, items: OutboxItem[]): Promise<boolean> {
  const result = await post(clientId, items);
  if (result !== "invalid") return result === "sent";
  if (items.length === 1) {
    await db.outbox.delete(items[0]!.key);
    return true;
  }
  const half = Math.ceil(items.length / 2);
  return (
    (await sendBatch(clientId, items.slice(0, half))) &&
    (await sendBatch(clientId, items.slice(half)))
  );
}

async function loop(clientId: string): Promise<void> {
  try {
    for (;;) {
      // Stop if the signed-in user changed since this run started.
      if (syncUser() !== clientId) return;
      const items = await db.outbox
        .where("clientId")
        .equals(clientId)
        .sortBy("queuedAt")
        .then((all) => all.slice(0, BATCH_SIZE));
      if (items.length === 0) break;
      if (!(await sendBatch(clientId, items))) throw new Error("sync_failed");
    }
    failures = 0;
  } catch {
    if (currentUser !== clientId) return;
    failures += 1;
    const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (failures - 1));
    schedule(delay / 2 + Math.random() * (delay / 2));
  }
}

function run(): Promise<void> {
  const clientId = currentUser;
  if (!clientId) return Promise.resolve();
  if (inFlight) return inFlight;
  if (typeof navigator !== "undefined" && !navigator.onLine) return Promise.resolve();
  again = false;
  inFlight = loop(clientId).finally(() => {
    inFlight = null;
    if (again) requestSync();
  });
  return inFlight;
}

/** Sends everything pending now, for example before signing out. Resolves false if it couldn't. */
export async function flushSync(): Promise<boolean> {
  const clientId = currentUser;
  if (!clientId) return true;
  failures = 0;
  // Wait for a run already going, then run once more for anything queued meanwhile.
  await run();
  await run();
  return (await db.outbox.where("clientId").equals(clientId).count()) === 0;
}

/**
 * Sends pending writes now, returning once synced or after `timeoutMs` so slow networks never
 * block navigation. Resolves immediately when offline.
 */
export function flushSyncQuick(timeoutMs = 1_500): Promise<boolean> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return Promise.resolve(false);
  return new Promise((resolve) => {
    const done = setTimeout(() => resolve(false), timeoutMs);
    void flushSync().then(
      (ok) => {
        clearTimeout(done);
        resolve(ok);
      },
      () => {
        clearTimeout(done);
        resolve(false);
      },
    );
  });
}

function onOnline() {
  failures = 0;
  requestSync();
}

function onWake() {
  if (document.visibilityState === "visible") requestSync();
}

/**
 * Stops sending for the signed-in user and waits (briefly) for a batch already on its way.
 * Returns a function that starts again. Used while the account is being deleted, so nothing sent
 * late can bring it back.
 */
export async function pauseSync(): Promise<() => void> {
  const paused = currentUser;
  currentUser = null;
  clearTimeout(timer);
  timer = undefined;
  await Promise.race([
    inFlight?.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  return () => {
    if (!paused || currentUser !== null) return;
    currentUser = paused;
    failures = 0;
    requestSync();
  };
}

/** Points the sync loop at the signed-in user, or stops it with null. Returns a cleanup. */
export function startSync(clientId: string | null): () => void {
  currentUser = clientId;
  failures = 0;
  if (!clientId) return () => {};
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onWake);
  requestSync();
  return () => {
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onWake);
    clearTimeout(timer);
    timer = undefined;
    if (currentUser === clientId) currentUser = null;
  };
}
