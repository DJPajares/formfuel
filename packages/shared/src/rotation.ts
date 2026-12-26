/**
 * Rotation scheduling, weekly progress and estimated duration (PRD §8). Pure rules shared by the
 * API and web app. Dates are the client's own calendar dates ("YYYY-MM-DD"); FormFuel stores no
 * time zone, so nothing here converts between zones.
 */

import type { SetType } from "./plans";

/** A completed workout session, as rotation needs it. */
export interface CompletedSessionRef {
  /** The plan day the session followed, or null (ad-hoc, or the day was deleted). */
  planDayId: string | null;
  /** UTC timestamp of completion (ISO string or Date). */
  completedAt: string | Date;
}

const toTime = (value: string | Date) =>
  typeof value === "string" ? Date.parse(value) : value.getTime();

/**
 * Next up (PRD §8.1): the day after the most recently completed day in plan order, wrapping to
 * the first. Sessions whose day is no longer in the plan are skipped, so the most recent one that
 * still matches a day decides. With no completed day yet, Next up is the first day. Returns the
 * index into `days`, or null when the plan has no days.
 */
export function nextUpIndex(
  days: readonly { id: string }[],
  completed: readonly CompletedSessionRef[],
): number | null {
  if (days.length === 0) return null;
  const positionOf = new Map(days.map((day, index) => [day.id, index]));
  let latest: { index: number; time: number } | null = null;
  for (const session of completed) {
    if (session.planDayId === null) continue;
    const index = positionOf.get(session.planDayId);
    if (index === undefined) continue;
    const time = toTime(session.completedAt);
    if (latest === null || time > latest.time) latest = { index, time };
  }
  return latest === null ? 0 : (latest.index + 1) % days.length;
}

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses a "YYYY-MM-DD" calendar date as a UTC midnight, only for day arithmetic. */
function parseLocalDate(localDate: string): Date {
  const match = LOCAL_DATE.exec(localDate);
  if (!match) throw new RangeError(`Not a calendar date: ${localDate}`);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.toISOString().slice(0, 10) !== localDate) {
    throw new RangeError(`Not a calendar date: ${localDate}`);
  }
  return date;
}

/** Adds whole days to a calendar date. */
export function addDays(localDate: string, days: number): string {
  const date = parseLocalDate(localDate);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Whole days from one calendar date to another; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return (parseLocalDate(to).getTime() - parseLocalDate(from).getTime()) / 86_400_000;
}

/** The Monday-to-Sunday week that contains `localDate` (PRD §8.1). */
export function weekOf(localDate: string): { start: string; end: string } {
  // getUTCDay: Sunday 0 ... Saturday 6. Days since Monday: Monday 0 ... Sunday 6.
  const sinceMonday = (parseLocalDate(localDate).getUTCDay() + 6) % 7;
  const start = addDays(localDate, -sinceMonday);
  return { start, end: addDays(start, 6) };
}

export interface WeeklyProgress {
  /** Monday of the week, "YYYY-MM-DD". */
  weekStart: string;
  /** Sunday of the week, "YYYY-MM-DD". */
  weekEnd: string;
  /** Completed sessions whose start date falls in the week. */
  completed: number;
  /** The plan's weekly target, or null when it has none. */
  target: number | null;
}

/**
 * This week's progress ("2 of 4 sessions"). A session counts once it is completed, on the
 * calendar date it started (`localDate`), even when it ran past midnight. Missed days change
 * nothing but this count.
 */
export function weeklyProgress(input: {
  today: string;
  weeklyTarget: number | null;
  sessions: readonly { localDate: string; completed: boolean }[];
}): WeeklyProgress {
  const { start, end } = weekOf(input.today);
  // Calendar dates in "YYYY-MM-DD" compare correctly as strings.
  const completed = input.sessions.filter(
    (s) => s.completed && s.localDate >= start && s.localDate <= end,
  ).length;
  return { weekStart: start, weekEnd: end, completed, target: input.weeklyTarget };
}

/** Seconds per set before rest (PRD §8.1). */
export const SET_SECONDS: Record<SetType, number> = { warmup: 30, working: 40, drop: 40 };
/** Setup time per exercise (PRD §8.1). */
export const EXERCISE_SETUP_SECONDS = 60;

export interface DurationExercise {
  restSeconds: number;
  /** Exercises in a day that share a group form a superset. */
  supersetGroup: number | null;
  sets: readonly { setType: SetType; targetDurationSeconds?: number | null }[];
}

/**
 * Estimated duration of a day in seconds, before rounding (PRD §8.1): every set takes its
 * `targetDurationSeconds` when timed, otherwise 40 s (working or drop) or 30 s (warm-up) plus its
 * rest, and every exercise adds 60 s of setup. In a superset the rest applies once per round, not
 * after each exercise: a group runs as many rounds as its longest member has sets, and rests the
 * last member's rest after each round (the rest the coach sets on the final exercise of the
 * round).
 */
export function estimateDaySeconds(exercises: readonly DurationExercise[]): number {
  let total = 0;
  const groups = new Map<number, DurationExercise[]>();
  for (const exercise of exercises) {
    total += EXERCISE_SETUP_SECONDS;
    for (const set of exercise.sets) {
      total +=
        set.targetDurationSeconds && set.targetDurationSeconds > 0
          ? set.targetDurationSeconds
          : SET_SECONDS[set.setType];
    }
    if (exercise.supersetGroup === null) {
      total += exercise.restSeconds * exercise.sets.length;
    } else {
      const members = groups.get(exercise.supersetGroup) ?? [];
      members.push(exercise);
      groups.set(exercise.supersetGroup, members);
    }
  }
  for (const members of groups.values()) {
    const rounds = Math.max(...members.map((m) => m.sets.length));
    const roundRest = members.at(-1)?.restSeconds ?? 0;
    total += rounds * roundRest;
  }
  return total;
}

/** Estimated duration of a day in minutes, rounded to the nearest 5 (PRD §8.1). */
export function estimateDayMinutes(exercises: readonly DurationExercise[]): number {
  return Math.round(estimateDaySeconds(exercises) / 300) * 5;
}

/**
 * A plan's typical session in minutes, for the plans list: the average estimate of its days
 * that have exercises, rounded to the nearest 5 and at least 5 (PRD §8.1). Null when no day has
 * an exercise yet.
 */
export function typicalSessionMinutes(
  days: readonly { exerciseCount: number; estimatedMinutes: number }[],
): number | null {
  const filled = days.filter((d) => d.exerciseCount > 0);
  if (filled.length === 0) return null;
  const average = filled.reduce((sum, d) => sum + d.estimatedMinutes, 0) / filled.length;
  return Math.max(5, Math.round(average / 5) * 5);
}

/**
 * A day's muscle tags (PRD §5, §8): the coach's override when set, otherwise the primary muscles
 * of its exercises in order, without repeats.
 */
export function dayMuscleTags(
  override: readonly string[],
  exercises: readonly { primaryMuscles: readonly string[] }[],
): string[] {
  if (override.length > 0) return [...override];
  return [...new Set(exercises.flatMap((e) => e.primaryMuscles))];
}
