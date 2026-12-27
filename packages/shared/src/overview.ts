import {
  isScheduledLive,
  type ScheduledStatus,
  type ScheduleMode,
  scheduledStatus,
  scheduledWeek,
} from "./schedule";
import { weekOf } from "./rotation";

// A client's plan overview as Today and Plan show it (PRD §8), worked out again on the device, so
// it stays right offline and on a later day than the copy was saved.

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
  /** The date it was planned on, when the client moved it to another day themselves. */
  movedFrom?: string | null;
}

/** A scheduled workout as the schedule rules read it. */
export const entryRef = (entry: ScheduledEntry) => ({
  localDate: entry.localDate,
  done: entry.doneDate !== null,
  inProgress: entry.doneDate === null && (entry.startedDate ?? null) !== null,
  hasDay: entry.dayId !== null,
});

/** Whether the calendar has a workout on `localDate`. One whose plan day was deleted doesn't count. */
export function scheduledOn(
  calendar:
    | { entries: readonly Pick<ScheduledEntry, "localDate" | "dayId" | "doneDate">[] }
    | null
    | undefined,
  localDate: string,
): boolean {
  return (calendar?.entries ?? []).some(
    (entry) => entry.localDate === localDate && (entry.dayId !== null || entry.doneDate !== null),
  );
}

/** A scheduled workout's status on `today`, on this device's calendar. */
export function entryStatus(entry: ScheduledEntry, today: string): ScheduledStatus {
  return scheduledStatus(entryRef(entry), today);
}

/** A plan day with the header Next up and the Plan screen show. */
export interface DaySummary {
  dayId: string;
  position: number;
  title: string;
  description: string | null;
  muscleTags: string[];
  estimatedMinutes: number;
}

/** The overview as the API sends it. */
export interface PlanOverview {
  planTitle: string;
  scheduleMode: ScheduleMode;
  dayCount: number;
  /** In calendar mode, today's first scheduled workout that isn't done; none on a rest day. */
  nextUp: DaySummary | null;
  days: DaySummary[];
  /** Rotation: sessions vs the weekly target. Calendar: done vs scheduled (null: none). */
  week: { weekStart: string; weekEnd: string; completed: number; target: number | null };
  /** Calendar mode (PRD §8.3): this week's and next week's workouts, and the first one after. */
  calendar: { entries: ScheduledEntry[]; next: ScheduledEntry | null } | null;
}

/** The overview as the client sees it, with the calendar workout Next up starts from. */
export type DeviceOverview<T extends PlanOverview = PlanOverview> = T & {
  nextUpScheduledId: string | null;
};

/** A workout finished on this device that the server hasn't counted yet. */
export interface FinishedHere {
  localDate: string;
  scheduledWorkoutId: string | null;
}

/**
 * The overview on this device's `today`: workouts finished here count before they sync, and a copy
 * saved on an earlier day moves on to today's workout and this week.
 */
export function overviewOnDevice<T extends PlanOverview>(
  overview: T,
  finishedHere: readonly FinishedHere[],
  today: string,
): DeviceOverview<T> {
  if (!overview.calendar) {
    const { start, end } = weekOf(today);
    const extra = finishedHere.filter((f) => f.localDate >= start && f.localDate <= end).length;
    // A copy from an earlier week says nothing about this one.
    const counted = overview.week.weekStart === start ? overview.week.completed : 0;
    return {
      ...overview,
      nextUpScheduledId: null,
      week: { ...overview.week, weekStart: start, weekEnd: end, completed: counted + extra },
    };
  }
  const doneHere = new Map(
    finishedHere.flatMap((f) =>
      f.scheduledWorkoutId ? [[f.scheduledWorkoutId, f.localDate] as const] : [],
    ),
  );
  const { end } = weekOf(today);
  // The first workout after the saved weeks is an ordinary one once its own week comes.
  const { next } = overview.calendar;
  const entries = [...overview.calendar.entries, ...(next && next.localDate <= end ? [next] : [])]
    .map((e) => ({ ...e, doneDate: e.doneDate ?? doneHere.get(e.id) ?? null }))
    .filter((e) => isScheduledLive(entryRef(e), today));
  const todays = entries.find((e) => e.localDate === today && e.doneDate === null);
  const nextUp = overview.days.find((day) => day.dayId === todays?.dayId) ?? null;
  const week = scheduledWeek({ today, entries: entries.map(entryRef) });
  return {
    ...overview,
    nextUp,
    nextUpScheduledId: nextUp && todays ? todays.id : null,
    week: { ...week, target: week.target === 0 ? null : week.target },
    calendar: { ...overview.calendar, entries },
  };
}

/** The first workout scheduled after `today` that isn't done, for a rest day's "next" line. */
export function nextScheduledAfter(overview: PlanOverview, today: string): ScheduledEntry | null {
  const entries = overview.calendar?.entries ?? [];
  const later = entries.find((e) => e.localDate > today && e.doneDate === null && e.dayId !== null);
  if (later) return later;
  const next = overview.calendar?.next ?? null;
  return next && next.localDate > today ? next : null;
}
