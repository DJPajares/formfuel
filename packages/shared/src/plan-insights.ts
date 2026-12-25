import { countsForStrengthMetrics, isMuscle, type Muscle } from "./muscles";
import { normalizeRepRange, type SetType } from "./plans";

/**
 * Coach plan builder insights (PRD §6.1): how many hard sets each muscle group gets in a week, and
 * the quick-add shorthand ("rdl 3x8-10 rir2"). Pure, so the builder and its tests share them.
 */

export const MUSCLE_GROUPS = [
  "chest",
  "back",
  "shoulders",
  "arms",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "core",
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

/** The group each muscle counts toward in the weekly overview. */
export const MUSCLE_GROUP_OF: Record<Muscle, MuscleGroup> = {
  chest: "chest",
  frontDelts: "shoulders",
  sideDelts: "shoulders",
  rearDelts: "shoulders",
  traps: "back",
  upperBack: "back",
  lats: "back",
  lowerBack: "back",
  biceps: "arms",
  triceps: "arms",
  forearms: "arms",
  abs: "core",
  obliques: "core",
  glutes: "glutes",
  quads: "quads",
  hamstrings: "hamstrings",
  adductors: "glutes",
  abductors: "glutes",
  calves: "calves",
};

/** The band the overview highlights: a common weekly range of hard sets per muscle group. */
export const WEEKLY_SETS_BAND = { min: 10, max: 20 } as const;

/** Where a group's weekly hard sets are against that range. */
export function weeklySetsState(sets: number): "low" | "good" | "high" {
  if (sets < WEEKLY_SETS_BAND.min) return "low";
  return sets > WEEKLY_SETS_BAND.max ? "high" : "good";
}

export interface InsightExercise {
  category?: string;
  primaryMuscles: readonly string[];
  secondaryMuscles: readonly string[];
  sets: readonly { setType: SetType }[];
}

function groupsOf(muscles: readonly string[]): Set<MuscleGroup> {
  const groups = new Set<MuscleGroup>();
  for (const muscle of muscles) {
    if (isMuscle(muscle)) groups.add(MUSCLE_GROUP_OF[muscle]);
  }
  return groups;
}

/** Hard sets in a list of exercises: working and drop sets count, warm-ups never do (PRD §11). */
export function hardSetCount(
  exercises: readonly { sets: readonly { setType: SetType }[] }[],
): number {
  return exercises.reduce(
    (sum, exercise) => sum + exercise.sets.filter((s) => s.setType !== "warmup").length,
    0,
  );
}

/** The group with the fewest weekly sets below the band, or null when none is below it. */
export function lightestMuscleGroup(sets: Record<MuscleGroup, number>): MuscleGroup | null {
  const light = MUSCLE_GROUPS.filter((g) => sets[g] < WEEKLY_SETS_BAND.min);
  return light.toSorted((a, b) => sets[a] - sets[b])[0] ?? null;
}

/**
 * A library strength exercise to suggest for a light group: one that trains it directly and isn't
 * in the workout yet. A coach's own exercises are left to them. Null when there is none.
 */
export function suggestedExerciseFor<
  T extends {
    id: string;
    isCustom?: boolean | undefined;
    category: string;
    primaryMuscles: readonly string[];
  },
>(group: MuscleGroup, exercises: readonly T[], day: readonly { exerciseId: string }[]): T | null {
  const inDay = new Set(day.map(({ exerciseId }) => exerciseId));
  return (
    exercises.find(
      (exercise) =>
        !exercise.isCustom &&
        exercise.category === "strength" &&
        !inDay.has(exercise.id) &&
        groupsOf(exercise.primaryMuscles).has(group),
    ) ?? null
  );
}

/** Whether every group sits inside the band. */
export function allGroupsInBand(sets: Record<MuscleGroup, number>): boolean {
  return MUSCLE_GROUPS.every(
    (g) => sets[g] >= WEEKLY_SETS_BAND.min && sets[g] <= WEEKLY_SETS_BAND.max,
  );
}

/**
 * Hard sets per muscle group in one pass of the given days. Working and drop sets count, warm-ups
 * and non-strength categories (cardio, stretching, warm-up drills) never do (PRD §11). An exercise
 * gives each of its primary groups one set per hard set, and each secondary group that isn't also
 * primary half a set.
 */
export function setsByMuscleGroup(
  days: readonly { exercises: readonly InsightExercise[] }[],
): Record<MuscleGroup, number> {
  const totals = Object.fromEntries(MUSCLE_GROUPS.map((g) => [g, 0])) as Record<
    MuscleGroup,
    number
  >;
  for (const day of days) {
    for (const exercise of day.exercises) {
      if (!countsForStrengthMetrics(exercise.category)) continue;
      const hard = hardSetCount([exercise]);
      const primary = groupsOf(exercise.primaryMuscles);
      for (const group of primary) totals[group] += hard;
      for (const group of groupsOf(exercise.secondaryMuscles)) {
        if (!primary.has(group)) totals[group] += hard / 2;
      }
    }
  }
  return totals;
}

/**
 * Hard sets per muscle group in a week. With a weekly target, the rotation runs `target` sessions
 * a week, so one pass is scaled by target / days. Without one, a week is one pass of the rotation.
 * Values are rounded to the nearest whole set.
 */
export function weeklySetsByMuscleGroup(
  days: readonly { exercises: readonly InsightExercise[] }[],
  weeklyTarget: number | null,
): Record<MuscleGroup, number> {
  const pass = setsByMuscleGroup(days);
  const factor = weeklyTarget !== null && days.length > 0 ? weeklyTarget / days.length : 1;
  return Object.fromEntries(MUSCLE_GROUPS.map((g) => [g, Math.round(pass[g] * factor)])) as Record<
    MuscleGroup,
    number
  >;
}

/**
 * Whether the muscle overview's numbers describe one week. With a weekly target they are scaled to
 * a week. Without one, a pass of up to seven sessions can fit in a week, but a longer pass can't, so
 * its numbers cover the whole plan and the weekly band doesn't apply to them.
 */
export function setsCoverOneWeek(dayCount: number, weeklyTarget: number | null): boolean {
  return weeklyTarget !== null || dayCount <= 7;
}

export interface QuickAddInput {
  /** The text left once the set scheme is taken out: what to search the library for. */
  query: string;
  sets: number | null;
  repMin: number | null;
  repMax: number | null;
  rir: number | null;
}

const SCHEME = /(\d{1,3})\s*[x×]\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?/i;
const RIR = /\brir\s*(\d{1,2})\b/i;

/**
 * Parses the builder's quick-add text: "<exercise> <sets>x<reps>[-<reps>] [rir <n>]", in any
 * order. "3x8-10" is 3 sets of 8 to 10 reps, "4x5" is 4 sets of 5. Sets are capped at 20, reps at
 * 500 and RIR at 10. Anything that isn't a scheme stays in `query`.
 */
export function parseQuickAdd(text: string): QuickAddInput {
  let rest = text;
  let sets: number | null = null;
  let repMin: number | null = null;
  let repMax: number | null = null;
  let rir: number | null = null;

  const scheme = SCHEME.exec(rest);
  if (scheme) {
    const count = Number(scheme[1]);
    if (count > 0) {
      sets = Math.min(20, count);
      const low = Math.min(500, Number(scheme[2]));
      const high = scheme[3] === undefined ? low : Math.min(500, Number(scheme[3]));
      const range = normalizeRepRange(Math.min(low, high), Math.max(low, high));
      repMin = range.repMin;
      repMax = range.repMax;
    }
    rest = rest.replace(scheme[0], " ");
  }

  const reserve = RIR.exec(rest);
  if (reserve) {
    rir = Math.min(10, Number(reserve[1]));
    rest = rest.replace(reserve[0], " ");
  }

  return { query: rest.replace(/\s+/g, " ").trim(), sets, repMin, repMax, rir };
}
