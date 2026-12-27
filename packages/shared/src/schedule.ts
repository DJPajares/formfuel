/**
 * Calendar scheduling (PRD §8.3): an assignment in calendar mode places its plan days on the
 * client's own calendar dates. Pure rules shared by the API and the web app. Dates are
 * "YYYY-MM-DD" calendar dates; FormFuel stores no time zone, so nothing here converts zones.
 */

import { addDays, daysBetween, weekOf } from "./rotation";

export const SCHEDULE_MODES = ["rotation", "calendar"] as const;
export type ScheduleMode = (typeof SCHEDULE_MODES)[number];

/** Quick fill bounds (PRD §8.3): the default and the most weeks one fill lays out. */
export const QUICK_FILL_DEFAULT_WEEKS = 4;
export const QUICK_FILL_MAX_WEEKS = 12;
/** The most scheduled workouts one write may add (12 weeks of 7 days, with room to spare). */
export const SCHEDULE_WRITE_MAX = 100;
/** The longest range one schedule read covers, in days (six weeks of a month grid, and more). */
export const SCHEDULE_RANGE_MAX_DAYS = 62;

/** ISO weekdays: 1 is Monday ... 7 is Sunday. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** The ISO weekday of a calendar date (Monday 1 ... Sunday 7). */
export function isoWeekday(localDate: string): IsoWeekday {
  // weekOf validates the date; getUTCDay is Sunday 0 ... Saturday 6.
  weekOf(localDate);
  return (((new Date(`${localDate}T00:00:00Z`).getUTCDay() + 6) % 7) + 1) as IsoWeekday;
}

/**
 * Quick fill (PRD §8.3): the dates from `start` over `weeks` weeks (7 days each, counted from
 * `start`) that fall on the picked weekdays, with the plan's days laid on them in plan order,
 * wrapping back to the first. Empty when there are no days, weekdays or weeks.
 */
export function quickFill<T>(input: {
  start: string;
  weekdays: readonly IsoWeekday[];
  weeks: number;
  days: readonly T[];
}): { localDate: string; day: T }[] {
  const picked = new Set(input.weekdays);
  if (input.days.length === 0 || picked.size === 0 || input.weeks <= 0) return [];
  const result: { localDate: string; day: T }[] = [];
  for (let offset = 0; offset < input.weeks * 7; offset++) {
    const localDate = addDays(input.start, offset);
    if (!picked.has(isoWeekday(localDate))) continue;
    result.push({ localDate, day: input.days[result.length % input.days.length]! });
  }
  return result;
}

/** How many times adding a plan repeats it by default (PRD §8.3). */
export const REPEAT_FILL_DEFAULT = 1;

/** The most times one fill repeats a plan of `dayCount` workouts: one write's worth of sessions. */
export function repeatFillMax(dayCount: number): number {
  return dayCount > 0 ? Math.max(1, Math.floor(SCHEDULE_WRITE_MAX / dayCount)) : 1;
}

/**
 * Adding a plan (PRD §8.3): the plan's workouts in order, `repeats` times over, laid on the picked
 * weekdays from `start`, skipping any dates in `skipDates` (e.g. days that already have a started
 * or completed workout). A plan lasts as long as its sessions take, not a set number of weeks.
 * Empty when there are no days, weekdays or repeats.
 */
export function repeatFill<T>(input: {
  start: string;
  weekdays: readonly IsoWeekday[];
  repeats: number;
  days: readonly T[];
  skipDates?: ReadonlySet<string>;
}): { localDate: string; day: T }[] {
  const picked = new Set(input.weekdays);
  const total = input.days.length * Math.max(0, Math.floor(input.repeats));
  if (total === 0 || picked.size === 0) return [];
  const result: { localDate: string; day: T }[] = [];
  for (let offset = 0; result.length < total; offset++) {
    const localDate = addDays(input.start, offset);
    if (!picked.has(isoWeekday(localDate))) continue;
    if (input.skipDates?.has(localDate)) continue;
    result.push({ localDate, day: input.days[result.length % input.days.length]! });
  }
  return result;
}

/** A calendar workout's dates, as the API sends them. */
interface ScheduledDates {
  localDate: string;
  startedDate?: string | null;
  doneDate: string | null;
}

/** True once the client has started or finished a scheduled workout: it stays on its date. */
export const isScheduledLocked = (entry: ScheduledDates): boolean =>
  (entry.startedDate ?? null) !== null || entry.doneDate !== null;

/**
 * Adding a plan to a calendar that already holds `entries` (PRD §8.3): the new workouts, which
 * skip the dates of started and done ones, and how many of each kind are already in their range.
 */
