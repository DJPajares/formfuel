import { type SetValues, toLocalDateString } from "@formfuel/shared";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { outbox, workouts } from "./db";
import { cancelRestAlert } from "./rest-alert";
import { api, as } from "./api";
import { currentSession, savedAccount } from "./supabase";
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

/** Counts the changes made here, to tell whether one was made during a read. */
let writes = 0;

/** Shows a change to the records and sends it. */
function save(clientId: string) {
  writes += 1;
  changed();
  void syncNow(clientId);
}

/** How often a workout on screen asks what another device did, next to coming back to it. */
const PULL_EVERY_MS = 60_000;
/** How long opening a day waits to hear of a workout in progress on another device. */
const PULL_WAIT_MS = 1_500;
const PULL_TRIES = 3;

let pulling: { clientId: string; run: Promise<boolean> } | null = null;

/**
 * Takes over a workout in progress from the person's other devices, and what they changed in the
 * one open here. False when it couldn't, such as offline: then this phone's copy stands.
 */
export function pullWorkout(clientId: string): Promise<boolean> {
  if (pulling?.clientId === clientId) return pulling.run;
  const run = pull(clientId)
    .catch(() => false)
    .finally(() => {
      if (pulling?.run === run) pulling = null;
    });
  pulling = { clientId, run };
  return run;
}

async function pull(clientId: string): Promise<boolean> {
  for (let tries = 0; tries < PULL_TRIES; tries += 1) {
    // This phone's changes first, so the answer already has them.
    if (!(await syncNow(clientId))) return false;
    const before = writes;
    const session = await currentSession();
    if (session?.user.id !== clientId) return false;
    const open = workouts.open(clientId);
    const res = await api.clients[":clientId"]["open-workouts"].$get(
      { param: { clientId }, query: open ? { known: open.session.id } : {} },
      as(session),
    );
    if (!res.ok) return false;
    const answer = await res.json();
    if (savedAccount()?.id !== clientId) return false;
    // A tap meanwhile: the answer may bring back what was just removed, so ask again.
    if (writes !== before) continue;
    for (const workout of answer.workouts) workouts.take(clientId, workout);
    // Finished or cancelled elsewhere: its rest alert would come for nothing.
    if (open?.place.rest && workouts.open(clientId)?.session.id !== open.session.id) {
      cancelRestAlert();
    }
    changed();
    if (outbox.pendingCount(clientId) > 0) void syncNow(clientId);
    return true;
  }
  return false;
}

/**
 * Keeps an open workout screen up to date: its screen stays on, so the app never comes back to it.
 * True once the first answer is in, or took too long to wait for.
 */
export function useWatchedWorkout(clientId: string): boolean {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    let active = true;
    const done = () => active && setAsked(true);
    void pullWorkout(clientId).then(done);
    const wait = setTimeout(done, PULL_WAIT_MS);
    const every = setInterval(() => {
      if (AppState.currentState === "active") void pullWorkout(clientId);
    }, PULL_EVERY_MS);
    return () => {
      active = false;
      clearTimeout(wait);
      clearInterval(every);
    };
  }, [clientId]);
  return asked;
}

/**
 * Removes a workout closed with nothing logged, unless another device is logging in it. When that
 * can't be asked, one started on another device stays open.
 */
export async function discardEmpty(clientId: string, sessionId: string): Promise<void> {
  cancelRestAlert();
  const asked = await pullWorkout(clientId);
  const workout = workouts.get(clientId, sessionId);
  if (!workout || workout.sets.length > 0 || (!asked && workout.place.takenOver)) return;
  discardWorkout(clientId, sessionId);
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
