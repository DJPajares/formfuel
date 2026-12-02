import { type IsoWeekday, type ScheduledStatus, scheduledStatus } from "@formfuel/shared";

/** A scheduled workout as the API sends it (PRD §8.3). */
export interface ScheduledEntry {
  id: string;
  /** Null once the plan day was deleted. */
  dayId: string | null;
  title: string;
  localDate: string;
  /** The date of the completed session started from it, or null while it isn't done. */
  doneDate: string | null;
}

/** A scheduled workout as the shared rules read it. */
export const entryRef = (entry: ScheduledEntry) => ({
  localDate: entry.localDate,
  done: entry.doneDate !== null,
  hasDay: entry.dayId !== null,
});

/** A scheduled workout's status on `today`, on this device's calendar. */
export function entryStatus(entry: ScheduledEntry, today: string): ScheduledStatus {
  return scheduledStatus(entryRef(entry), today);
}

/** Quick fill's starting weekdays for a plan of `dayCount` days, spread over the week. */
export function defaultWeekdays(dayCount: number): IsoWeekday[] {
  const spreads: Record<number, IsoWeekday[]> = {
    1: [1],
    2: [1, 4],
    3: [1, 3, 5],
    4: [1, 2, 4, 5],
    5: [1, 2, 3, 4, 5],
    6: [1, 2, 3, 4, 5, 6],
  };
  return spreads[dayCount] ?? [1, 2, 3, 4, 5, 6, 7];
}

export const WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];
