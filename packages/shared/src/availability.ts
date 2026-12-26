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

/** The gym lists with one gym's status changed, for what a workout finds out about that gym. */
export function withStatusAt(
  sets: GymSets | undefined,
  gymId: string,
  status: GymStatus,
): { gymIds: string[]; notGymIds: string[] } {
  const others = (ids: readonly string[] = []) => ids.filter((id) => id !== gymId);
  return cleanGymSets({
    gymIds: [...others(sets?.gymIds), ...(status === "yes" ? [gymId] : [])],
    notGymIds: [...others(sets?.notGymIds), ...(status === "no" ? [gymId] : [])],
  });
}

/**
 * Whether a workout offers the question "Is it at this gym?" for an exercise: only at a known gym,
 * for one that needs equipment, and while the answer isn't known.
 */
export function asksGym(
  sets: GymSets | undefined,
  gymId: string | null,
  equipment: string | null | undefined,
): boolean {
  return gymId !== null && equipment !== "bodyweight" && statusAt(sets, gymId) === "unknown";
}

/**
 * What a workout found out about an exercise: a logged set or "It's here" says yes, "Not here" says
 * no. Kept with the workout, so picking another gym can take it back and say it of that one.
 */
export interface GymFinding {
  exerciseId: string;
  /** The gym it was said of; null when none was picked, or somewhere else. */
  gymId: string | null;
  said: "yes" | "no";
  /** What was known of that gym before the workout. */
  was: GymStatus;
}

/**
 * Adds what was just found out. Saying it again, or the opposite, keeps what was known before, unless
 * the gym was changed by hand in between: then that is what was known.
 */
export function addGymFinding(
  findings: readonly GymFinding[],
  found: GymFinding,
): readonly GymFinding[] {
  const before = findings.find(({ exerciseId }) => exerciseId === found.exerciseId);
  if (!before) return [...findings, found];
  const byHand = found.gymId === before.gymId && found.was !== before.said;
  // The same thing twice from two quick taps carries the same `was`.
  const was = byHand ? found.was : before.was;
  if (before.said === found.said && before.was === was) return findings;
  return findings.map((one) => (one === before ? { ...before, said: found.said, was } : one));
}

/**
 * The workout was at another gym than picked: the old gym gets back what was known of it, unless it
 * was changed by hand since, and the new one gets what was found out. `sets` is null when nothing
 * changes.
 */
export function moveGymFinding(
  sets: GymSets | undefined,
  finding: GymFinding,
  gymId: string | null,
): { sets: GymSets | null; finding: GymFinding } {
  if (finding.gymId === gymId) return { sets: null, finding };
  let next = sets;
  if (finding.gymId !== null && finding.was !== finding.said) {
    if (statusAt(sets, finding.gymId) === finding.said) {
      next = withStatusAt(sets, finding.gymId, finding.was);
    }
  }
  const was = statusAt(next, gymId);
  if (gymId !== null && was !== finding.said) next = withStatusAt(next, gymId, finding.said);
  return { sets: next && next !== sets ? next : null, finding: { ...finding, gymId, was } };
}

/**
 * The gym a person trains at in a workout: the one they picked, or their only one. Null when that
 * isn't known or is somewhere else. `picked` is undefined until they pick.
 */
export function gymOf(
  gyms: readonly GymRecord[],
  picked: string | null | undefined,
): { gym: GymRecord | null; needsPick: boolean } {
  if (picked === null) return { gym: null, needsPick: false };
  const gym = gyms.find(({ id }) => id === picked) ?? (gyms.length === 1 ? gyms[0]! : null);
  return { gym, needsPick: gym === null && gyms.length > 1 };
}
