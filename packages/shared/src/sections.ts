/**
 * Workout sections: Warm-up, Main and Cool-down. The coach sets each exercise's section; an
 * exercise without one (planned before sections existed) gets one worked out from its library
 * category and its place in the workout. Pure functions: no framework or database imports.
 */
import type { SetType } from "./plans";

export const WORKOUT_SECTIONS = ["warmup", "main", "cooldown"] as const;
export type WorkoutSection = (typeof WORKOUT_SECTIONS)[number];

export function isWorkoutSection(value: unknown): value is WorkoutSection {
  return (WORKOUT_SECTIONS as readonly unknown[]).includes(value);
}

export interface SectionExercise {
  /** The section the coach chose; null or missing: worked out automatically. */
  section?: string | null;
  /** The library category: strength, warmup, stretching or cardio. Missing counts as strength. */
  category?: string;
  supersetGroup?: number | null;
  sets?: readonly { setType: SetType }[];
}

function chosenSection(exercise: SectionExercise): WorkoutSection | null {
  return isWorkoutSection(exercise.section) ? exercise.section : null;
}

/** At least one set that isn't a warm-up set (or no sets yet). Only warm-up sets: easy work. */
function hasWorkSets(exercise: SectionExercise): boolean {
  const sets = exercise.sets ?? [];
  return sets.length === 0 || sets.some((set) => set.setType !== "warmup");
}

/** Strength work (a warm-up move given Working sets counts too). */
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
 * The section of each exercise, in order. A section the coach chose always wins. For the rest,
 * the main work is the exercises set to Main plus the strength work (or, with no strength, the
 * cardio). Before the first main exercise is the warm-up, from the first to the last is Main,
 * and after the last, cardio is Main (a finisher) and anything else is the cool-down. A workout
 * with no main work is all Main. An exercise with only warm-up sets is never main work.
 * A superset stays in one section: the first one chosen for a member, else Main when any member
 * is main work, else its first member's.
 */
export function workoutSectionsOf(exercises: readonly SectionExercise[]): WorkoutSection[] {
  const chosen = exercises.map(chosenSection);
  let anchors = exercises.map(
    (exercise, i) => chosen[i] === "main" || (chosen[i] === null && isStrengthWork(exercise)),
  );
  if (!anchors.includes(true)) {
    anchors = exercises.map((exercise, i) => chosen[i] === null && isCardioWork(exercise));
  }
  const first = anchors.indexOf(true);
  const last = anchors.lastIndexOf(true);
  const sections = exercises.map((exercise, i): WorkoutSection => {
    const own = chosen[i];
    if (own) return own;
    if (first === -1) return "main";
    if (i < first) return "warmup";
    if (i <= last) return "main";
    return isCardioWork(exercise) ? "main" : "cooldown";
  });

  let start = 0;
  while (start < exercises.length) {
    const group = exercises[start]?.supersetGroup ?? null;
    let end = start + 1;
    if (group !== null) {
      while (end < exercises.length && exercises[end]?.supersetGroup === group) end++;
    }
    const run = sections.slice(start, end);
    const picked = chosen.slice(start, end).find((section) => section !== null);
    const section = picked ?? (run.includes("main") ? "main" : (run[0] ?? "main"));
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

/** The section a newly added exercise of this category starts in. */
export function sectionForCategory(category?: string): WorkoutSection {
  if (category === "warmup") return "warmup";
  if (category === "stretching") return "cooldown";
  return "main";
}

/**
 * Where an exercise of `section` goes: right after the last exercise in its own or an earlier
 * section, and never inside a superset.
 */
export function sectionInsertIndex(
  exercises: readonly SectionExercise[],
  section: WorkoutSection,
): number {
  const target = rank(section);
  const sections = workoutSectionsOf(exercises);
  let index = 0;
  sections.forEach((current, i) => {
    if (rank(current) <= target) index = i + 1;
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

/**
 * Sets the section of the exercise at `index`, and of the rest of its superset, and moves them
 * to the end of that section.
 */
export function moveToSection<T extends SectionExercise>(
  exercises: readonly T[],
  index: number,
  section: WorkoutSection,
): T[] {
  if (!exercises[index]) return [...exercises];
  const group = exercises[index]?.supersetGroup ?? null;
  let start = index;
  let end = index + 1;
  if (group !== null) {
    while (start > 0 && exercises[start - 1]?.supersetGroup === group) start--;
    while (end < exercises.length && exercises[end]?.supersetGroup === group) end++;
  }
  const run = exercises.map((_, i) => i).filter((i) => i >= start && i < end);
  const rest = exercises.map((_, i) => i).filter((i) => i < start || i >= end);
  // Place it against the sections the others show now.
  const shown = workoutSectionsOf(exercises);
  const at = sectionInsertIndex(
    rest.map((i) => ({ ...exercises[i]!, section: shown[i]! })),
    section,
  );
  return [...rest.slice(0, at), ...run, ...rest.slice(at)].map((i) =>
    i >= start && i < end ? { ...exercises[i]!, section } : exercises[i]!,
  );
}
