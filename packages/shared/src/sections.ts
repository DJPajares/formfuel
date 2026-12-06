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

/** Strength work with at least one set that isn't a warm-up set (or no sets yet). */
function isStrengthWork(exercise: SectionExercise): boolean {
  if (exercise.category !== undefined && exercise.category !== "strength") return false;
  const sets = exercise.sets ?? [];
  return sets.length === 0 || sets.some((set) => set.setType !== "warmup");
}

/**
 * The section of each exercise, in order. The main work is the strength exercises, or the cardio
 * when a workout has no strength. Everything before the first main exercise is the warm-up.
 * Everything from the first to the last main exercise is Main. After the last one, cardio is
 * Cardio and anything else is the cool-down. A workout with no strength or cardio is all Main.
 * The members of a superset always share the section of its first member.
 */
export function workoutSectionsOf(exercises: readonly SectionExercise[]): WorkoutSection[] {
  let anchors = exercises.map(isStrengthWork);
  if (!anchors.includes(true)) anchors = exercises.map((e) => e.category === "cardio");
  const first = anchors.indexOf(true);
  const last = anchors.lastIndexOf(true);
  const sections = exercises.map((exercise, i): WorkoutSection => {
    if (first === -1) return "main";
    if (i < first) return "warmup";
    if (i <= last) return "main";
    return exercise.category === "cardio" ? "cardio" : "cooldown";
  });
  for (let i = 1; i < exercises.length; i++) {
    const group = exercises[i]?.supersetGroup ?? null;
    if (group !== null && exercises[i - 1]?.supersetGroup === group) {
      sections[i] = sections[i - 1] ?? "main";
    }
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
 * headers only when there is more than one group (`hasSections`).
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

/** Whether a workout splits into more than one section, so headers are worth showing. */
export function hasSections(exercises: readonly SectionExercise[]): boolean {
  return new Set(workoutSectionsOf(exercises)).size > 1;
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
