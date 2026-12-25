/** Finding exercises by name, muscle, equipment and category. Pure functions. */
import { splitSupersetQuery } from "./supersets";
import {
  type EquipmentFilter,
  type ExerciseCategory,
  EXERCISE_LIMITS,
  isMuscle,
  matchesEquipmentFilter,
} from "./muscles";
import { MUSCLE_GROUP_OF, type MuscleGroup } from "./plan-insights";
import type { ExerciseOption } from "./plan-draft";

/** Translated labels the search matches against, besides the exercise name. */
export interface SearchLabels {
  muscle: (id: string) => string;
  equipment: (id: string) => string;
  category?: (id: string) => string;
}

export interface ExerciseFilters {
  category?: ExerciseCategory | null;
  group: MuscleGroup | null;
  equipment: EquipmentFilter | null;
}

/** Whether an exercise works this muscle group as a main muscle. */
export function worksGroup(exercise: ExerciseOption, group: MuscleGroup): boolean {
  return exercise.primaryMuscles.some((m) => isMuscle(m) && MUSCLE_GROUP_OF[m] === group);
}

/**
 * The exercises matching a typed query and the filters, best first: names that start with the
 * query, then names that contain it, then the rest whose muscles, equipment, or category match
 * every word.
 */
export function searchExercises(
  exercises: readonly ExerciseOption[],
  query: string,
  labels: SearchLabels,
  filters: ExerciseFilters = { category: null, group: null, equipment: null },
): ExerciseOption[] {
  const q = query.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/) : [];
  return exercises
    .filter((ex) => !filters.category || ex.category === filters.category)
    .filter((ex) => filters.group === null || worksGroup(ex, filters.group))
    .filter(
      (ex) => filters.equipment === null || matchesEquipmentFilter(ex.equipment, filters.equipment),
    )
    .map((ex) => {
      const name = ex.name.toLowerCase();
      if (tokens.length > 0) {
        const categoryText = labels.category ? labels.category(ex.category).toLowerCase() : "";
        const haystack = [
          name,
          ...ex.primaryMuscles.map((m) => labels.muscle(m).toLowerCase()),
          ...ex.secondaryMuscles.map((m) => labels.muscle(m).toLowerCase()),
          labels.equipment(ex.equipment).toLowerCase(),
          ex.category.toLowerCase(),
          categoryText,
          categoryText.replace(/-/g, " "),
        ].join(" ");
        if (!tokens.every((tk) => haystack.includes(tk))) return null;
      }
      const rank = !q ? 0 : name.startsWith(q) ? 0 : name.includes(q) ? 1 : 2;
      return { ex, rank };
    })
    .filter((m) => m !== null)
    .toSorted((a, b) => a.rank - b.rank || a.ex.name.localeCompare(b.ex.name))
    .map((m) => m.ex);
}

/** A typed query as an exercise name: each word capitalized, within the name limit. */
export function nameFromQuery(query: string): string {
  return query
    .replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase())
    .slice(0, EXERCISE_LIMITS.name)
    .trim();
}

const wordsOf = (name: string) => name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Whether every word of `inner` (two or more) is in `outer`. */
const contains = (outer: string[], inner: string[]) =>
  inner.length >= 2 && inner.every((word) => outer.includes(word));

/**
 * An existing exercise close to a name the coach is about to create: the same name, or one whose
 * words (two or more) all appear in the other ("Landmine Press" for "Landmine Press
 * (half-kneeling)"). A single shared word ("Press") isn't close. Null when none is.
 */
export function closeMatch<T extends { name: string }>(
  name: string,
  exercises: readonly T[],
): T | null {
  const typed = wordsOf(name);
  if (typed.length === 0) return null;
  const same = exercises.find((ex) => wordsOf(ex.name).join(" ") === typed.join(" "));
  if (same) return same;
  return (
    exercises
      .filter((ex) => {
        const other = wordsOf(ex.name);
        return contains(typed, other) || contains(other, typed);
      })
      // The closest in length is the likeliest duplicate.
      .toSorted(
        (a, b) =>
          Math.abs(wordsOf(a.name).length - typed.length) -
          Math.abs(wordsOf(b.name).length - typed.length),
      )[0] ?? null
  );
}

/**
 * A superset typed as "incline press + push-up": each name's best match, or the first name that
 * matches nothing. Null when the query isn't a superset.
 */
export function matchSuperset(
  exercises: readonly ExerciseOption[],
  query: string,
  labels: SearchLabels,
): { exercises: ExerciseOption[]; missing: null } | { exercises: null; missing: string } | null {
  const names = splitSupersetQuery(query);
  if (!names) return null;
  const found: ExerciseOption[] = [];
  for (const name of names) {
    const match = searchExercises(exercises, name, labels).find((ex) => !found.includes(ex));
    if (!match) return { exercises: null, missing: name };
    found.push(match);
  }
  return { exercises: found, missing: null };
}
