/**
 * Client workout progress, streaks, session deltas, muscle focus and milestones.
 * Pure rules shared by the API and the web app; loads are kilograms and dates are local
 * "YYYY-MM-DD" strings (no time zone conversion).
 */

import { targetForWeek, type WeeklyTargetChangeRecord } from "./digest";
import { countsForStrengthMetrics } from "./muscles";
import type { SetType } from "./plans";
import { estimatedOneRepMax, type RecordSet, sessionVolumeKg } from "./records";
import { addDays, weekOf } from "./rotation";

const milli = (kg: number) => Math.round(kg * 1000);

export interface WeeklyStreak {
  /** Consecutive Mon–Sun weeks meeting the target (counts from last week if this week is still open). */
  current: number;
  /** Longest consecutive run of Mon–Sun weeks meeting the target. */
  best: number;
}

export interface ConsistencyWeek {
  weekStart: string;
  weekEnd: string;
  completed: number;
  target: number | null;
  met: boolean;
  /** Unique local dates in this week that had at least one finished workout, sorted ascending. */
  dates: string[];
}

function groupDatesByWeek(sessionDates: readonly string[]): Map<string, string[]> {
  const byWeek = new Map<string, string[]>();
  for (const date of sessionDates) {
    const start = weekOf(date).start;
    const list = byWeek.get(start);
    if (list) list.push(date);
    else byWeek.set(start, [date]);
  }
  return byWeek;
}

function weekTarget(
  weekEnd: string,
  targetChanges: readonly WeeklyTargetChangeRecord[],
  fallbackTarget: number | null,
): number | null {
  if (targetChanges.length === 0) return fallbackTarget;
  return targetForWeek(targetChanges, weekEnd);
}

function isWeekMet(completed: number, target: number | null): boolean {
  const required = target !== null && target > 0 ? target : 1;
  return completed >= required;
}

/**
 * Consecutive Monday–Sunday weeks hitting the weekly session target (or >= 1 session when no
 * target is set). If this week has not yet reached its target, the current streak still counts
 * from last week so a streak is never broken mid-week.
 */
export function weeklyStreak(input: {
  today: string;
  sessionDates: readonly string[];
  targetChanges?: readonly WeeklyTargetChangeRecord[];
  fallbackTarget?: number | null;
}): WeeklyStreak {
  const changes = input.targetChanges ?? [];
  const fallback = input.fallbackTarget ?? null;
  const byWeek = groupDatesByWeek(input.sessionDates);
  if (byWeek.size === 0) return { current: 0, best: 0 };

  const thisWeekStart = weekOf(input.today).start;
  const metWeeks = new Set<string>();
  for (const [start, dates] of byWeek) {
    if (start > thisWeekStart) continue;
    const end = addDays(start, 6);
    const target = weekTarget(end, changes, fallback);
    if (isWeekMet(dates.length, target)) metWeeks.add(start);
  }
  if (metWeeks.size === 0) return { current: 0, best: 0 };

  // Current streak: start at this week if already met, else last week (this week is still open).
  let cursor = metWeeks.has(thisWeekStart) ? thisWeekStart : addDays(thisWeekStart, -7);
  let current = 0;
  while (metWeeks.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -7);
  }

  // Best streak across all met weeks in O(W log W).
  const sorted = [...metWeeks].toSorted();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const start of sorted) {
    run = prev !== null && start === addDays(prev, 7) ? run + 1 : 1;
    if (run > best) best = run;
    prev = start;
  }

  return { current, best };
}

/**
 * The last `count` Monday–Sunday weeks ending at `today`'s week, oldest first.
 */
export function consistencyWeeks(input: {
  today: string;
  count?: number;
  sessionDates: readonly string[];
  targetChanges?: readonly WeeklyTargetChangeRecord[];
  fallbackTarget?: number | null;
}): ConsistencyWeek[] {
  const count = Math.max(1, input.count ?? 12);
  const changes = input.targetChanges ?? [];
  const fallback = input.fallbackTarget ?? null;
  const byWeek = groupDatesByWeek(input.sessionDates);
  const thisWeekStart = weekOf(input.today).start;

  const weeks: ConsistencyWeek[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const start = addDays(thisWeekStart, -7 * i);
    const end = addDays(start, 6);
    const rawDates = byWeek.get(start) ?? [];
    const uniqueDates = [...new Set(rawDates)].toSorted();
    const target = weekTarget(end, changes, fallback);
    weeks.push({
      weekStart: start,
      weekEnd: end,
      completed: rawDates.length,
      target,
      met: isWeekMet(rawDates.length, target),
      dates: uniqueDates,
    });
  }
  return weeks;
}

