/**
 * Live workout rules (PRD §9): pre-filling set values and moving to the next exercise after a set.
 * Pure functions shared by the API and the web app. Loads are kilograms.
 */

import type { SetType } from "./plans";

/** Input limits for one logged set, shared by the steppers and the sync API. */
export const SET_LIMITS = { repsMax: 999, loadKgMax: 2000 } as const;

/** A workout session as the device and the API exchange it (PRD §20.1). */
export interface WorkoutSessionRecord {
  id: string;
  /** The device's calendar date when the session started, "YYYY-MM-DD". */
  localDate: string;
  assignmentId: string | null;
  planDayId: string | null;
  /** The day's title when it started, so history reads well after the plan changes. */
  planDayTitle: string | null;
  startedAt: string;
  completedAt: string | null;
  /** ISO timestamp from the device clock; the latest wins on sync. */
  updatedAt: string;
  deletedAt: string | null;
}

/** One completed set, with the prescription copied in so plan edits never change it (PRD §5). */
export interface LoggedSetRecord {
  id: string;
  sessionId: string;
  exerciseId: string;
  /** The exercise's position in the day, from 0. */
  exercisePosition: number;
  /** The set's position within the exercise, from 0. */
  position: number;
  setType: SetType;
  reps: number;
  loadKg: number;
  prescribedRepMin: number | null;
  prescribedRepMax: number | null;
  prescribedLoadKg: number | null;
  prescribedRir: number | null;
  completedAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** A set logged in an earlier session, as pre-fill needs it. */
export interface PreviousSet {
  exerciseId: string;
  sessionId: string;
  position: number;
  reps: number;
  loadKg: number;
  completedAt: string;
}

/** A day of the client's active plan, ready for live mode, as the API sends it. */
export interface WorkoutDayRecord {
  assignmentId: string;
  dayId: string;
  title: string;
  exercises: {
    position: number;
    exerciseId: string;
    name: string;
    imagePath: string | null;
    videoUrl: string | null;
    primaryMuscles: string[];
    /** The plan's cues, or the library's when the plan has none. */
    cues: string[];
    restSeconds: number;
    supersetGroup: number | null;
    sets: {
      position: number;
      setType: SetType;
      repMin: number;
      repMax: number;
      targetLoadKg: number | null;
      targetRir: number | null;
    }[];
  }[];
  /** For each exercise, the sets of the last finished session that logged it. */
  previousSets: PreviousSet[];
}

export interface SetValues {
  reps: number;
  loadKg: number;
}

/**
 * The last time each exercise was done: for every exercise, the sets of the most recent session
 * that logged it, by set position.
 */
export function latestSetsByExercise(
  sets: readonly PreviousSet[],
): Map<string, Map<number, SetValues>> {
  const latestSession = new Map<string, { sessionId: string; time: number }>();
  for (const set of sets) {
    const time = Date.parse(set.completedAt);
    const best = latestSession.get(set.exerciseId);
    if (!best || time > best.time)
      latestSession.set(set.exerciseId, { sessionId: set.sessionId, time });
  }
  const result = new Map<string, Map<number, SetValues>>();
  for (const set of sets) {
    if (latestSession.get(set.exerciseId)?.sessionId !== set.sessionId) continue;
    let byPosition = result.get(set.exerciseId);
    if (!byPosition) result.set(set.exerciseId, (byPosition = new Map()));
    byPosition.set(set.position, { reps: set.reps, loadKg: set.loadKg });
  }
  return result;
}

/**
 * Pre-fill (PRD §9.1): the last logged reps and load for the same exercise and set position, or
 * else the plan's target: the bottom of the rep range and the target load (0 when none).
 */
export function prefillSet(
  target: { repMin: number; targetLoadKg: number | null },
  previous: SetValues | undefined,
): SetValues {
  return previous ?? { reps: target.repMin, loadKg: target.targetLoadKg ?? 0 };
}

/** An exercise in live mode, as moving between exercises needs it. */
export interface FocusExercise {
  supersetGroup: number | null;
  setCount: number;
  doneCount: number;
}

const remaining = (exercise: FocusExercise | undefined) =>
  exercise !== undefined && exercise.doneCount < exercise.setCount;

/**
 * Which exercise to show after a set of `current` is completed (PRD §9.1). In a superset (adjacent
 * exercises with the same group) it moves on to the next member that still has sets, wrapping
 * within the superset. Otherwise it stays until the exercise is done, then moves to the next
 * exercise with sets left, wrapping to skipped ones. When everything is done it stays put.
 */
export function nextFocus(exercises: readonly FocusExercise[], current: number): number {
  const group = exercises[current]?.supersetGroup ?? null;
  if (group !== null) {
    let start = current;
    while (start > 0 && exercises[start - 1]!.supersetGroup === group) start--;
    let end = current;
    while (end < exercises.length - 1 && exercises[end + 1]!.supersetGroup === group) end++;
    const size = end - start + 1;
    for (let step = 1; step <= size; step++) {
      const index = start + ((current - start + step) % size);
      if (remaining(exercises[index])) return index;
    }
  } else if (remaining(exercises[current])) {
    return current;
  }
  for (let step = 1; step < exercises.length; step++) {
    const index = (current + step) % exercises.length;
    if (remaining(exercises[index])) return index;
  }
  return current;
}