export function planFill<T>({
  entries,
  ...input
}: {
  start: string;
  weekdays: readonly IsoWeekday[];
  repeats: number;
  days: readonly T[];
  entries: readonly ScheduledDates[];
}): {
  fill: { localDate: string; day: T }[];
  end: string | null;
  upcoming: number;
  locked: number;
} {
  const locked = entries.filter(isScheduledLocked);
  const fill = repeatFill({ ...input, skipDates: new Set(locked.map((e) => e.localDate)) });
  const end = fill.at(-1)?.localDate ?? null;
  const inRange = ({ localDate }: ScheduledDates) =>
    end !== null && localDate >= input.start && localDate <= end;
  const lockedCount = locked.filter(inRange).length;
  return {
    fill,
    end,
    upcoming: entries.filter(inRange).length - lockedCount,
    locked: lockedCount,
  };
}

/** How many of its last weeks a coach can repeat on a calendar at once (PRD §8.3). */
export const REPEAT_WEEKS = [1, 2, 4] as const;
export type RepeatWeeks = (typeof REPEAT_WEEKS)[number];

/** The dates of a calendar's last weeks, ending with the week of its last planned workout. */
export function repeatRange(lastPlanned: string, weeks: RepeatWeeks = 4) {
  const { start, end } = weekOf(lastPlanned);
  return { from: addDays(start, -7 * (weeks - 1)), to: end };
}

/** A workout of a calendar's last weeks, on the date its planner chose. */
interface PlannedWorkout {
  id: string;
  localDate: string;
  dayId: string | null;
  title: string;
}

const lastOf = (days: readonly { localDate: string }[]) =>
  days.reduce((last, { localDate }) => (localDate > last ? localDate : last), "");

/**
 * Repeating a calendar's last weeks (PRD §8.3): the same workouts on the weekdays they were planned
 * on, in the weeks after its last workout, or from next week on when that is already over. A
 * workout whose own copy is gone takes the calendar's workout with the same title; `missing` names
 * those with none.
 */
export function repeatLastWeeks(input: {
  /** The last date a workout is on, which can be later than planned: moved, or done late. */
  lastDate: string;
  today: string;
  weeks: RepeatWeeks;
  lastWeeks: readonly PlannedWorkout[];
  /** The workouts still on the calendar, each title once. */
  workouts: readonly { dayId: string; title: string }[];
}): { fill: { localDate: string; dayId: string; title: string }[]; missing: string[] } {
  if (input.lastWeeks.length === 0) return { fill: [], missing: [] };
  const lastPlanned = lastOf(input.lastWeeks);
  const { from, to } = repeatRange(lastPlanned, input.weeks);
  const last = input.lastDate > lastPlanned ? input.lastDate : lastPlanned;
  const after = addDays(weekOf(last).end, 1);
  const thisWeek = weekOf(input.today).start;
  const soonest = thisWeek === input.today ? thisWeek : addDays(thisWeek, 7);
  const shift = daysBetween(from, after > soonest ? after : soonest);
  const byTitle = new Map(input.workouts.map(({ title, dayId }) => [title, dayId]));
  const fill: { localDate: string; dayId: string; title: string }[] = [];
  const missing = new Set<string>();
  for (const { localDate, dayId, title } of sortScheduled(input.lastWeeks)) {
    if (localDate < from || localDate > to) continue;
    const source = dayId ?? byTitle.get(title);
    if (source) fill.push({ localDate: addDays(localDate, shift), dayId: source, title });
    else missing.add(title);
  }
  return { fill, missing: [...missing] };
}

/** Dated workouts, already in order, by the Monday of their week. */
export function groupByWeek<T extends { localDate: string }>(
  days: readonly T[],
): { start: string; days: T[] }[] {
  const weeks: { start: string; days: T[] }[] = [];
  for (const day of days) {
    const { start } = weekOf(day.localDate);
    const last = weeks.at(-1);
    if (last?.start === start) last.days.push(day);
    else weeks.push({ start, days: [day] });
  }
  return weeks;
}

/** The choices of `REPEAT_WEEKS` that reach back to a week with workouts, and fit in one write. */
export function repeatChoices(lastWeeks: readonly { localDate: string }[]): RepeatWeeks[] {
  if (lastWeeks.length === 0) return [];
  const lastPlanned = lastOf(lastWeeks);
  return REPEAT_WEEKS.filter((weeks) => {
    const { from, to } = repeatRange(lastPlanned, weeks);
    const inRange = lastWeeks.filter(({ localDate }) => localDate >= from && localDate <= to);
    return (
      inRange.length <= SCHEDULE_WRITE_MAX &&
      inRange.some(({ localDate }) => localDate < addDays(from, 7))
    );
  });
}

