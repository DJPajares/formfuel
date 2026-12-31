import {
  type SetValues,
  toLocalDateString,
  workoutMilestone,
  type WorkoutNoteRecord,
} from "@formfuel/shared";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { outbox, workouts } from "./db";
import { endWorkoutLiveView } from "./live-view";
import { cancelRestAlert } from "./rest-alert";
import { api, as } from "./api";
import type { ClientProgress } from "./progress";
import { readSaved } from "./saved";
import { askServer, changed, save, useStored } from "./stored";
import { syncNow } from "./sync";
import type { Place, Workout } from "./workouts";

// Live workout actions: each saves on the phone, updates the screens that show workouts, and syncs
// in the background.

export const useOpenWorkout = (clientId: string) =>
  useStored(`open:${clientId}`, () => workouts.open(clientId));

export const useWorkout = (clientId: string, sessionId: string) =>
  useStored(`workout:${clientId}:${sessionId}`, () => workouts.get(clientId, sessionId));

export const useFinishedHere = (clientId: string) =>
  useStored(`finished:${clientId}`, () => workouts.finishedHere(clientId));

/** How often a workout on screen asks what another device did, next to coming back to it. */
const PULL_EVERY_MS = 60_000;
/** How long opening a day waits to hear of a workout in progress on another device. */
const PULL_WAIT_MS = 1_500;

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
  let open: Workout | null = null;
  const answer = await askServer(clientId, async (session) => {
    open = workouts.open(clientId);
    const res = await api.clients[":clientId"]["open-workouts"].$get(
      { param: { clientId }, query: open ? { known: open.session.id } : {} },
      as(session),
    );
    return res.ok ? res.json() : null;
  });
  if (!answer) return false;
  const before = open as Workout | null;
  for (const workout of answer.workouts) workouts.take(clientId, workout);
  // Finished or cancelled elsewhere: dismiss any active live view and rest alert.
  if (before && workouts.open(clientId)?.session.id !== before.session.id) {
    if (before.place.rest) cancelRestAlert();
    endWorkoutLiveView();
  }
  changed();
  if (outbox.pendingCount(clientId) > 0) void syncNow(clientId);
  return true;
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
  endWorkoutLiveView();
  const asked = await pullWorkout(clientId);
  const workout = workouts.get(clientId, sessionId);
  if (!workout || workout.sets.length > 0 || (!asked && workout.place.takenOver)) return;
  workouts.discard(clientId, sessionId, { keepNotes: true });
  save(clientId);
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

export function setReadiness(
  clientId: string,
  ...answer: Tail<typeof workouts.setReadiness>
): void {
  workouts.setReadiness(clientId, ...answer);
  save(clientId);
}

export function addNote(clientId: string, ...note: Tail<typeof workouts.addNote>): void {
  workouts.addNote(clientId, ...note);
  save(clientId);
}

export function removeNote(clientId: string, note: WorkoutNoteRecord): WorkoutNoteRecord {
  const removed = workouts.removeNote(clientId, note);
  save(clientId);
  return removed;
}

export function restoreNote(clientId: string, removed: WorkoutNoteRecord): void {
  workouts.restoreNote(clientId, removed);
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
  // The server's count, with what this phone finished and hasn't sent yet, and this one.
  const before = readSaved<ClientProgress | null>("progress", clientId)?.totalWorkouts;
  const here = workouts.finishedHere(clientId).length;
  const kept = workouts.finish(clientId, ...how);
  if (kept && before !== undefined) {
    workouts.setPlace(how[0], { milestone: workoutMilestone(before + here + 1) });
  }
  cancelRestAlert();
  endWorkoutLiveView();
  save(clientId);
  return kept;
}

export function discardWorkout(clientId: string, sessionId: string): void {
  workouts.discard(clientId, sessionId);
  cancelRestAlert();
  endWorkoutLiveView();
  save(clientId);
}

export function restartWorkout(clientId: string, sessionId: string): void {
  workouts.restart(clientId, sessionId, toLocalDateString());
  cancelRestAlert();
  endWorkoutLiveView();
  save(clientId);
}

type Tail<F extends (first: never, ...rest: never[]) => unknown> =
  Parameters<F> extends [unknown, ...infer Rest] ? Rest : never;