export interface SessionComparison {
  currentVolumeKg: number;
  previousVolumeKg: number;
  volumeDeltaKg: number;
  /** Percent change rounded to 1 decimal place, or null when previous volume was 0. */
  volumeDeltaPercent: number | null;
  /** Number of compared exercises where today beat last time on e1RM, load, reps, or working volume. */
  progressedExercises: number;
  /** Number of exercises present in both this session and the previous baseline. */
  comparedExercises: number;
}

interface ExerciseSnapshot {
  bestE1rmScaled: number;
  bestLoadMilli: number;
  maxRepsAtBestLoad: number;
  workingVolumeMilli: number;
}

function summarizeWorkingByExercise(sets: readonly RecordSet[]): Map<string, ExerciseSnapshot> {
  const map = new Map<string, ExerciseSnapshot>();
  for (const set of sets) {
    if (
      set.setType !== "working" ||
      set.reps < 1 ||
      set.durationSeconds != null ||
      !countsForStrengthMetrics(set.category)
    ) {
      continue;
    }
    const loadM = milli(set.loadKg);
    const e1rm = estimatedOneRepMax(set.loadKg, set.reps) !== null ? loadM * (30 + set.reps) : -1;
    const vol = loadM * set.reps;
    const prev = map.get(set.exerciseId);
    if (!prev) {
      map.set(set.exerciseId, {
        bestE1rmScaled: e1rm,
        bestLoadMilli: loadM,
        maxRepsAtBestLoad: set.reps,
        workingVolumeMilli: vol,
      });
      continue;
    }
    if (e1rm > prev.bestE1rmScaled) prev.bestE1rmScaled = e1rm;
    if (loadM > prev.bestLoadMilli) {
      prev.bestLoadMilli = loadM;
      prev.maxRepsAtBestLoad = set.reps;
    } else if (loadM === prev.bestLoadMilli && set.reps > prev.maxRepsAtBestLoad) {
      prev.maxRepsAtBestLoad = set.reps;
    }
    prev.workingVolumeMilli += vol;
  }
  return map;
}

/**
 * Compares a finished session against the previous baseline sets for the same exercises.
 * Warm-ups are excluded from both volume and exercise progression (PRD §11).
 */
export function sessionComparison(input: {
  currentSets: readonly RecordSet[];
  previousSets: readonly RecordSet[];
}): SessionComparison | null {
  if (input.previousSets.length === 0) return null;

  const prevExerciseIds = new Set(input.previousSets.map((set) => set.exerciseId));
  const sharedExerciseIds = new Set(
    input.currentSets
      .filter((set) => prevExerciseIds.has(set.exerciseId))
      .map((set) => set.exerciseId),
  );
  if (sharedExerciseIds.size === 0) return null;

  const currentShared = input.currentSets.filter((set) => sharedExerciseIds.has(set.exerciseId));
  const previousShared = input.previousSets.filter((set) => sharedExerciseIds.has(set.exerciseId));

  const currentVolumeKg = Math.round(sessionVolumeKg(currentShared) * 1000) / 1000;
  const previousVolumeKg = Math.round(sessionVolumeKg(previousShared) * 1000) / 1000;

  const currentByEx = summarizeWorkingByExercise(currentShared);
  const prevByEx = summarizeWorkingByExercise(previousShared);

  let comparedExercises = 0;
  let progressedExercises = 0;
  for (const [exerciseId, cur] of currentByEx) {
    const prev = prevByEx.get(exerciseId);
    if (!prev) continue;
    comparedExercises += 1;
    const beatE1rm =
      cur.bestE1rmScaled > 0 && prev.bestE1rmScaled > 0 && cur.bestE1rmScaled > prev.bestE1rmScaled;
    const beatLoad = prev.bestLoadMilli > 0 && cur.bestLoadMilli > prev.bestLoadMilli;
    const beatRepsAtSameLoad =
      cur.bestLoadMilli === prev.bestLoadMilli && cur.maxRepsAtBestLoad > prev.maxRepsAtBestLoad;
    const beatVolume =
      prev.workingVolumeMilli > 0 && cur.workingVolumeMilli > prev.workingVolumeMilli;
    if (beatE1rm || beatLoad || beatRepsAtSameLoad || beatVolume) {
      progressedExercises += 1;
    }
  }

  if (previousVolumeKg === 0 && comparedExercises === 0) return null;

  const volumeDeltaKg = Math.round((currentVolumeKg - previousVolumeKg) * 1000) / 1000;
  const volumeDeltaPercent =
    previousVolumeKg > 0
      ? Math.round(((currentVolumeKg - previousVolumeKg) / previousVolumeKg) * 1000) / 10
      : null;

  return {
    currentVolumeKg,
    previousVolumeKg,
    volumeDeltaKg,
    volumeDeltaPercent,
    progressedExercises,
    comparedExercises,
  };
}

