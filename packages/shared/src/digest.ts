import { addDays } from "./rotation";

/**
 * The weekly adherence digest (PRD §18): one week of one client, for their coach. A past week is
 * stable: its target comes from the target history, never from the plan as it is now.
 */

/** A change of the client's weekly session target, from `effectiveFrom` (a local date) on. */
export interface WeeklyTargetChangeRecord {
  effectiveFrom: string;
  weeklyTarget: number | null;
}

/**
 * The date a target change takes effect from, given the coach's device date (when sent) and the
 * server's clock. A device date within a day of the server's UTC date is a real time zone (UTC-12
 * to UTC+14) and is used. Otherwise, or when there is none, the latest date anywhere on Earth
 * (UTC + 1 day): the change may start a day late, but never reaches back into a week that has
 * already closed for the coach (PRD §18).
 */
export function targetChangeDate(localDate: string | undefined, now: Date): string {
  const utc = now.toISOString().slice(0, 10);
  if (localDate && localDate >= addDays(utc, -1) && localDate <= addDays(utc, 1)) return localDate;
  return addDays(utc, 1);
}

/**
 * The target a week counts against: the latest change on or before its last day (Sunday), so a
 * change made during a week applies to that week, and never to the weeks before it. Null before
 * the first change.
 */
export function targetForWeek(
  changes: readonly WeeklyTargetChangeRecord[],
  weekEnd: string,
): number | null {
  let latest: WeeklyTargetChangeRecord | null = null;
  for (const change of changes) {
    // Calendar dates in "YYYY-MM-DD" compare correctly as strings.
    if (change.effectiveFrom > weekEnd) continue;
    if (!latest || change.effectiveFrom >= latest.effectiveFrom) latest = change;
  }
  return latest?.weeklyTarget ?? null;
}

export interface ReadinessAverages {
  /** Mean energy over the workouts that recorded it, to one decimal, or null when none did. */
  energy: number | null;
  soreness: number | null;
  /** Workouts with at least one readiness answer. */
  checks: number;
}

/** The mean to one decimal, or null with no values. */
function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10;
}

/** Average readiness over a week's workouts; a skipped pulse (null) is left out, not counted as 0. */
export function readinessAverages(
  sessions: readonly { readinessEnergy: number | null; readinessSoreness: number | null }[],
): ReadinessAverages {
  const energy = sessions.flatMap((s) => (s.readinessEnergy === null ? [] : [s.readinessEnergy]));
  const soreness = sessions.flatMap((s) =>
    s.readinessSoreness === null ? [] : [s.readinessSoreness],
  );
  return {
    energy: mean(energy),
    soreness: mean(soreness),
    checks: sessions.filter((s) => s.readinessEnergy !== null || s.readinessSoreness !== null)
      .length,
  };
}
