/**
 * Programs of blocks (PRD §8.5): a client's program is a timeline of blocks, each the client's own
 * copy of a plan with a start, a length and a schedule mode. Pure rules shared by the API and the
 * web app. Dates are "YYYY-MM-DD" calendar dates on the client's device; nothing here converts
 * time zones.
 */

import { MAX_WEEKLY_TARGET, MIN_WEEKLY_TARGET } from "./plans";
import { addDays, weekOf } from "./rotation";
import { type IsoWeekday, isoWeekday, QUICK_FILL_DEFAULT_WEEKS, quickFill } from "./schedule";

export const PLAN_FREQUENCIES = ["strict", "flexible"] as const;
/** Strict: exactly `weeklyTarget` sessions a week. Flexible: `weeklyTarget` to `weeklyTargetMax`. */
export type PlanFrequency = (typeof PLAN_FREQUENCIES)[number];

/** Block length bounds. */
export const MAX_BLOCK_WEEKS = 26;
export const MAX_BLOCK_SESSIONS = 120;
export const DEFAULT_BLOCK_WEEKS = 6;
/** The most blocks a program may have queued at once. */
export const MAX_QUEUED_BLOCKS = 12;

/** A plan's block settings (PRD §6.1). */
export interface BlockFrequency {
  frequency: PlanFrequency;
  /** Strict: days per week. Flexible: the lowest day count. Null: not set. */
  weeklyTarget: number | null;
  /** Flexible only: the highest day count. */
  weeklyTargetMax: number | null;
}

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

/** The day counts a block allows: one for strict, the range for flexible. Empty when unset. */
export function blockDayCounts(block: BlockFrequency): number[] {
  const min = block.weeklyTarget;
  if (min === null) return [];
  if (block.frequency === "strict") return [min];
  const max = Math.max(min, block.weeklyTargetMax ?? min);
  return Array.from({ length: max - min + 1 }, (_, i) => min + i);
}

/** The weekly target a block's week is counted against: its days, or its lowest day count. */
export function blockWeeklyTarget(block: BlockFrequency): number | null {
  return block.weeklyTarget;
}

/**
 * The fit check (PRD §8.5): a block fits when its days per week (strict) or its lowest day count
 * (flexible) is no more than the days the client can train. No number set, or a block with no
 * days per week: no check.
 */
export function blockFits(block: BlockFrequency, trainingDaysPerWeek: number | null): boolean {
  if (trainingDaysPerWeek === null || block.weeklyTarget === null) return true;
  return block.weeklyTarget <= trainingDaysPerWeek;
}

/** The last day of a block measured in weeks: the Sunday of its last week. */
export function blockEndDate(startsOn: string, lengthWeeks: number): string {
  return addDays(weekOf(startsOn).start, lengthWeeks * 7 - 1);
}

/** A block's length and start, as the rules need them. */
export interface BlockLength {
  startsOn: string | null;
  lengthWeeks: number | null;
  lengthSessions: number | null;
}

/**
 * Whether the current block is over on `today` (PRD §8.5): a weeks block after its last Sunday,
 * a sessions block once that many sessions are completed. A block with no length runs on.
 */
export function isBlockOver(block: BlockLength, today: string, completedSessions: number): boolean {
  if (block.lengthSessions !== null) return completedSessions >= block.lengthSessions;
  if (block.lengthWeeks !== null && block.startsOn !== null) {
    return today > blockEndDate(block.startsOn, block.lengthWeeks);
  }
  return false;
}

/**
 * The start date of the block after one that is over: the day after a weeks block's last day, so
 * the program keeps its dates even when nobody opened the app that day; otherwise `today`.
 */
export function nextBlockStart(block: BlockLength, today: string): string {
  if (block.lengthSessions === null && block.lengthWeeks !== null && block.startsOn !== null) {
    const next = addDays(blockEndDate(block.startsOn, block.lengthWeeks), 1);
    return next < today ? next : today;
  }
  return today;
}

/**
 * The weeks a current block needs so it ends on the Sunday of `today`'s week ("start the next
 * block next Monday", PRD §8.5). At least 1.
 */
export function weeksToEndThisWeek(startsOn: string, today: string): number {
  const from = new Date(`${weekOf(startsOn).start}T00:00:00Z`).getTime();
  const to = new Date(`${weekOf(today).start}T00:00:00Z`).getTime();
  return Math.max(1, Math.round((to - from) / (7 * 86_400_000)) + 1);
}

/**
 * The week of a block that `today` falls in, from 1: weeks run Monday to Sunday, and a mid-week
 * start is the first week. Past the block's planned end it keeps counting.
 */
export function blockWeekNumber(startsOn: string, today: string): number {
  return weeksToEndThisWeek(startsOn, today);
}

/**
 * What is left of a block from `today` (PRD §8.5): switching plans mid-block keeps the block's
 * end, so the blocks queued after it still start on time. At least a week, or one session.
 */
