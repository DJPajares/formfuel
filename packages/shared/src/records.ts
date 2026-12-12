/**
 * PRs and volume (PRD §11). Pure functions shared by the API and the web app. Loads are kilograms.
 *
 * - Volume: load x reps over working and drop sets. Warm-ups never count.
 * - PRs: working sets only (warm-ups and drop sets never count), per exercise performed. Heaviest
 *   load, best estimated 1RM (Epley, 1 to 12 reps) and most reps at a given load. A tie is not a
 *   PR, and an exercise with no history has nothing to beat yet, so its first session sets none.
 */

import { countsForStrengthMetrics } from "./muscles";
import type { SetType } from "./plans";

/** A logged set as the PR and volume rules need it. */
export interface RecordSet {
  exerciseId: string;
  setType: SetType;
  reps: number;
  loadKg: number;
  durationSeconds?: number | null;
  category?: string;
}

/** The most reps the estimated 1RM accepts; higher-rep sets estimate it poorly. */
export const E1RM_MAX_REPS = 12;

/** Loads compare as the server stores them (3 decimals), so a set reads the same before and after
 *  sync, and 100 lb entered twice is a tie. */
const milli = (kg: number) => Math.round(kg * 1000);

/** Epley: load x (1 + reps / 30), for 1 to 12 reps with a load. Otherwise null. */
export function estimatedOneRepMax(loadKg: number, reps: number): number | null {
  if (loadKg <= 0 || reps < 1 || reps > E1RM_MAX_REPS) return null;
  // As one division, so equal estimates from different sets (90 x 10, 100 x 6) compare equal.
  return (loadKg * (30 + reps)) / 30;
}

/** A session's volume in kilograms: load x reps over working and drop sets. */
export function sessionVolumeKg(sets: readonly RecordSet[]): number {
  return sets
    .filter(
      (set) =>
        set.setType !== "warmup" &&
        set.durationSeconds == null &&
        countsForStrengthMetrics(set.category),
    )
    .reduce((sum, set) => sum + set.loadKg * set.reps, 0);
}

export type PersonalRecordKind = "load" | "e1rm" | "reps";

/**
 * A new PR. For "load" and "e1rm", `value` and `previous` are kilograms; for "reps" they are reps
 * at `loadKg`. `loadKg` and `reps` are the set that set it.
 */
export interface PersonalRecord {
  exerciseId: string;
  kind: PersonalRecordKind;
  loadKg: number;
  reps: number;
  value: number;
  previous: number;
}

interface Bests {
  /** Heaviest load, in grams. */
  load: number;
  /** Best estimated 1RM, scaled to a whole number: grams x (30 + reps). Exact, so the same set
   *  compares equal whether its load was rounded by the server or not. */
  e1rm: number;
  e1rmSet: RecordSet | null;
  loadSet: RecordSet | null;
  /** Most reps at each load, by load in grams. */
  reps: Map<number, { reps: number; set: RecordSet }>;
}

function bestsByExercise(sets: readonly RecordSet[]): Map<string, Bests> {
  const result = new Map<string, Bests>();
  for (const set of sets) {
    if (
      set.setType !== "working" ||
      set.reps < 1 ||
      set.durationSeconds != null ||
      !countsForStrengthMetrics(set.category)
    ) {
      continue;
    }
    let bests = result.get(set.exerciseId);
    if (!bests) {
      bests = { load: -1, e1rm: -1, e1rmSet: null, loadSet: null, reps: new Map() };
      result.set(set.exerciseId, bests);
    }
    const load = milli(set.loadKg);
    if (load > bests.load) Object.assign(bests, { load, loadSet: set });
    if (estimatedOneRepMax(set.loadKg, set.reps) !== null) {
      const e1rm = load * (30 + set.reps);
      if (e1rm > bests.e1rm) Object.assign(bests, { e1rm, e1rmSet: set });
    }
    const atLoad = bests.reps.get(load);
    if (!atLoad || set.reps > atLoad.reps) bests.reps.set(load, { reps: set.reps, set });
  }
  return result;
}

function mergeBests(target: Map<string, Bests>, source: Map<string, Bests>): void {
  for (const [exerciseId, incoming] of source) {
    const existing = target.get(exerciseId);
    if (!existing) {
      target.set(exerciseId, {
        load: incoming.load,
        e1rm: incoming.e1rm,
        e1rmSet: incoming.e1rmSet,
        loadSet: incoming.loadSet,
        reps: new Map(incoming.reps),
      });
      continue;
    }
    if (incoming.load > existing.load) {
      existing.load = incoming.load;
      existing.loadSet = incoming.loadSet;
    }
    if (incoming.e1rm > existing.e1rm) {
      existing.e1rm = incoming.e1rm;
      existing.e1rmSet = incoming.e1rmSet;
    }
    for (const [load, entry] of incoming.reps) {
      const prev = existing.reps.get(load);
      if (!prev || entry.reps > prev.reps) existing.reps.set(load, entry);
    }
  }
}

function recordsAgainstBests(
  current: Map<string, Bests>,
  before: Map<string, Bests>,
): PersonalRecord[] {
  const records: PersonalRecord[] = [];
  for (const [exerciseId, now] of current) {
    const past = before.get(exerciseId);
    if (!past) continue;
    // After bodyweight only, added load is a new way of doing it, not a heavier one.
    if (now.loadSet && past.loadSet && past.load > 0 && now.load > past.load) {
      records.push({
        exerciseId,
        kind: "load",
        loadKg: now.loadSet.loadKg,
        reps: now.loadSet.reps,
        value: now.loadSet.loadKg,
        previous: past.loadSet.loadKg,
      });
    }
    if (now.e1rmSet && past.e1rmSet && now.e1rm > past.e1rm) {
      records.push({
        exerciseId,
        kind: "e1rm",
        loadKg: now.e1rmSet.loadKg,
        reps: now.e1rmSet.reps,
        value: now.e1rm / 30 / 1000,
        previous: past.e1rm / 30 / 1000,
      });
    }
    for (const [load, { reps, set }] of now.reps) {
      const pastReps = past.reps.get(load)?.reps;
      if (pastReps !== undefined && reps > pastReps) {
        records.push({
          exerciseId,
          kind: "reps",
          loadKg: set.loadKg,
          reps,
          value: reps,
          previous: pastReps,
        });
      }
    }
  }
  return records;
}

/**
 * The PRs a session sets against earlier sessions (PRD §11), at most one of each kind per
 * exercise, and one "reps" PR per load. Bodyweight sets (no load) can only set "reps" PRs.
 * `history` is every earlier set of the exercises; this session's own sets are not in it.
 */
export function newPersonalRecords(
  session: readonly RecordSet[],
  history: readonly RecordSet[],
): PersonalRecord[] {
  return recordsAgainstBests(bestsByExercise(session), bestsByExercise(history));
}

/**
 * The PRs each session set, for a history of sessions in the order they were done (oldest first).
 * Each session is measured against `before` (earlier sets) and every session ahead of it, in
 * O(totalSets) time.
 */
export function personalRecordsBySession(
  sessions: readonly { sets: readonly RecordSet[] }[],
  before: readonly RecordSet[] = [],
): PersonalRecord[][] {
  const running = bestsByExercise(before);
  return sessions.map(({ sets }) => {
    const current = bestsByExercise(sets);
    const records = recordsAgainstBests(current, running);
    mergeBests(running, current);
    return records;
  });
}
