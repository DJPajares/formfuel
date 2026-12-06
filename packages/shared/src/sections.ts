/**
 * Workout sections: Warm-up, Main, Cardio and Cool-down. They are worked out from each exercise's
 * library category and its place in the workout, so nothing extra is stored. Pure functions: no
 * framework or database imports.
 */
import type { SetType } from "./plans";

export const WORKOUT_SECTIONS = ["warmup", "main", "cardio", "cooldown"] as const;
export type WorkoutSection = (typeof WORKOUT_SECTIONS)[number];

export interface SectionExercise {
  /** The library category: strength, warmup, stretching or cardio. Missing counts as strength. */
  category?: string;
  supersetGroup?: number | null;
  sets?: readonly { setType: SetType }[];
}

/** At least one set that isn't a warm-up set (or no sets yet). Only warm-up sets: easy work. */
function hasWorkSets(exercise: SectionExercise): boolean {
  const sets = exercise.sets ?? [];
  return sets.length === 0 || sets.some((set) => set.setType !== "warmup");
}

/**
 * Strength work with work sets. A warm-up move (such as Dead Bug) given Working sets counts too:
 * the coach is using it as main work.
 */
function isStrengthWork(exercise: SectionExercise): boolean {
  const strength =
    exercise.category === undefined ||
    exercise.category === "strength" ||
    exercise.category === "warmup";
  return strength && hasWorkSets(exercise);
}

function isCardioWork(exercise: SectionExercise): boolean {
  return exercise.category === "cardio" && hasWorkSets(exercise);
}

/**
 * The section of each exercise, in order. The main work is the strength exercises, or the cardio
 * when a workout has no strength; a warm-up move with Working sets counts as strength. An
 * exercise with only warm-up sets is never main work, so
 * cardio with warm-up sets is a warm-up before the main work and a cool-down after it.
 * Everything before the first main exercise is the warm-up. Everything from the first to the
 * last main exercise is Main. After the last one, cardio is Cardio and anything else is the
 * cool-down. A workout with no strength or cardio is all Main.
 * A superset stays in one section: Main when any member is main work, else its first member's.
 */
export function workoutSectionsOf(exercises: readonly SectionExercise[]): WorkoutSection[] {
  let anchors = exercises.map(isStrengthWork);
  if (!anchors.includes(true)) anchors = exercises.map(isCardioWork);
  const first = anchors.indexOf(true);
  const last = anchors.lastIndexOf(true);
  const sections = exercises.map((exercise, i): WorkoutSection => {
    if (first === -1) return "main";
    if (i < first) return "warmup";
    if (i <= last) return "main";
    return isCardioWork(exercise) ? "cardio" : "cooldown";
  });
  // A superset is done as one block: Main when any member is main work, else its first
  // member's section.
  let start = 0;
  while (start < exercises.length) {
    const group = exercises[start]?.supersetGroup ?? null;
    let end = start + 1;
    if (group !== null) {
      while (end < exercises.length && exercises[end]?.supersetGroup === group) end++;
    }
    const run = sections.slice(start, end);
    const section = run.includes("main") ? "main" : (run[0] ?? "main");
    for (let i = start; i < end; i++) sections[i] = section;
    start = end;
  }
  return sections;
}

export interface SectionGroup<T> {
  section: WorkoutSection;
  /** The index of the group's first exercise in the whole workout. */
  start: number;
  items: T[];
}

/**
 * The workout split into runs of adjacent exercises in the same section, in order. Show section
 * headers only when there is more than one group.
 */
export function groupWorkoutSections<T extends SectionExercise>(
  exercises: readonly T[],
): SectionGroup<T>[] {
  const sections = workoutSectionsOf(exercises);
  const groups: SectionGroup<T>[] = [];
  exercises.forEach((exercise, i) => {
    const section = sections[i] ?? "main";
    const current = groups.at(-1);
    if (current && current.section === section) current.items.push(exercise);
    else groups.push({ section, start: i, items: [exercise] });
  });
  return groups;
}

const rank = (section: WorkoutSection) => WORKOUT_SECTIONS.indexOf(section);

/** The section a newly added exercise of this category belongs to. */
export function sectionForCategory(category?: string): WorkoutSection {
  if (category === "warmup") return "warmup";
  if (category === "cardio") return "cardio";
  if (category === "stretching") return "cooldown";
  return "main";
}

/**
 * Where a newly added exercise goes, so it lands in its section: right after the last exercise
 * of its own or an earlier section, and never inside a superset. A warm-up move goes to the end
 * of the warm-up, strength to the end of the main work, cardio after it and a stretch at the end.
 */
export function sectionInsertIndex(
  exercises: readonly SectionExercise[],
  category?: string,
): number {
  const target = rank(sectionForCategory(category));
  const sections = workoutSectionsOf(exercises);
  let index = 0;
  sections.forEach((section, i) => {
    if (rank(section) <= target) index = i + 1;
  });
  while (
    index > 0 &&
    index < exercises.length &&
    (exercises[index]?.supersetGroup ?? null) !== null &&
    exercises[index]?.supersetGroup === exercises[index - 1]?.supersetGroup
  ) {
    index++;
  }
  return index;
}