export function remainingLength(
  block: BlockLength,
  today: string,
  completedSessions: number,
): { lengthWeeks: number | null; lengthSessions: number | null } {
  if (block.lengthSessions !== null) {
    return {
      lengthWeeks: null,
      lengthSessions: Math.max(1, block.lengthSessions - completedSessions),
    };
  }
  if (block.lengthWeeks !== null && block.startsOn !== null) {
    const end = blockEndDate(block.startsOn, block.lengthWeeks);
    return { lengthWeeks: weeksToEndThisWeek(today, end), lengthSessions: null };
  }
  return { lengthWeeks: null, lengthSessions: null };
}

/**
 * Whether a current block's new length still ends yesterday or later, so shortening it never
 * moves its end, and the next block's start, into the past.
 */
export function lengthKeepsEnd(
  block: BlockLength,
  today: string,
  completedSessions: number,
): boolean {
  if (block.lengthSessions !== null) return block.lengthSessions >= completedSessions;
  if (block.lengthWeeks !== null && block.startsOn !== null) {
    return blockEndDate(block.startsOn, block.lengthWeeks) >= addDays(today, -1);
  }
  return true;
}

/** Weekly pace in rotation (PRD §8.5). */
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

/** A block as the timeline needs it. */
export interface TimelineBlock extends BlockLength {
  id: string;
  status: "ended" | "current" | "queued";
  /** The last date of an ended block. */
  endedOn: string | null;
  /** Days per week, to estimate how long a sessions block takes. */
  weeklyTarget: number | null;
}

export interface TimelineEntry {
  id: string;
  /** The first date: actual for ended and current blocks, planned for queued ones. */
  start: string | null;
  /** The last date: actual for ended blocks, planned or estimated otherwise. Null: runs on. */
  end: string | null;
  /** The dates come from a sessions length at the block's days per week. */
  estimated: boolean;
}

/**
 * Planned dates for each block in program order (PRD §8.5). Queued blocks start the day after the
 * block before them ends; a sessions block is estimated at its days per week (3 when unset).
 * After a block with no length, later dates are unknown.
 */
export function programTimeline(blocks: readonly TimelineBlock[], today: string): TimelineEntry[] {
  let cursor: string | null = today;
  let estimated = false;
  return blocks.map((block) => {
    if (block.status === "ended") {
      cursor = block.endedOn ? addDays(block.endedOn, 1) : cursor;
      return { id: block.id, start: block.startsOn, end: block.endedOn, estimated: false };
    }
    const start: string | null = block.status === "current" ? (block.startsOn ?? null) : cursor;
    let end: string | null = null;
    if (start !== null) {
      if (block.lengthSessions !== null) {
        const perWeek = Math.max(1, block.weeklyTarget ?? 3);
        end = blockEndDate(start, Math.ceil(block.lengthSessions / perWeek));
        estimated = true;
      } else if (block.lengthWeeks !== null) {
        end = blockEndDate(start, block.lengthWeeks);
      }
    }
    const entry: TimelineEntry = { id: block.id, start, end, estimated };
    cursor = end === null ? null : addDays(end, 1);
    return entry;
  });
}

const isIsoWeekday = (n: number): n is IsoWeekday => Number.isInteger(n) && n >= 1 && n <= 7;

/**
 * A calendar block's dates (PRD §8.5): quick fill from `startsOn` on its weekdays, with the plan's
 * days in order, up to its last Sunday (weeks) or its number of sessions. A block with no length
 * fills the quick-fill default of weeks.
 */
export function blockCalendar<T>(input: {
  startsOn: string;
  weekdays: readonly number[] | null;
  lengthWeeks: number | null;
  lengthSessions: number | null;
  days: readonly T[];
}): { localDate: string; day: T }[] {
  const weekdays = (input.weekdays ?? []).filter(isIsoWeekday);
  if (weekdays.length === 0 || input.days.length === 0) return [];
  let weeks = QUICK_FILL_DEFAULT_WEEKS;
  let end: string | null = null;
  if (input.lengthWeeks !== null) {
    end = blockEndDate(input.startsOn, input.lengthWeeks);
    weeks = input.lengthWeeks + 1;
  } else if (input.lengthSessions !== null) {
    weeks = Math.ceil(input.lengthSessions / weekdays.length) + 1;
  }
  let entries = quickFill({
    start: input.startsOn,
    weekdays,
    // A sessions block on one weekday a week can run up to MAX_BLOCK_SESSIONS weeks.
    weeks: Math.min(weeks, Math.max(MAX_BLOCK_WEEKS, MAX_BLOCK_SESSIONS) + 1),
    days: input.days,
  });
  if (end !== null) entries = entries.filter((e) => e.localDate <= end);
  if (input.lengthSessions !== null) entries = entries.slice(0, input.lengthSessions);
  return entries;
}
