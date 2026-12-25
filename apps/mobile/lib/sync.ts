import type { Session } from "@supabase/supabase-js";
import { api, as } from "./api";
import { outbox } from "./db";
import type { Send } from "./outbox";
import { onReconnect } from "./reconnect";
import { currentSession } from "./supabase";

// Sends the outbox to the idempotent `POST /sync` (PRD §20.1): after each write, when the phone
// is back online and when the app returns to the screen. Failures back off with jitter.

const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 5 * 60_000;

/** Hears about each try, and whether it sent a workout that was started, finished or removed. */
type SyncListener = (sentWorkout: boolean) => void;

let inFlight: { clientId: string; run: Promise<boolean> } | null = null;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Who is signed in while the app syncs by itself. Failed tries are repeated only for them. */
let active: string | null = null;
const listeners = new Set<SyncListener>();
/**
 * Whether a workout session got through, not only sets. It stays true until everything has: the
 * rest of its sets may follow in a later try.
 */
let sentWorkout = false;

const sendAs =
  (session: Session): Send =>
  async (records) => {
    const res = await api.sync.$post({ json: { records } }, as(session));
    if (!res.ok) throw new Error("sync_failed");
    const { results } = await res.json();
    sentWorkout ||= records.some((record) => record.kind === "workoutSession");
    return results;
  };

async function send(clientId: string): Promise<boolean> {
  try {
    const session = await currentSession();
    if (session?.user.id !== clientId) throw new Error("no_session");
    await outbox.flush(clientId, sendAs(session));
    outbox.dropDeleted(clientId);
    failures = 0;
    return true;
  } catch {
    if (active !== clientId) return false;
    failures += 1;
    const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (failures - 1));
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(clientId), delay / 2 + Math.random() * (delay / 2));
    return false;
  }
}

/** Sends everything the person has pending. True once the server has answered for all of it. */
export async function syncNow(clientId: string): Promise<boolean> {
  // A run for someone who has just signed out sends only their records: wait for it, then start.
  if (inFlight && inFlight.clientId !== clientId) {
    await inFlight.run;
    return syncNow(clientId);
  }
  // `flush` reads the queue again before it ends, so a run already going picks up new writes.
  if (!inFlight) {
    clearTimeout(timer);
    const run = send(clientId).then((sent) => {
      inFlight = null;
      for (const listener of listeners) listener(sentWorkout);
      if (sent) sentWorkout = false;
      return sent;
    });
    inFlight = { clientId, run };
  }
  return inFlight.run;
}

/** Resolves once nothing is being sent anymore. */
export async function syncSettled(): Promise<void> {
  await inFlight?.run;
}

/** Calls back after each try. Returns a cleanup. */
export function onSyncTried(listener: SyncListener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Keeps the person's records syncing while the app runs. Returns a cleanup. */
export function startSync(clientId: string): () => void {
  active = clientId;
  const restart = () => {
    failures = 0;
    void syncNow(clientId);
  };
  const stopReconnect = onReconnect(restart);
  restart();
  return () => {
    stopReconnect();
    clearTimeout(timer);
    active = null;
  };
}
