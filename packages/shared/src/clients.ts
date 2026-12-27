import { addDays, daysBetween } from "./rotation";
import type { ScheduleMode } from "./schedule";

// A client as their coach sees them (PRD §13), the same on the web and in the native app.

/** How one day of a client's week went. */
export type DayMark = "done" | "missed" | "today" | "planned" | "none";

/** The seven days of a client's week, each with its mark. */
export function weekMarks({
  weekStart,
  today,
  workouts,
  missed,
  entries,
}: {
  weekStart: string;
  today: string;
  workouts: readonly { localDate: string; completed: boolean }[];
  missed: readonly { localDate: string }[];
  /** The client's calendar; empty in rotation mode. */
  entries: readonly { localDate: string; doneDate: string | null }[];
}): { date: string; mark: DayMark }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const onDate = entries.filter((entry) => entry.localDate === date);
    // A calendar workout can be done on another date; its own date still counts as done.
    const done =
      workouts.some((workout) => workout.completed && workout.localDate === date) ||
      onDate.some((entry) => entry.doneDate !== null);
    const scheduled = onDate.some((entry) => entry.doneDate === null);
    let mark: DayMark = "none";
    if (done) mark = "done";
    else if (missed.some((entry) => entry.localDate === date)) mark = "missed";
    else if (scheduled && date === today) mark = "today";
    else if (scheduled && date > today) mark = "planned";
    return { date, mark };
  });
}

export interface ClientPlan {
  scheduleMode: ScheduleMode;
  dayCount: number;
  nextUp: { title: string; estimatedMinutes: number } | null;
  calendar: {
    entries: { localDate: string; title: string; doneDate: string | null }[];
    next: { localDate: string; title: string } | null;
  } | null;
}

/** Where a client is in their plan: a workout to do, a day off with what follows, or no days. */
export type PlanStatus =
  | { kind: "noDays" }
  | { kind: "workout"; scheduledToday: boolean; title: string; minutes: number }
  | { kind: "off"; doneToday: boolean; next: { localDate: string; title: string } | null };

export function planStatus(plan: ClientPlan, today: string): PlanStatus {
  if (plan.dayCount === 0) return { kind: "noDays" };
  if (plan.nextUp) {
    return {
      kind: "workout",
      scheduledToday: plan.scheduleMode === "calendar",
      title: plan.nextUp.title,
      minutes: plan.nextUp.estimatedMinutes,
    };
  }
  if (!plan.calendar) return { kind: "noDays" };
  return {
    kind: "off",
    // Done today, even when it was an earlier day's workout caught up on today.
    doneToday: plan.calendar.entries.some((entry) => entry.doneDate === today),
    next:
      plan.calendar.entries.find((entry) => entry.localDate > today && entry.doneDate === null) ??
      plan.calendar.next,
  };
}

/** The first letters of a name's first two words. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

/** Which of `count` avatar colors a person has: the same one on every screen and device. */
export function avatarColorOf(id: string, count: number): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % count;
}

/** Days without a workout after which a client is worth a look. */
export const IDLE_DAYS = 7;

/** Days ahead a client's calendar should still hold a workout. */
export const PLANNED_AHEAD_DAYS = 7;

/** Why a client needs their coach, the most pressing reason first. */
export type ClientNeed =
  | { kind: "pain"; count: number }
  | { kind: "noPlan" }
  /** The calendar's last workout; null when it holds none. */
  | { kind: "ended"; lastDate: string | null }
  /** `days` since their last workout; null when they never trained. */
  | { kind: "idle"; days: number | null }
  | { kind: "endingSoon"; lastDate: string };

const NEED_KINDS = ["pain", "noPlan", "ended", "idle", "endingSoon"] as const;

/** Sorts the "need you" group: the most pressing reason first. */
export const byNeed = (a: ClientNeed, b: ClientNeed) =>
  NEED_KINDS.indexOf(a.kind) - NEED_KINDS.indexOf(b.kind);

/**
 * What puts a client in the coach's "need you" group (PRD §13): a pain flag to review, no plan, a
 * calendar with nothing left or nothing after the coming week, or no workout for a week. A client
 * who joined within the week isn't idle yet.
 */
export function clientNeed(
  client: {
    openPainFlags: number;
    hasPlan: boolean;
    /** Null without a calendar; left out by an older answer, which can't tell. */
    calendar?: { lastDate: string | null } | null;
    lastSessionDate: string | null;
    /** The coach's calendar date when coaching started. */
    since: string;
  },
  today: string,
): ClientNeed | null {
  if (client.openPainFlags > 0) return { kind: "pain", count: client.openPainFlags };
  if (!client.hasPlan) return { kind: "noPlan" };
  const { calendar } = client;
  const lastDate = calendar?.lastDate ?? null;
  if (calendar && (lastDate === null || lastDate < today)) return { kind: "ended", lastDate };
  const days = client.lastSessionDate ? daysBetween(client.lastSessionDate, today) : null;
  const idle = days === null || days >= IDLE_DAYS;
  if (idle && daysBetween(client.since, today) >= IDLE_DAYS) return { kind: "idle", days };
  return lastDate !== null && daysBetween(today, lastDate) <= PLANNED_AHEAD_DAYS
    ? { kind: "endingSoon", lastDate }
    : null;
}
