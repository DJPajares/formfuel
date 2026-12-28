/**
 * A plan's sessions a week: the training days suggested for them and the week's pace. Pure rules
 * shared by the API, the web app and the phone app.
 */

import { MAX_WEEKLY_TARGET, MIN_WEEKLY_TARGET } from "./plans";
import { type IsoWeekday, isoWeekday } from "./schedule";

export const PLAN_FREQUENCIES = ["strict", "flexible"] as const;
/** Strict: exactly `weeklyTarget` sessions a week. Flexible: `weeklyTarget` to `weeklyTargetMax`. */
export type PlanFrequency = (typeof PLAN_FREQUENCIES)[number];

const SUGGESTED: Record<number, IsoWeekday[]> = {
  1: [3],
  2: [2, 5],
  3: [2, 4, 6],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 5, 6],
  6: [1, 2, 3, 4, 5, 6],
  7: [1, 2, 3, 4, 5, 6, 7],
};

/** The suggested training weekdays for a number of days a week (PRD §6.1). */
export function suggestedWeekdays(daysPerWeek: number): IsoWeekday[] {
  const n = Math.min(MAX_WEEKLY_TARGET, Math.max(MIN_WEEKLY_TARGET, Math.trunc(daysPerWeek)));
  return [...SUGGESTED[n]!];
}

/**
 * The training days to preselect when a plan goes onto a calendar: the plan's own suggestion, else
 * the well-spaced default for its sessions a week, else one day per workout.
 */
export function planTrainingWeekdays(plan: {
  suggestedWeekdays: readonly number[];
  weeklyTarget: number | null;
  dayCount: number;
}): IsoWeekday[] {
  const own = plan.suggestedWeekdays.filter(
    (d): d is IsoWeekday => Number.isInteger(d) && d >= 1 && d <= 7,
  );
  if (own.length > 0) return [...new Set(own)].toSorted((a, b) => a - b);
  return suggestedWeekdays(plan.weeklyTarget ?? Math.max(1, plan.dayCount));
}

/** The week's pace against a weekly target. */
export interface WeeklyPace {
  /** Sessions still needed this week to reach the target. */
  left: number;
  /** Days left in the week (Monday to Sunday), today included. */
  daysLeft: number;
  /** More sessions left than days to do them in. */
  behind: boolean;
}

export function weeklyPace(input: {
  today: string;
  target: number | null;
  completed: number;
}): WeeklyPace | null {
  if (input.target === null) return null;
  const left = Math.max(0, input.target - input.completed);
  const daysLeft = 8 - isoWeekday(input.today);
  return { left, daysLeft, behind: left > daysLeft };
}
