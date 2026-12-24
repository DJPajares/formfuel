/**
 * Live workout steps shared by the web and native screens (PRD §9, §11): what comes after a set,
 * how a set's values read, and what a finished session is measured against. Pure functions.
 */

import type { TrackingMode } from "./muscles";
import type { SetType } from "./plans";
import {
  type FocusExercise,
  nextFocus,
  type PreviousSet,
  restSecondsAfterSet,
  restSourceIndex,
  restsAfterSet,
  type LoggedSetRecord,
  type SetValues,
  type SwapOption,
  type WorkoutDayRecord,
  type WorkoutSessionRecord,
} from "./workout";

export interface SetStep {
  /** The exercise to show next. */
  focus: number;
  /** Rest before it; 0 when there is none. */
  restSeconds: number;
  /** The rest is spent moving at an easy pace. */
  activeRest: boolean;
  /** The superset round goes on with its next exercise, without rest. */
  straightInto: boolean;
}

/** What follows a set of `current` that was just completed. `exercises` don't count it yet. */
export function stepAfterSet(
  exercises: readonly (FocusExercise & { restSeconds: number; activeRest?: boolean })[],
  current: number,
): SetStep {
  const after = exercises.map((exercise, index) =>
    index === current ? { ...exercise, doneCount: exercise.doneCount + 1 } : exercise,
  );
  const focus = nextFocus(after, current);
  const group = after[current]?.supersetGroup ?? null;
  const sameSuperset = group !== null && after[focus]?.supersetGroup === group;
  return {
    focus,
    restSeconds: restSecondsAfterSet(after, current, focus),
    // An easy pace only between sets of the same exercise or superset: rest that leads into
    // another exercise is a plain rest, so it never says "go hard again" before a squat.
    activeRest:
      (focus === current || sameSuperset) &&
      (after[restSourceIndex(after, current)]?.activeRest ?? false),
    straightInto: focus !== current && sameSuperset && !restsAfterSet(after, current, focus),
  };
}

/** Each set's number among working and drop sets; null for a warm-up, which isn't numbered. */
export function setNumbersOf(sets: readonly { setType: SetType }[]): (number | null)[] {
  let count = 0;
  return sets.map((set) => (set.setType === "warmup" ? null : ++count));
}

/** Only the values the exercise is tracked by: a time, reps, or reps and load. */
export function valuesForMode(
  values: SetValues,
  mode: TrackingMode,
  targetDurationSeconds?: number | null,
): SetValues {
  if (mode === "duration") {
    return {
      reps: 0,
      loadKg: 0,
      durationSeconds: values.durationSeconds ?? targetDurationSeconds ?? 30,
    };
  }
  return { reps: values.reps, loadKg: mode === "reps" ? 0 : values.loadKg };
}

/** Whether a working set improves on the last logged set at its position (heavier or more reps). */
export function isUpFromLast(
  mode: TrackingMode,
  setType: SetType,
  values: SetValues,
  previous?: SetValues | null,
): boolean {
  if (mode === "duration" || setType !== "working" || !previous) return false;
  if (mode === "reps") return values.reps > previous.reps;
  const loadHigher = values.loadKg > previous.loadKg + 0.01 && values.reps >= previous.reps;
  const repsHigher = values.loadKg >= previous.loadKg - 0.01 && values.reps > previous.reps;
  return loadHigher || repsHigher;
}

/**
 * Each exercise's category, which PRs and volume need (PRD §11), by exercise id. One swapped in
 * counts as the category of the exercise it replaced.
 */
export function categoriesOf(
  exercises: readonly { exerciseId: string; category: string }[],
  sets: readonly { exerciseId: string; swappedFromExerciseId?: string | null }[],
): Map<string, string> {
  const categories = new Map(exercises.map((ex) => [ex.exerciseId, ex.category]));
  for (const { exerciseId, swappedFromExerciseId } of sets) {
    const inherited = swappedFromExerciseId && categories.get(swappedFromExerciseId);
    if (inherited && !categories.has(exerciseId)) categories.set(exerciseId, inherited);
  }
  return categories;
}

/** The sets with their exercise's category, where it is known. */
export function withCategories<T extends { exerciseId: string }>(
  sets: readonly T[],
  categories: ReadonlyMap<string, string>,
): (T & { category?: string })[] {
  return sets.map((set) => {
    const category = categories.get(set.exerciseId);
    return category ? { ...set, category } : set;
  });
}

/**
 * For each exercise, the sets of the last session that logged it before `session` started: what
 * its summary compares against. Each set counts once, although the server and the device may both
 * have it.
 */
