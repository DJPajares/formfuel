import { type SetValues, toLocalDateString } from "@formfuel/shared";
import { useSyncExternalStore } from "react";
import { outbox, workouts } from "./db";
import { cancelRestAlert } from "./rest-alert";
import { onSyncTried, syncNow } from "./sync";
import type { Place, Workout } from "./workouts";

// Live workout actions: each saves on the phone, updates the screens that show workouts, and syncs
// in the background.

/** What the screens have read since the last change. */
let answers = new Map<string, unknown>();
const listeners = new Set<() => void>();
function changed() {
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
function useStored<T>(key: string, read: () => T): T {
  return useSyncExternalStore(subscribe, () => {
    if (!answers.has(key)) answers.set(key, read());
    return answers.get(key) as T;
  });
}

export const useOpenWorkout = (clientId: string) =>
  useStored(`open:${clientId}`, () => workouts.open(clientId));

export const useWorkout = (clientId: string, sessionId: string) =>
  useStored(`workout:${clientId}:${sessionId}`, () => workouts.get(clientId, sessionId));

export const useFinishedHere = (clientId: string) =>
  useStored(`finished:${clientId}`, () => workouts.finishedHere(clientId));

export const useWaitingToSync = (clientId: string) =>
  useStored(`waiting:${clientId}`, () => outbox.pendingCount(clientId) > 0);

/** Shows a change to the records and sends it. */
function save(clientId: string) {
  changed();
  void syncNow(clientId);
}

export function startWorkout(clientId: string, ...how: Tail<typeof workouts.start>): void {
  workouts.start(clientId, ...how);
  save(clientId);
}

/** False when the set was already logged. */
export function completeSet(clientId: string, ...set: Tail<typeof workouts.completeSet>): boolean {
  const logged = workouts.completeSet(clientId, ...set);
  if (logged) save(clientId);
  return logged;
}

export function updateSet(clientId: string, set: Workout["sets"][number], values: SetValues): void {
  workouts.updateSet(clientId, set, values);
  save(clientId);
}

export function undoSet(clientId: string, set: Workout["sets"][number]): void {
  workouts.undoSet(clientId, set);
  save(clientId);
}

export function setPlace(sessionId: string, change: Partial<Place>): void {
  workouts.setPlace(sessionId, change);
  changed();
}

export function extendRest(sessionId: string): void {
  workouts.extendRest(sessionId);
  changed();
}

/** Skips the rest, or closes the timer once it is over. */
export function clearRest(sessionId: string): void {
  setPlace(sessionId, { rest: null });
  cancelRestAlert();
}

export function swapExercise(...swap: Parameters<typeof workouts.swap>): void {
  workouts.swap(...swap);
  changed();
}

/** Returns whether the workout was kept: one with nothing logged is removed. */
export function finishWorkout(clientId: string, ...how: Tail<typeof workouts.finish>): boolean {
  const kept = workouts.finish(clientId, ...how);
  cancelRestAlert();
  save(clientId);
  return kept;
}

export function discardWorkout(clientId: string, sessionId: string): void {
  workouts.discard(clientId, sessionId);
  cancelRestAlert();
  save(clientId);
}

export function restartWorkout(clientId: string, sessionId: string): void {
  workouts.restart(clientId, sessionId, toLocalDateString());
  cancelRestAlert();
  save(clientId);
}

type Tail<F extends (first: never, ...rest: never[]) => unknown> =
  Parameters<F> extends [unknown, ...infer Rest] ? Rest : never;
