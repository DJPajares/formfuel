/**
 * Live workout rules (PRD §9): pre-filling set values and moving to the next exercise after a set.
 * Pure functions shared by the API and the web app. Loads are kilograms.
 */

import { DURATION_MAX_SECONDS, formatDuration, type TrackingMode } from "./muscles";
import { formatRepRange, type SetType } from "./plans";
import type { WorkoutSection } from "./sections";
import { type LoadUnit, stepLoadKg, toDisplayLoad } from "./units";

/** Input limits for one logged set, shared by the steppers and the sync API. */
export const SET_LIMITS = {
  repsMax: 999,
  loadKgMax: 2000,
  durationMax: DURATION_MAX_SECONDS,
} as const;

/** A workout session as the device and the API exchange it (PRD §20.1). */
export interface WorkoutSessionRecord {
  id: string;
  /** The device's calendar date when the session started, "YYYY-MM-DD". */
  localDate: string;
  assignmentId: string | null;
  planDayId: string | null;
  /** The day's title when it started, so history reads well after the plan changes. */
  planDayTitle: string | null;
  /**
   * The scheduled workout it was started from, in calendar mode (PRD §8.3), or null. Undefined
   * from devices on a build from before calendar mode, which leaves the stored link.
   */
  scheduledWorkoutId?: string | null | undefined;
  startedAt: string;
  completedAt: string | null;
  /**
   * The readiness pulse (PRD §16), 1 to 5, or null when skipped. Health-adjacent (PRD §20.3).
   * Undefined from devices on a build from before the pulse, which leaves the stored values.
   */
  readinessEnergy?: number | null | undefined;
  readinessSoreness?: number | null | undefined;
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
  /** For timed sets (stretches, holds, cardio): logged duration in seconds, or null. */
  durationSeconds?: number | null;
  prescribedRepMin: number | null;
  prescribedRepMax: number | null;
  prescribedLoadKg: number | null;
  prescribedRir: number | null;
  prescribedDurationSeconds?: number | null;
  /** When the exercise was swapped for this session: the plan's exercise. `exerciseId` is the one
   *  performed, so PRs and volume go to it (PRD §9.1). */
  swappedFromExerciseId: string | null;
  completedAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** A set logged in an earlier session, as pre-fill needs it. */
export interface PreviousSet {
  exerciseId: string;
  sessionId: string;
  position: number;
  /** Days a device saved before set types were sent lack it; `bestPreviousSet` reads those as
   *  working sets. */
  setType: SetType;
  reps: number;
  loadKg: number;
  durationSeconds?: number | null;
  /** What the plan asked for then. Undefined on days a device saved before these were sent. */
  prescribedLoadKg?: number | null;
  prescribedRepMin?: number | null;
  prescribedRepMax?: number | null;
  /** The plan's exercise when this one was swapped in: the prescribed load was for that one. */
  swappedFromExerciseId?: string | null;
  /** The client flagged pain on this exercise, or on the whole workout, that time. */
  pain?: boolean;
  completedAt: string;
}

/** A day of the client's active plan, ready for live mode, as the API sends it. */
export interface WorkoutDayRecord {
  assignmentId: string;
  dayId: string;
  title: string;
  /** What the workout aims at, as the coach wrote it; null when there is none. */
  description: string | null;
  exercises: {
    position: number;
    exerciseId: string;
    name: string;
    category: string;
    equipment: string;
    trackingMode: TrackingMode | null;
    /** Warm-up, main or cool-down as the coach set it; null: worked out from category and place. */
    section: WorkoutSection | null;
    activeRest: boolean;
    imagePath: string | null;
    videoUrl: string | null;
    /** A looping library animation clip's file name, shown beside the video. */
    animationClip: string | null;
    primaryMuscles: string[];
    /** Muscles the exercise also works. */
    secondaryMuscles: string[];
    /** The plan's cues, or the library's when the plan has none. */
    cues: string[];
    restSeconds: number;
    supersetGroup: number | null;
    /** Exercises to swap in for this one, sharing a primary muscle (PRD §9.1). */
    alternatives: SwapOption[];
    sets: {
      position: number;
      setType: SetType;
      repMin: number;
      repMax: number;
      targetLoadKg: number | null;
      targetRir: number | null;
      targetDurationSeconds: number | null;
    }[];
  }[];
  /** For each exercise, the sets of the last finished session that logged it. */
  previousSets: Required<PreviousSet>[];
  /**
   * The best working sets of the day's exercises and their swap options, from finished sessions:
   * the most reps at each load, and the most within the estimated-1RM range. What PRs are measured
   * against (PRD §11).
   */
  recordSets: { exerciseId: string; loadKg: number; reps: number }[];
}

/** An exercise that can replace a planned one for a session. */
export interface SwapOption {
  id: string;
  name: string;
  equipment?: string;
  primaryMuscles: string[];
  imagePath: string | null;
  videoUrl: string | null;
  animationClip: string | null;
  defaultCues: string[];
}

export interface SetValues {
  reps: number;
  loadKg: number;
  durationSeconds?: number | null;
}

/** A set as it was done last time, with what decides whether today's differs from it. */
export interface LastSet extends SetValues {
  /** Missing means a working set, as on days a device saved before set types were sent. */
  setType?: SetType;
  /**
   * Undefined when what the plan asked for then isn't known; so is the load alone when the
   * exercise was swapped in, because the plan's load was for another one.
   */
  prescribed?: { loadKg?: number | null; repMin: number | null; repMax: number | null };
  pain?: boolean;
}

/**
 * The last time each exercise was done: for every exercise, the sets of the most recent session
 * that logged it, by set position.
 */
export function latestSetsByExercise(
  sets: readonly PreviousSet[],
): Map<string, Map<number, LastSet>> {
  const latestSession = new Map<string, { sessionId: string; time: number }>();
  for (const set of sets) {
    const time = Date.parse(set.completedAt);
    const best = latestSession.get(set.exerciseId);
    if (!best || time > best.time)
      latestSession.set(set.exerciseId, { sessionId: set.sessionId, time });
  }
  const result = new Map<string, Map<number, LastSet>>();
  for (const set of sets) {
    if (latestSession.get(set.exerciseId)?.sessionId !== set.sessionId) continue;
    let byPosition = result.get(set.exerciseId);
    if (!byPosition) result.set(set.exerciseId, (byPosition = new Map()));
    byPosition.set(set.position, {
      reps: set.reps,
      loadKg: set.loadKg,
      ...(set.durationSeconds != null ? { durationSeconds: set.durationSeconds } : {}),
      setType: set.setType ?? "working",
      ...(set.prescribedLoadKg !== undefined && {
        prescribed: {
          ...(!set.swappedFromExerciseId && { loadKg: set.prescribedLoadKg }),
          repMin: set.prescribedRepMin ?? null,
          repMax: set.prescribedRepMax ?? null,
        },
      }),
      // The server and the device may each have a copy, and only one may know of the pain flag.
      ...((set.pain || byPosition.get(set.position)?.pain) && { pain: true }),
    });
  }
  return result;
}

/**
 * The sets of the most recent finished session that logged `exerciseId`, by `completedAt`.
 * Matches `latestSetsByExercise` when merging server and local IndexedDB history.
 */
export function latestSessionSetsFor<T extends PreviousSet>(
  sets: readonly T[],
  exerciseId: string,
): T[] {
  let latest: { sessionId: string; time: number } | null = null;
  for (const set of sets) {
    if (set.exerciseId !== exerciseId) continue;
    const time = Date.parse(set.completedAt);
    if (!latest || time > latest.time) latest = { sessionId: set.sessionId, time };
  }
  if (!latest) return [];
  return sets.filter((set) => set.exerciseId === exerciseId && set.sessionId === latest.sessionId);
}

/**
 * Pre-fill (PRD §9.1): the last logged reps, load (or duration) for the same exercise and set
 * position, or else the plan's target.
 */
export function prefillSet(
  target: {
    repMin: number;
    targetLoadKg: number | null;
    targetDurationSeconds?: number | null;
  },
  previous: SetValues | undefined,
): SetValues {
  if (target.targetDurationSeconds != null && target.targetDurationSeconds > 0) {
    return {
      reps: 0,
      loadKg: 0,
      durationSeconds:
        previous?.durationSeconds != null && previous.durationSeconds > 0
          ? previous.durationSeconds
          : target.targetDurationSeconds,
    };
  }
  if (previous && previous.durationSeconds == null) {
    return { reps: previous.reps, loadKg: previous.loadKg };
  }
  return { reps: target.repMin, loadKg: target.targetLoadKg ?? 0 };
}

/** A planned set, as pre-fill needs it. */
export interface PrefillTarget {
  position: number;
  setType: SetType;
  repMin: number;
  repMax: number;
  targetLoadKg: number | null;
  targetDurationSeconds?: number | null;
}

/** Why a set starts from another load than last time (PRD §9.1). */
export type PrefillReason = "target" | "stepUp";

/** What a set starts from, and why when that isn't last time's values. */
export interface SetStart {
  values: SetValues;
  reason: PrefillReason | null;
}

/** The largest step up to suggest, as a share of the load: 2.5 kg is too much on a 5 kg raise. */
const STEP_UP_MAX_SHARE = 0.25;

/** Loads compare as the server stores them, with 3 decimals. */
const sameKg = (a: number, b: number) => Math.round(a * 1000) === Math.round(b * 1000);

const isTimed = (target: { targetDurationSeconds?: number | null }) =>
  (target.targetDurationSeconds ?? 0) > 0;

/** Whether the same position held the same type of set last time, so the two compare. */
const isSameType = (target: PrefillTarget, last: LastSet) =>
  (last.setType ?? "working") === target.setType;

/** Whether the plan asks for a load it didn't ask for last time. Unknown counts as no. */
function hasNewTarget(target: PrefillTarget, last: LastSet | undefined): boolean {
  if (target.targetLoadKg === null || isTimed(target)) return false;
  if (!last || last.durationSeconds != null || !isSameType(target, last)) return false;
  const before = last.prescribed?.loadKg;
  return before !== undefined && (before === null || !sameKg(before, target.targetLoadKg));
}

/** Whether a set of last time reached the top of the rep range it had then. */
const reachedTop = ({ reps, prescribed }: LastSet) =>
  prescribed?.repMax != null && reps >= prescribed.repMax;

/**
 * Whether the exercise is ready for the next load up: last time every working set was done with the
 * same rep range as today and reached its top. Never after a pain flag, never over a load the plan
 * sets for an exact number of reps, and never when the step is large for the load.
 */
function isReadyToStepUp(
  sets: readonly PrefillTarget[],
  last: ReadonlyMap<number, LastSet> | undefined,
  unit: LoadUnit,
): boolean {
  const working = sets.filter((set) => set.setType === "working");
  // Also the sets the plan has dropped since: a failed last set still counts.
  const done = [...(last?.values() ?? [])].filter(
    (set) => (set.setType ?? "working") === "working",
  );
  return (
    working.length > 0 &&
    done.every(reachedTop) &&
    working.every((set) => {
      const before = last?.get(set.position);
      if (before && !isSameType(set, before)) return false;
      if (isTimed(set) || !before?.prescribed || before.pain || before.loadKg <= 0) return false;
      if (set.targetLoadKg !== null && set.repMin === set.repMax) return false;
      const { repMin, repMax } = before.prescribed;
      const step = stepLoadKg(before.loadKg, unit, 1) - before.loadKg;
      return (
        repMin === set.repMin && repMax === set.repMax && step <= before.loadKg * STEP_UP_MAX_SHARE
      );
    })
  );
}

/**
 * What a set starts from (PRD §9.1), in this order: a load the plan newly asks for, the next load up
 * once every working set reached the top of its rep range, last time's values, the plan's target.
 *
 * A load changed on the set before, of the same type and in this session, carries over. `completed`
 * holds only sets of the same exercise, so nothing crosses exercises, set types or sessions.
 */
export function startOfSet(
  sets: readonly PrefillTarget[],
  targetPosition: number,
  previousByPosition: ReadonlyMap<number, LastSet> | undefined,
  completedByPosition: ReadonlyMap<number, SetValues>,
  unit: LoadUnit = "kg",
  /** Another exercise is done in its place, so the plan's loads aren't meant for it. */
  swapped = false,
): SetStart {
  const index = sets.findIndex((s) => s.position === targetPosition);
  const target = sets[index];
  if (!target) return { values: { reps: 0, loadKg: 0 }, reason: null };

  const newTarget = (set: PrefillTarget) =>
    !swapped && hasNewTarget(set, previousByPosition?.get(set.position));
  const stepUp =
    !sets.some((set) => set.setType === "working" && newTarget(set)) &&
    isReadyToStepUp(
      swapped ? sets.map((set) => ({ ...set, targetLoadKg: null })) : sets,
      previousByPosition,
      unit,
    );
  const shown = (kg: number) => toDisplayLoad(kg, unit);
  const startOf = (set: PrefillTarget): SetStart => {
    const last = previousByPosition?.get(set.position);
    // Another type of set was here, such as a warm-up since removed: its load says little.
    if (last && !isSameType(set, last) && !swapped && set.targetLoadKg !== null) {
      return { values: prefillSet(set, undefined), reason: null };
    }
    // A target the client already lifted last time is no change: they keep last time's reps.
    if (newTarget(set) && !(last && shown(last.loadKg) === shown(set.targetLoadKg!))) {
      return { values: { reps: set.repMin, loadKg: set.targetLoadKg! }, reason: "target" };
    }
    if (stepUp && last && set.setType === "working") {
      return {
        values: { reps: set.repMin, loadKg: stepLoadKg(last.loadKg, unit, 1) },
        reason: "stepUp",
      };
    }
    return { values: prefillSet(set, last), reason: null };
  };

  const base = startOf(target);
  if (isTimed(target)) return base;
  for (let i = index - 1; i >= 0; i--) {
    const before = sets[i]!;
    if (before.setType !== target.setType) continue;
    const logged = completedByPosition.get(before.position);
    if (!logged || shown(logged.loadKg) === shown(startOf(before).values.loadKg)) return base;
    // Back at that set's load of last time: this one goes back to its own, which may differ.
    const lastBefore = previousByPosition?.get(before.position);
    const last = previousByPosition?.get(target.position);
    if (lastBefore && last && shown(lastBefore.loadKg) === shown(logged.loadKg)) {
      return { values: prefillSet(target, last), reason: null };
    }
    return { values: { reps: base.values.reps, loadKg: logged.loadKg }, reason: null };
  }
  return base;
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

/**
 * Whether the rest timer starts after a set of `current`, with `next` the exercise shown after it
 * (PRD §9.1). Inside a superset the round goes on without rest while the next member is still
 * behind the round just completed; once the round finishes (or the superset ends), rest starts.
 * No rest once every set is done.
 */
export function restsAfterSet(
  exercises: readonly FocusExercise[],
  current: number,
  next: number,
): boolean {
  if (exercises.every((exercise) => !remaining(exercise))) return false;
  const currentEx = exercises[current];
  const group = currentEx?.supersetGroup ?? null;
  if (group === null || next === current) return true;
  const low = Math.min(current, next);
  const high = Math.max(current, next);
  for (let index = low; index <= high; index++) {
    if (exercises[index]?.supersetGroup !== group) return true;
  }
  return (exercises[next]?.doneCount ?? 0) >= currentEx!.doneCount;
}

/**
 * How many seconds to rest after completing a set of `current`, with `next` the exercise shown
 * next (PRD §9.1). Returns `0` when no rest applies. In a superset, the round's rest is stored on
 * its last member, so finishing a round on an earlier member (unequal set counts or out-of-order
 * completion) still starts the superset's rest countdown.
 */
export function restSecondsAfterSet(
  exercises: readonly (FocusExercise & { restSeconds: number })[],
  current: number,
  next: number,
): number {
  if (!restsAfterSet(exercises, current, next)) return 0;
  return Math.max(0, exercises[restSourceIndex(exercises, current)]?.restSeconds ?? 0);
}

/**
 * The exercise whose rest settings apply after a set of `current`: itself, or in a superset its
 * last member, which holds the round's rest.
 */
export function restSourceIndex(
  exercises: readonly { supersetGroup: number | null }[],
  current: number,
): number {
  const group = exercises[current]?.supersetGroup ?? null;
  if (group === null) return current;
  let end = current;
  while (end < exercises.length - 1 && exercises[end + 1]!.supersetGroup === group) end++;
  return end;
}

/** How much a tap on "+15 s" adds to the rest timer. */
export const REST_EXTEND_SECONDS = 15;

/** Whole seconds of rest left, from the stored end time, so a locked screen never drifts it. */
export function restSecondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/**
 * Swap suggestions for an exercise: others that share at least one primary muscle, preferring the
 * same category (so stretches or cardio don't crowd strength swaps), most shared muscles first,
 * then by name. Never the exercise itself.
 */
export function swapSuggestions<
  T extends { id: string; name: string; primaryMuscles: string[]; category?: string },
>(
  original: { id: string; primaryMuscles: readonly string[]; category?: string },
  pool: readonly T[],
  limit = 8,
): T[] {
  const muscles = new Set(original.primaryMuscles);
  const scored = pool
    .filter((exercise) => exercise.id !== original.id)
    .map((exercise) => ({
      exercise,
      sameCategory:
        original.category !== undefined && exercise.category !== undefined
          ? exercise.category === original.category
          : true,
      shared: exercise.primaryMuscles.filter((muscle) => muscles.has(muscle)).length,
    }))
    .filter(({ shared }) => shared > 0);
  const sameCategoryMatches = scored.filter(({ sameCategory }) => sameCategory);
  const candidates = sameCategoryMatches.length > 0 ? sameCategoryMatches : scored;
  return candidates
    .toSorted((a, b) => b.shared - a.shared || a.exercise.name.localeCompare(b.exercise.name))
    .slice(0, limit)
    .map(({ exercise }) => exercise);
}

/**
 * The best set of an exercise's last session, to show a client what they did last time: the
 * heaviest, then the most reps. Warm-ups never count (PRD §11); a set without a type counts as
 * working. Null when there is no such set.
 */
export function bestPreviousSet<
  T extends { setType?: SetType; reps: number; loadKg: number; durationSeconds?: number | null },
>(sets: readonly T[]): T | null {
  let best: T | null = null;
  for (const set of sets) {
    if (set.setType === "warmup") continue;
    if (!best) {
      best = set;
      continue;
    }
    if (set.durationSeconds != null || best.durationSeconds != null) {
      if ((set.durationSeconds ?? 0) > (best.durationSeconds ?? 0)) best = set;
      continue;
    }
    if (set.loadKg > best.loadKg || (set.loadKg === best.loadKg && set.reps > best.reps)) {
      best = set;
    }
  }
  return best;
}

/**
 * A planned exercise's sets in one line, "3 × 8–12": its working sets, or its warm-up sets when it
 * has only those (a warm-up move or a stretch), so every exercise says what to do.
 */
export function setsInShort(
  all: readonly {
    setType: SetType;
    repMin: number;
    repMax: number;
    targetDurationSeconds: number | null;
  }[],
): { count: number; reps: string } | null {
  const working = all.filter((set) => set.setType === "working");
  const sets = working.length > 0 ? working : all;
  if (sets.length === 0) return null;
  const timed = sets.find((set) => set.targetDurationSeconds != null);
  return {
    count: sets.length,
    reps: timed
      ? formatDuration(timed.targetDurationSeconds!)
      : formatRepRange(
          Math.min(...sets.map((set) => set.repMin)),
          Math.max(...sets.map((set) => set.repMax)),
        ),
  };
}
