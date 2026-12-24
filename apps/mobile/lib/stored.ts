import type { Session } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { outbox } from "./db";
import { currentSession, savedAccount } from "./supabase";
import { onSyncTried, syncNow } from "./sync";

// How the screens read the phone's own copy, and how that copy is brought up to date.

/** What the screens have read since the last change. */
let answers = new Map<string, unknown>();
const listeners = new Set<() => void>();
export function changed(): void {
  answers = new Map();
  for (const listener of listeners) listener();
}
// What still waits to sync changes with every try.
onSyncTried(changed);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Reads the phone's copy, once per change. */
export function useStored<T>(key: string, read: () => T): T {
  return useSyncExternalStore(subscribe, () => {
    if (!answers.has(key)) answers.set(key, read());
    return answers.get(key) as T;
  });
}

export const useWaitingToSync = (clientId: string) =>
  useStored(`waiting:${clientId}`, () => outbox.pendingCount(clientId) > 0);

/** Counts the changes made here, to tell whether one was made during a read. */
let writes = 0;

/** Shows a change to the records and sends it. */
export function save(clientId: string): void {
  writes += 1;
  changed();
  void syncNow(clientId);
}

const TRIES = 3;

/**
 * Asks for the server's copy of records the phone keeps too, to take it at once. Null when it
 * can't be had, such as offline: then the phone's copy stands.
 */
export async function askServer<T>(
  clientId: string,
  ask: (session: Session) => Promise<T | null>,
): Promise<T | null> {
  for (let tries = 0; tries < TRIES; tries += 1) {
    // This phone's changes first, so the answer already has them.
    if (!(await syncNow(clientId))) return null;
    const before = writes;
    const session = await currentSession();
    if (session?.user.id !== clientId) return null;
    const answer = await ask(session);
    if (answer === null || savedAccount()?.id !== clientId) return null;
    // A tap meanwhile: the answer may bring back what was just removed, so ask again.
    if (writes === before) return answer;
  }
  return null;
}
