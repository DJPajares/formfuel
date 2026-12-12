// Exercise availability (2026-12-12, replacing the free-text "Available at" of 2026-12-08).
// A person names the gyms they train at once ("Where you train"), then each exercise records, per
// gym, whether they can do it there. Most of it fills itself while they train: logging a set at a
// gym marks the exercise available there, and swapping one out can record that it isn't. The
// client edits it; their coach reads it.

export const GYM_LIMITS = { nameMaxLength: 60, maxPerUser: 12 } as const;

/** One of a person's gyms (or other places they train). */
export interface GymRecord {
  id: string;
  name: string;
}

/**
 * Where a client can do one exercise, as the device and the API exchange it. A gym in `gymIds`
 * has it, a gym in `notGymIds` doesn't, any other gym is unknown. Both empty means not set.
 */
export interface ExerciseAvailabilityRecord {
  exerciseId: string;
  gymIds: string[];
  notGymIds: string[];
  /** ISO timestamp from the device clock; the latest wins on sync (PRD §20.1). */
  updatedAt: string;
}

/** The two gym lists of an exercise, without its id or time. */
export interface GymSets {
  gymIds: readonly string[];
  notGymIds: readonly string[];
}

export type GymStatus = "yes" | "no" | "unknown";

export const EMPTY_GYM_SETS: GymSets = { gymIds: [], notGymIds: [] };

/** Puts a gym name on one line, trims it and caps it at the limit. */
export function normalizeGymName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, GYM_LIMITS.nameMaxLength).trim();
}

/**
 * Keeps only gyms in `known` (when given), drops repeats, and keeps the lists apart (a gym in
 * both counts as available).
 */
export function cleanGymSets(
  sets: GymSets,
  known?: ReadonlySet<string>,
): { gymIds: string[]; notGymIds: string[] } {
  const keep = (id: string) => known === undefined || known.has(id);
  const gymIds = [...new Set(sets.gymIds)].filter(keep);
  const yes = new Set(gymIds);
  const notGymIds = [...new Set(sets.notGymIds)].filter((id) => keep(id) && !yes.has(id));
  return { gymIds, notGymIds };
}

/** Whether nothing is recorded for the exercise. */
export function isUnset(sets: GymSets | undefined): boolean {
  return !sets || (sets.gymIds.length === 0 && sets.notGymIds.length === 0);
}

/** Whether the exercise can be done at a gym: yes, no or unknown (also with no gym picked). */
export function statusAt(sets: GymSets | undefined, gymId: string | null): GymStatus {
  if (!sets || !gymId) return "unknown";
  if (sets.gymIds.includes(gymId)) return "yes";
  if (sets.notGymIds.includes(gymId)) return "no";
  return "unknown";
}

/**
 * A hand edit of one gym (a tap on its chip). Turning a gym on when no gym had the exercise yet
 * also marks the person's other gyms as not having it: they saw those chips and left them off.
 * Turning one off marks it as not having it.
 */
export function setGym(
  sets: GymSets | undefined,
  gymId: string,
  available: boolean,
  allGymIds: readonly string[],
): GymSets {
  const current = sets ?? EMPTY_GYM_SETS;
  if (available) {
    const first = current.gymIds.length === 0;
    const gymIds = [...current.gymIds.filter((id) => id !== gymId), gymId];
    const notGymIds = first
      ? allGymIds.filter((id) => id !== gymId)
      : current.notGymIds.filter((id) => id !== gymId);
    return cleanGymSets({ gymIds, notGymIds });
  }
  return cleanGymSets({
    gymIds: current.gymIds.filter((id) => id !== gymId),
    notGymIds: [...current.notGymIds.filter((id) => id !== gymId), gymId],
  });
}

/**
 * Learned from a workout: the person logged a set of the exercise at this gym, so it's available
 * there. Changes nothing when that's already known (null), so a workout doesn't rewrite it.
 */
export function learnAvailable(sets: GymSets | undefined, gymId: string): GymSets | null {
  if (statusAt(sets, gymId) === "yes") return null;
  const current = sets ?? EMPTY_GYM_SETS;
  return cleanGymSets({
    gymIds: [...current.gymIds, gymId],
    notGymIds: current.notGymIds.filter((id) => id !== gymId),
  });
}

/** The person swapped the exercise out and said it isn't at this gym. */
export function markNotAvailable(sets: GymSets | undefined, gymId: string): GymSets {
  const current = sets ?? EMPTY_GYM_SETS;
  return cleanGymSets({
    gymIds: current.gymIds.filter((id) => id !== gymId),
    notGymIds: [...current.notGymIds.filter((id) => id !== gymId), gymId],
  });
}
