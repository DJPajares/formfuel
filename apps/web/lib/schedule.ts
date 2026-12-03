import { type IsoWeekday, type ScheduledStatus, scheduledStatus } from "@formfuel/shared";

/** A scheduled workout as the API sends it (PRD §8.3). */
export interface ScheduledEntry {
  id: string;
  /** Null once the plan day was deleted. */
  dayId: string | null;
  title: string;
  localDate: string;
  /** The date of the earliest non-deleted session started from it, or null while unstarted. */
  startedDate?: string | null;
  /** The date of the completed session started from it, or null while it isn't done. */
  doneDate: string | null;
}

/** A scheduled workout as the shared rules read it. */
export const entryRef = (entry: ScheduledEntry) => ({
  localDate: entry.localDate,
  done: entry.doneDate !== null,
  inProgress: entry.doneDate === null && (entry.startedDate ?? null) !== null,
  hasDay: entry.dayId !== null,
});

/** A scheduled workout's status on `today`, on this device's calendar. */
export function entryStatus(entry: ScheduledEntry, today: string): ScheduledStatus {
  return scheduledStatus(entryRef(entry), today);
}

export const WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];
