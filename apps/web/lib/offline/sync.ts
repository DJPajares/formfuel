import { api } from "@/lib/api";
import { db, type OutboxItem } from "./db";

// Sends the outbox to the idempotent `POST /sync` endpoint (PRD §20.1). Runs after each write
// (debounced), when the device comes back online and when the app returns to the foreground.
// Failed batches back off exponentially with jitter. An item leaves the outbox only after the
// server answers for it, and only if it wasn't changed again while the batch was in flight.

const BATCH_SIZE = 100;
const DEBOUNCE_MS = 400;
const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 5 * 60_000;

let currentUser: string | null = null;
let running = false;
let again = false;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function schedule(delay: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void run(), delay);
}

/** Starts a sync soon. Safe to call often. */
export function requestSync(): void {
  if (!currentUser) return;
  if (running) {
    again = true;
    return;
  }
  schedule(DEBOUNCE_MS);
}

type SyncRecords = Parameters<typeof api.sync.$post>[0]["json"]["records"];

async function sendBatch(clientId: string, items: OutboxItem[]): Promise<boolean> {
  const records: SyncRecords = [];
  for (const item of items) {
    if (item.kind === "foodEntry") {
      const row = await db.foodEntries.get(item.id);
      if (!row || row.clientId !== clientId) continue;
      const { clientId: _clientId, ...entry } = row;
      records.push({ kind: "foodEntry", ...entry });
    } else {
      const row = await db.favoriteMeals.get(item.id);
      if (!row || row.clientId !== clientId) continue;
      const { clientId: _clientId, ...favorite } = row;
      records.push({ kind: "favoriteMeal", ...favorite });
    }
  }
  if (records.length > 0) {
    const res = await api.sync.$post({ json: { records } });
    if (!res.ok) {
      // A batch the server can't read (422) would block every later change, so drop it.
      if (res.status === 422) {
        await db.outbox.bulkDelete(items.map((i) => i.key));
        return true;
      }
      return false;
    }
  }
  // Drop each sent item unless it was queued again after this batch was read.
  await db.transaction("rw", db.outbox, async () => {
    for (const item of items) {
      const current = await db.outbox.get(item.key);
      if (current && current.rev === item.rev) await db.outbox.delete(item.key);
    }
  });
  return true;
}

async function run(): Promise<void> {
  const clientId = currentUser;
  if (!clientId || running) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  running = true;
  again = false;
  try {
    for (;;) {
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
    failures += 1;
    const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (failures - 1));
    schedule(delay / 2 + Math.random() * (delay / 2));
    return;
  } finally {
    running = false;
  }
  if (again) requestSync();
}

/** Sends everything pending now, for example before signing out. Resolves false if it couldn't. */
export async function flushSync(): Promise<boolean> {
  if (!currentUser) return true;
  await run();
  const left = await db.outbox.where("clientId").equals(currentUser).count();
  return left === 0;
}

function onWake() {
  if (document.visibilityState === "visible") requestSync();
}

/** Points the sync loop at the signed-in user, or stops it with null. Returns a cleanup. */
export function startSync(clientId: string | null): () => void {
  currentUser = clientId;
  failures = 0;
  if (!clientId) return () => {};
  window.addEventListener("online", requestSync);
  document.addEventListener("visibilitychange", onWake);
  requestSync();
  return () => {
    window.removeEventListener("online", requestSync);
    document.removeEventListener("visibilitychange", onWake);
    clearTimeout(timer);
    if (currentUser === clientId) currentUser = null;
  };
}