/** The month of a calendar date: its first day, and the whole weeks a month view shows. */
export function monthOf(localDate: string): { first: string; from: string; to: string } {
  const first = `${localDate.slice(0, 7)}-01`;
  const [year, month] = first.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { first, from: weekOf(first).start, to: weekOf(last).end };
}

/** The first day of the month `months` after (or before) the month of a calendar date. */
export function addMonths(localDate: string, months: number): string {
  const [year, month] = localDate.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
}

/** How far back a client may still move a workout they missed, in days (PRD §8.3). */
export const CLIENT_MOVE_BACK_DAYS = 7;

/** Up to the end of next week: the latest date a client moves a workout from or to. */
const clientMoveEnd = (today: string) => addDays(weekOf(today).end, 7);

/** Whether the client may move one of their own workouts (PRD §8.3): not started, and near today. */
export function canClientMove(entry: ScheduledDates & { dayId: string | null }, today: string) {
  return (
    entry.dayId !== null &&
    !isScheduledLocked(entry) &&
    entry.localDate >= addDays(today, -CLIENT_MOVE_BACK_DAYS) &&
    entry.localDate <= clientMoveEnd(today)
  );
}

/** The two weeks a client picks a new date in, Monday to Sunday; days before today can't be picked. */
export function clientMoveWeeks(today: string): string[][] {
  const { start } = weekOf(today);
  return [0, 7].map((week) => Array.from({ length: 7 }, (_, day) => addDays(start, week + day)));
}

/**
 * The same rule on the server, which knows its own date but not the client's: theirs may be a day
 * ahead or behind. Going back to the date it was planned on is always fine, to undo a move.
 */
export function isClientMoveAllowed(
  move: { from: string; to: string; plannedOn: string | null },
  serverToday: string,
): boolean {
  const end = clientMoveEnd(addDays(serverToday, 1));
  const yesterday = addDays(serverToday, -1);
  return (
    move.from >= addDays(yesterday, -CLIENT_MOVE_BACK_DAYS) &&
    move.from <= end &&
    (move.to === move.plannedOn || (move.to >= yesterday && move.to <= end))
  );
}

/** What a scheduled workout looks like on a given day (PRD §8.3). */
export type ScheduledStatus = "done" | "inProgress" | "today" | "upcoming" | "missed";

/** A scheduled workout as the rules need it. */
export interface ScheduledRef {
  localDate: string;
  /** A completed, non-deleted session was started from it, on any date. */
  done: boolean;
  /** A non-deleted, unfinished session was started from it. */
  inProgress?: boolean;
  /** Its plan day still exists. */
  hasDay: boolean;
}

/**
 * Whether a scheduled workout still counts. Deleting a plan day removes its future scheduled
 * workouts but keeps past ones as history (PRD §8.3): one whose day is gone counts only when it
 * was started, done, or its date has passed.
 */
export function isScheduledLive(entry: ScheduledRef, today: string): boolean {
  return entry.hasDay || entry.done || Boolean(entry.inProgress) || entry.localDate < today;
}

/**
 * The status of a scheduled workout on `today` (PRD §8.3). Done on any date; in progress once
 * started and not yet finished; otherwise missed once its date has passed, never moved.
 */
export function scheduledStatus(entry: ScheduledRef, today: string): ScheduledStatus {
  if (entry.done) return "done";
  if (entry.inProgress) return "inProgress";
  if (entry.localDate < today) return "missed";
  return entry.localDate === today ? "today" : "upcoming";
}

/**
 * This week's progress in calendar mode (PRD §8.3): completed out of scheduled for the Monday to
 * Sunday week containing `today`, by each scheduled workout's own date.
 */
export function scheduledWeek(input: { today: string; entries: readonly ScheduledRef[] }): {
  weekStart: string;
  weekEnd: string;
  completed: number;
  target: number;
} {
  const { start, end } = weekOf(input.today);
  const week = input.entries.filter(
    (e) => e.localDate >= start && e.localDate <= end && isScheduledLive(e, input.today),
  );
  return {
    weekStart: start,
    weekEnd: end,
    completed: week.filter((e) => e.done).length,
    target: week.length,
  };
}

/** Sorts scheduled workouts by date, then by the order they were added (their UUIDv7 ids). */
export function sortScheduled<T extends { localDate: string; id: string }>(
  entries: readonly T[],
): T[] {
  return entries.toSorted(
    (a, b) => a.localDate.localeCompare(b.localDate) || a.id.localeCompare(b.id),
  );
}
