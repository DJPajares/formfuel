import {
  type LoadBasis,
  loadBasisOf,
  type LoggedSetRecord,
  type LastSet,
  setNumbersOf,
  type SetStart,
  type SetValues,
  startOfSet,
  supersetRangeOf,
  supersetSlotsOf,
  swapsIn,
  type SwapOption,
  type TrackingMode,
  trackingModeOf,
  valuesForMode,
  type WorkoutDayRecord,
  type LoadUnit,
} from "@formfuel/shared";
import type { Workout } from "./workouts";

// A workout as the live screens show it: the plan's exercises with what was swapped in, what is
// logged and what each set starts from.

type PlannedExercise = WorkoutDayRecord["exercises"][number];

export type LiveSet = {
  key: string;
  planned: PlannedExercise["sets"][number];
  /** Its number among working and drop sets; null for a warm-up. */
  number: number | null;
  /** The logged set, or null while it isn't done. */
  done: LoggedSetRecord | null;
  values: SetValues;
  /** Last time's values at this position. */
  previous: SetValues | null;
  /** What it starts from, and why when that isn't last time's values. */
  start: SetStart;
};

export type LiveExercise = {
  index: number;
  planned: PlannedExercise;
  /** The exercise swapped in for this workout, or null. */
  swap: SwapOption | null;
  /** What is performed: the planned exercise or the one swapped in. */
  id: string;
  name: string;
  primaryMuscles: readonly string[];
  /** Not known for an exercise swapped in. */
  secondaryMuscles: readonly string[];
  cues: readonly string[];
  videoUrl: string | null;
  animationClip: string | null;
  /** Not known for some exercises swapped in. */
  equipment: string | undefined;
  loadBasis: LoadBasis;
  mode: TrackingMode;
  /** "A1", "A2"… in a superset, otherwise null. */
  tag: string | null;
  sets: LiveSet[];
  doneCount: number;
};

export const setKeyOf = (exercisePosition: number, position: number) =>
  `${exercisePosition}:${position}`;

const valuesOf = ({ reps, loadKg, durationSeconds }: LoggedSetRecord): SetValues => ({
  reps,
  loadKg,
  ...(durationSeconds != null && { durationSeconds }),
});

export function liveExercises({
  day,
  workout,
  previous,
  drafts,
  unit,
}: {
  day: WorkoutDayRecord;
  workout: Workout | null;
  /** Last time's sets by exercise and position (`latestSetsByExercise`). */
  previous: ReadonlyMap<string, ReadonlyMap<number, LastSet>>;
  /** Values changed on sets not done yet, by set key. */
  drafts: Readonly<Record<string, SetValues>>;
  unit: LoadUnit;
}): LiveExercise[] {
  const slots = supersetSlotsOf(day.exercises);
  const swaps = swapsIn(day.exercises, workout?.sets ?? [], workout?.place.swaps);
  return day.exercises.map((planned, index) => {
    const swap = swaps[planned.position] ?? null;
    const id = swap?.id ?? planned.exerciseId;
    const name = swap?.name ?? planned.name;
    const equipment = (swap ?? planned).equipment;
    const mode = trackingModeOf(
      planned.sets,
      { category: planned.category, name },
      planned.trackingMode,
    );
    const logged = new Map(
      workout?.sets
        .filter((set) => set.exercisePosition === planned.position)
        .map((set) => [set.position, set]),
    );
    // Only sets of this same exercise, so a swap never carries the old one's load over.
    const completed = new Map(
      [...logged].flatMap(([position, set]) =>
        set.exerciseId === id ? [[position, valuesOf(set)] as const] : [],
      ),
    );
    const numbers = setNumbersOf(planned.sets);
    const sets = planned.sets.map((set, i): LiveSet => {
      const key = setKeyOf(planned.position, set.position);
      const done = logged.get(set.position) ?? null;
      const start = startOfSet(
        planned.sets,
        set.position,
        previous.get(id),
        completed,
        unit,
        swap !== null,
      );
      const values = done
        ? valuesOf(done)
        : valuesForMode(drafts[key] ?? start.values, mode, set.targetDurationSeconds);
      return {
        key,
        planned: set,
        number: numbers[i] ?? null,
        done,
        values,
        previous: previous.get(done?.exerciseId ?? id)?.get(set.position) ?? null,
        start,
      };
    });
    return {
      index,
      planned,
      swap,
      id,
      name,
      primaryMuscles: swap?.primaryMuscles ?? planned.primaryMuscles,
      secondaryMuscles: swap ? [] : planned.secondaryMuscles,
      cues: swap?.defaultCues ?? planned.cues,
      videoUrl: (swap ?? planned).videoUrl,
      animationClip: (swap ?? planned).animationClip,
      equipment,
      loadBasis: loadBasisOf(equipment),
      mode,
      tag: supersetRangeOf(day.exercises, index) ? (slots[index]?.tag ?? null) : null,
      sets,
      // Not every logged set: the plan may have lost some since they were done.
      doneCount: sets.filter((set) => set.done).length,
    };
  });
}

/** The first set not done yet, or undefined when all are. */
export const nextSetOf = (exercise: LiveExercise | undefined) =>
  exercise?.sets.find((set) => set.done === null);

/**
 * What comes after a rest: the exercise picked when it started, while it has sets left, otherwise
 * the shown exercise, otherwise the first one with sets left. A set opened by hand goes before the
 * exercise's next one, as on the Complete button.
 */
export function upNextOf(
  exercises: readonly LiveExercise[],
  picked: number | null,
  focus: number,
  openSet: string | null,
): { exercise: LiveExercise; set: LiveSet } | null {
  for (const exercise of [
    ...(picked === null ? [] : [exercises[picked]]),
    exercises[focus],
    ...exercises,
  ]) {
    const set =
      exercise?.sets.find((one) => one.key === openSet && one.done === null) ?? nextSetOf(exercise);
    if (exercise && set) return { exercise, set };
  }
  return null;
}