export interface MuscleSetCount {
  muscle: string;
  sets: number;
}

/**
 * Counts working and drop sets per primary muscle for a period. Warm-ups and non-strength
 * categories (cardio/warmup/cooldown) are excluded (PRD §11).
 */
export function weeklyMuscleSets(
  sets: readonly {
    primaryMuscles: readonly string[];
    setType: SetType;
    category?: string;
    durationSeconds?: number | null;
  }[],
): MuscleSetCount[] {
  const counts = new Map<string, number>();
  for (const set of sets) {
    if (set.setType === "warmup" || !countsForStrengthMetrics(set.category)) continue;
    const uniqueMuscles = new Set(set.primaryMuscles);
    for (const muscle of uniqueMuscles) {
      counts.set(muscle, (counts.get(muscle) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([muscle, count]) => ({ muscle, sets: count }))
    .toSorted((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle));
}

const FIXED_MILESTONES = new Set([1, 5, 10, 25, 50, 75, 100]);

/** Returns the milestone number when `totalWorkouts` lands on a notable milestone, else null. */
export function workoutMilestone(totalWorkouts: number): number | null {
  if (totalWorkouts < 1 || !Number.isInteger(totalWorkouts)) return null;
  if (FIXED_MILESTONES.has(totalWorkouts)) return totalWorkouts;
  if (totalWorkouts > 100 && totalWorkouts % 50 === 0) return totalWorkouts;
  return null;
}

export interface ExerciseProgressSet extends RecordSet {
  exerciseName: string;
  primaryMuscles: readonly string[];
}

export interface ExerciseProgressPoint {
  localDate: string;
  bestE1rmKg: number | null;
  bestLoadKg: number;
  bestLoadReps: number;
  bestReps: number;
}

export interface ExerciseProgress {
  exerciseId: string;
  exerciseName: string;
  primaryMuscles: string[];
  bestLoadKg: number;
  bestLoadReps: number;
  bestLoadDate: string;
  bestE1rmKg: number | null;
  bestE1rmLoadKg: number | null;
  bestE1rmReps: number | null;
  bestE1rmDate: string | null;
  bestReps: number;
  bestRepsLoadKg: number;
  bestRepsDate: string;
  sessionCount: number;
  latestDate: string;
  /** Up to the 20 most recent sessions for this exercise, oldest first, for trend sparklines. */
  points: ExerciseProgressPoint[];
}

const MAX_TREND_POINTS = 20;

/**
 * Builds the all-time PR wall and per-exercise trend points from finished sessions (oldest first).
 * Working strength sets only (warm-ups, drop sets and timed sets are excluded, PRD §11).
 */
export function exerciseProgressSummary(
  sessions: readonly { localDate: string; sets: readonly ExerciseProgressSet[] }[],
): ExerciseProgress[] {
  const byExercise = new Map<
    string,
    {
      exerciseId: string;
      exerciseName: string;
      primaryMuscles: string[];
      bestLoadMilli: number;
      bestLoadKg: number;
      bestLoadReps: number;
      bestLoadDate: string;
      bestE1rmScaled: number;
      bestE1rmKg: number | null;
      bestE1rmLoadKg: number | null;
      bestE1rmReps: number | null;
      bestE1rmDate: string | null;
      bestReps: number;
      bestRepsLoadKg: number;
      bestRepsDate: string;
      sessionCount: number;
      latestDate: string;
      points: ExerciseProgressPoint[];
    }
  >();

  for (const session of sessions) {
    const perSession = new Map<
      string,
      {
        exerciseName: string;
        primaryMuscles: readonly string[];
        bestLoadMilli: number;
        bestLoadKg: number;
        bestLoadReps: number;
        bestE1rmScaled: number;
        bestE1rmKg: number | null;
        bestE1rmLoadKg: number | null;
        bestE1rmReps: number | null;
        bestReps: number;
        bestRepsLoadKg: number;
      }
    >();

    for (const set of session.sets) {
      if (
        set.setType !== "working" ||
        set.reps < 1 ||
        set.durationSeconds != null ||
        !countsForStrengthMetrics(set.category)
      ) {
        continue;
      }
      const loadM = milli(set.loadKg);
      const e1rmVal = estimatedOneRepMax(set.loadKg, set.reps);
      const e1rmScaled = e1rmVal !== null ? loadM * (30 + set.reps) : -1;

      let cur = perSession.get(set.exerciseId);
      if (!cur) {
        cur = {
          exerciseName: set.exerciseName,
          primaryMuscles: set.primaryMuscles,
          bestLoadMilli: -1,
          bestLoadKg: 0,
          bestLoadReps: 0,
          bestE1rmScaled: -1,
          bestE1rmKg: null,
          bestE1rmLoadKg: null,
          bestE1rmReps: null,
          bestReps: 0,
          bestRepsLoadKg: 0,
        };
        perSession.set(set.exerciseId, cur);
      }

      if (
        loadM > cur.bestLoadMilli ||
        (loadM === cur.bestLoadMilli && set.reps > cur.bestLoadReps)
      ) {
        cur.bestLoadMilli = loadM;
        cur.bestLoadKg = set.loadKg;
        cur.bestLoadReps = set.reps;
      }
      if (e1rmScaled > cur.bestE1rmScaled) {
        cur.bestE1rmScaled = e1rmScaled;
        cur.bestE1rmKg = e1rmScaled / 30 / 1000;
        cur.bestE1rmLoadKg = set.loadKg;
        cur.bestE1rmReps = set.reps;
      }
      if (
        set.reps > cur.bestReps ||
        (set.reps === cur.bestReps && loadM > milli(cur.bestRepsLoadKg))
      ) {
        cur.bestReps = set.reps;
        cur.bestRepsLoadKg = set.loadKg;
      }
    }

    for (const [exerciseId, cur] of perSession) {
      let agg = byExercise.get(exerciseId);
      if (!agg) {
        agg = {
          exerciseId,
          exerciseName: cur.exerciseName,
          primaryMuscles: [...cur.primaryMuscles],
          bestLoadMilli: cur.bestLoadMilli,
          bestLoadKg: cur.bestLoadKg,
          bestLoadReps: cur.bestLoadReps,
          bestLoadDate: session.localDate,
          bestE1rmScaled: cur.bestE1rmScaled,
          bestE1rmKg: cur.bestE1rmKg,
          bestE1rmLoadKg: cur.bestE1rmLoadKg,
          bestE1rmReps: cur.bestE1rmReps,
          bestE1rmDate: cur.bestE1rmKg !== null ? session.localDate : null,
          bestReps: cur.bestReps,
          bestRepsLoadKg: cur.bestRepsLoadKg,
          bestRepsDate: session.localDate,
          sessionCount: 1,
          latestDate: session.localDate,
          points: [],
        };
        byExercise.set(exerciseId, agg);
      } else {
        agg.exerciseName = cur.exerciseName;
        agg.primaryMuscles = [...cur.primaryMuscles];
        agg.sessionCount += 1;
        if (session.localDate > agg.latestDate) agg.latestDate = session.localDate;
        if (
          cur.bestLoadMilli > agg.bestLoadMilli ||
          (cur.bestLoadMilli === agg.bestLoadMilli && cur.bestLoadReps > agg.bestLoadReps)
        ) {
          agg.bestLoadMilli = cur.bestLoadMilli;
          agg.bestLoadKg = cur.bestLoadKg;
          agg.bestLoadReps = cur.bestLoadReps;
          agg.bestLoadDate = session.localDate;
        }
        if (cur.bestE1rmScaled > agg.bestE1rmScaled) {
          agg.bestE1rmScaled = cur.bestE1rmScaled;
          agg.bestE1rmKg = cur.bestE1rmKg;
          agg.bestE1rmLoadKg = cur.bestE1rmLoadKg;
          agg.bestE1rmReps = cur.bestE1rmReps;
          agg.bestE1rmDate = session.localDate;
        }
        if (
          cur.bestReps > agg.bestReps ||
          (cur.bestReps === agg.bestReps && milli(cur.bestRepsLoadKg) > milli(agg.bestRepsLoadKg))
        ) {
          agg.bestReps = cur.bestReps;
          agg.bestRepsLoadKg = cur.bestRepsLoadKg;
          agg.bestRepsDate = session.localDate;
        }
      }

      agg.points.push({
        localDate: session.localDate,
        bestE1rmKg: cur.bestE1rmKg,
        bestLoadKg: cur.bestLoadKg,
        bestLoadReps: cur.bestLoadReps,
        bestReps: cur.bestReps,
      });
    }
  }

  return [...byExercise.values()]
    .map((agg) => ({
      exerciseId: agg.exerciseId,
      exerciseName: agg.exerciseName,
      primaryMuscles: agg.primaryMuscles,
      bestLoadKg: agg.bestLoadKg,
      bestLoadReps: agg.bestLoadReps,
      bestLoadDate: agg.bestLoadDate,
      bestE1rmKg: agg.bestE1rmKg,
      bestE1rmLoadKg: agg.bestE1rmLoadKg,
      bestE1rmReps: agg.bestE1rmReps,
      bestE1rmDate: agg.bestE1rmDate,
      bestReps: agg.bestReps,
      bestRepsLoadKg: agg.bestRepsLoadKg,
      bestRepsDate: agg.bestRepsDate,
      sessionCount: agg.sessionCount,
      latestDate: agg.latestDate,
      points: agg.points.slice(-MAX_TREND_POINTS),
    }))
    .toSorted(
      (a, b) =>
        b.latestDate.localeCompare(a.latestDate) ||
        b.sessionCount - a.sessionCount ||
        a.exerciseName.localeCompare(b.exerciseName),
    );
}

type Strength = { bestLoadKg: number; bestE1rmKg: number | null; bestReps: number };

/** Which best stands for an exercise: reps at bodyweight, else the estimated 1RM, else the load. */
export function headlineOf(best: Strength): "reps" | "e1rm" | "load" {
  if (best.bestLoadKg === 0) return "reps";
  return best.bestE1rmKg === null ? "load" : "e1rm";
}

/** That best session by session, oldest first, for a trend line. */
export function trendOf(exercise: Strength & { points: readonly Strength[] }): number[] {
  const reps = headlineOf(exercise) === "reps";
  return exercise.points.map((point) =>
    reps ? point.bestReps : (point.bestE1rmKg ?? point.bestLoadKg),
  );
}

/**
 * A finished workout's sets by exercise, in workout order. Warm-ups have no number; the rest count
 * from 1 within the exercise.
 */
export function setsByExercise<
  T extends { exerciseId: string; exercisePosition: number; setType: SetType },
>(sets: readonly T[]): { set: T; number: number | null }[][] {
  const groups: { set: T; number: number | null }[][] = [];
  let counted = 0;
  for (const set of sets) {
    let group = groups.at(-1);
    const head = group?.[0]?.set;
    if (
      !group ||
      head?.exerciseId !== set.exerciseId ||
      head.exercisePosition !== set.exercisePosition
    ) {
      group = [];
      groups.push(group);
      counted = 0;
    }
    if (set.setType !== "warmup") counted += 1;
    group.push({ set, number: set.setType === "warmup" ? null : counted });
  }
  return groups;
}
