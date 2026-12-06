/**
 * Workout sections: Warm-up, Main and Cool-down. The coach sets each exercise's section; an
 * exercise without one (planned before sections existed) gets one worked out from its library
 * category and its place in the workout. Pure functions: no framework or database imports.
 */
import type { SetType } from "./plans";
import { type DurationExercise, estimateDaySeconds } from "./rotation";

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
 * the main work is the exercises set to Main plus the unset strength work (or, with no unset
 * strength, the unset cardio). Before the first main exercise is the warm-up, from the first to the last is Main,
 * and after the last, cardio is Main (a finisher) and anything else is the cool-down. A workout
 * with no main work is all Main. An exercise with only warm-up sets is never main work.
 * A superset stays in one section: Main when a member is set to Main, else the first one chosen
 * for a member, else Main when any member is main work, else its first member's.
 */
export function workoutSectionsOf(exercises: readonly SectionExercise[]): WorkoutSection[] {
  const chosen = exercises.map(chosenSection);
  // The automatic main work comes from the exercises with no section; set ones never change it.
  let auto = exercises.map((exercise, i) => chosen[i] === null && isStrengthWork(exercise));
  if (!auto.includes(true)) {
    auto = exercises.map((exercise, i) => chosen[i] === null && isCardioWork(exercise));
  }
  const anchors = auto.map((isAuto, i) => isAuto || chosen[i] === "main");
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
    const own = chosen.slice(start, end);
    const picked = own.includes("main") ? "main" : own.find((section) => section !== null);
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

export interface SectionDuration {
  section: WorkoutSection;
  exerciseCount: number;
  seconds: number;
  /** Estimated duration in whole minutes, at least 1 when the section has exercises. */
  minutes: number;
}

/**
 * Estimated duration per workout section (Warm-up, Main, Cool-down) in canonical order, skipping
 * empty sections. Uses `estimateDaySeconds` so supersets count rest once per round.
 */
export function sectionDurations(
  exercises: readonly (SectionExercise & DurationExercise)[],
): SectionDuration[] {
  const sections = workoutSectionsOf(exercises);
  const bySection = new Map<WorkoutSection, (SectionExercise & DurationExercise)[]>();
  exercises.forEach((exercise, i) => {
    const section = sections[i] ?? "main";
    const list = bySection.get(section) ?? [];
    list.push(exercise);
    bySection.set(section, list);
  });
  const result: SectionDuration[] = [];
  for (const section of WORKOUT_SECTIONS) {
    const items = bySection.get(section);
    if (!items || items.length === 0) continue;
    const seconds = estimateDaySeconds(items);
    result.push({
      section,
      exerciseCount: items.length,
      seconds,
      minutes: Math.max(1, Math.round(seconds / 60)),
    });
  }
  return result;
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

/** The first and one-past-last index of the superset run holding `index` (or just `index`). */
function runAt(exercises: readonly SectionExercise[], index: number): [number, number] {
  const group = exercises[index]?.supersetGroup ?? null;
  let start = index;
  let end = index + 1;
  if (group !== null) {
    while (start > 0 && exercises[start - 1]?.supersetGroup === group) start--;
    while (end < exercises.length && exercises[end]?.supersetGroup === group) end++;
  }
  return [start, end];
}

function withSection<T extends SectionExercise>(
  exercises: readonly T[],
  [start, end]: [number, number],
  section: WorkoutSection,
): T[] {
  return exercises.map((exercise, i) =>
    i >= start && i < end ? { ...exercise, section } : exercise,
  );
}

/**
 * Sets the section of the exercise at `index`, and of the rest of its superset. When it shows in
 * another section now, they move to the end of the new one; when it already shows there, they
 * stay put and the section is only saved.
 */
export function moveToSection<T extends SectionExercise>(
  exercises: readonly T[],
  index: number,
  section: WorkoutSection,
): T[] {
  if (!exercises[index]) return [...exercises];
  const [start, end] = runAt(exercises, index);
  const shown = workoutSectionsOf(exercises);
  if (shown[index] === section) return withSection(exercises, [start, end], section);
  const run = exercises.map((_, i) => i).filter((i) => i >= start && i < end);
  const rest = exercises.map((_, i) => i).filter((i) => i < start || i >= end);
  // Place it against the sections the others show now.
  const at = sectionInsertIndex(
    rest.map((i) => ({ ...exercises[i]!, section: shown[i]! })),
    section,
  );
  return [...rest.slice(0, at), ...run, ...rest.slice(at)].map((i) =>
    i >= start && i < end ? { ...exercises[i]!, section } : exercises[i]!,
  );
}

/**
 * After the exercise at `index` was moved or linked: keeps sections in order (warm-up, main,
 * cool-down). When its section no longer fits between its neighbours, it (and its superset) takes
 * the neighbour's section; members of a superset that disagree are given the one it shows in.
 */
export function fitSection<T extends SectionExercise>(exercises: readonly T[], index: number): T[] {
  if (!exercises[index]) return [...exercises];
  const [start, end] = runAt(exercises, index);
  const shown = workoutSectionsOf(exercises);
  const own = shown[index] ?? "main";
  const before = start > 0 ? shown[start - 1] : undefined;
  const after = end < exercises.length ? shown[end] : undefined;
  let section = own;
  if (before && rank(before) > rank(own)) section = before;
  else if (after && rank(after) < rank(own)) section = after;
  const chosen = exercises.slice(start, end).map(chosenSection);
  const settled = section === own && chosen.every((c) => c === chosen[0]);
  return settled ? [...exercises] : withSection(exercises, [start, end], section);
}