export function setsBefore<T extends PreviousSet>(
  sets: readonly T[],
  session: { id: string; startedAt: string },
): T[] {
  const startedAt = Date.parse(session.startedAt);
  const latest = new Map<string, { sessionId: string; time: number }>();
  const earlier = sets.filter(
    (set) => set.sessionId !== session.id && Date.parse(set.completedAt) < startedAt,
  );
  for (const set of earlier) {
    const time = Date.parse(set.completedAt);
    const best = latest.get(set.exerciseId);
    if (!best || time > best.time) latest.set(set.exerciseId, { sessionId: set.sessionId, time });
  }
  const seen = new Set<string>();
  return earlier.filter((set) => {
    const key = `${set.exerciseId}:${set.position}`;
    if (latest.get(set.exerciseId)?.sessionId !== set.sessionId || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** A workout with its sets, deleted ones too, as one device or the server has it. */
export interface WorkoutCopy {
  session: WorkoutSessionRecord;
  sets: LoggedSetRecord[];
}

/** How far back an unfinished workout is offered on another device. */
export const OPEN_WORKOUT_DAYS = 7;

const newer = (theirs: { updatedAt: string }, ours: { updatedAt: string } | undefined) =>
  !ours || Date.parse(theirs.updatedAt) > Date.parse(ours.updatedAt);

/**
 * Takes the server's copy of a workout into this device's (PRD §20.1), so one started on the phone
 * goes on in the browser and the other way round. The latest change to each record wins, as on the
 * server. Returns only what this device should save: `session` and `sets` as they are, and
 * `duplicates`, sets logged on two devices for the same place, to delete everywhere. Both devices
 * keep the same one of them, the first by id.
 */
export function mergeWorkout(
  local: WorkoutCopy | null,
  remote: WorkoutCopy,
): {
  session: WorkoutSessionRecord | null;
  sets: LoggedSetRecord[];
  duplicates: LoggedSetRecord[];
} {
  const none = { session: null, sets: [], duplicates: [] };
  const closed = remote.session.completedAt !== null || remote.session.deletedAt !== null;
  if (!local && closed) return none;

  // Finished or cancelled elsewhere always counts: the server never opens it again, so a later
  // change made here, before this device knew, can't keep it open.
  const open = local?.session.completedAt === null && local.session.deletedAt === null;
  const session = newer(remote.session, local?.session) || (closed && open) ? remote.session : null;
  const all = new Map(local?.sets.map((set) => [set.id, set]));
  const sets = remote.sets.filter((set) => newer(set, all.get(set.id)));
  for (const set of sets) all.set(set.id, set);

  if ((session ?? local?.session)?.deletedAt != null) return { session, sets, duplicates: [] };
  const kept = new Map<string, LoggedSetRecord>();
  const duplicates: LoggedSetRecord[] = [];
  for (const set of all.values()) {
    if (set.deletedAt !== null) continue;
    const place = `${set.exercisePosition}:${set.position}`;
    const other = kept.get(place);
    if (!other) kept.set(place, set);
    else if (set.id < other.id) {
      kept.set(place, set);
      duplicates.push(other);
    } else duplicates.push(set);
  }
  return { session, sets, duplicates };
}

/**
 * The exercises swapped in, by the position of the planned one (PRD §9.1). A choice made on this
 * device wins (null: swapped back). Without one, the last set done there tells, so a swap made on
 * another device goes on here.
 */
export function swapsIn(
  exercises: readonly Pick<
    WorkoutDayRecord["exercises"][number],
    "exerciseId" | "position" | "alternatives"
  >[],
  sets: readonly LoggedSetRecord[],
  chosen: Readonly<Record<number, SwapOption | null>> = {},
): Record<number, SwapOption> {
  const swaps: Record<number, SwapOption> = {};
  for (const { exerciseId, position, alternatives } of exercises) {
    let swap: SwapOption | null | undefined = chosen[position];
    if (swap === undefined) {
      const last = lastDone(sets.filter((set) => set.exercisePosition === position));
      if (last && last.exerciseId !== exerciseId) {
        swap = alternatives?.find((option) => option.id === last.exerciseId);
      }
    }
    if (swap) swaps[position] = swap;
  }
  return swaps;
}

const lastDone = (sets: readonly LoggedSetRecord[]) =>
  sets
    .filter((set) => set.deletedAt === null)
    .reduce<LoggedSetRecord | null>(
      (last, set) =>
        last && Date.parse(last.completedAt) >= Date.parse(set.completedAt) ? last : set,
      null,
    );

/** The exercise to show when a workout is taken over: the one with the last set done, by index. */
export const lastExerciseOf = (sets: readonly LoggedSetRecord[]): number =>
  lastDone(sets)?.exercisePosition ?? 0;
