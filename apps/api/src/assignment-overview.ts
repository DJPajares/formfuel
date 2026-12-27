import {
  addDays,
  blockEndDate,
  blockWeekNumber,
  dayMuscleTags,
  estimateDayMinutes,
  isScheduledLive,
  nextUpIndex,
  scheduledWeek,
  weeklyPace,
  weeklyProgress,
  weekOf,
} from "@formfuel/shared";
import type { ScheduledWorkoutRecord, Store } from "./store";

/** A scheduled workout as the API sends it (PRD §8.3). */
export function toScheduledDto(entry: ScheduledWorkoutRecord) {
  return {
    id: entry.id,
    dayId: entry.planDayId,
    title: entry.title,
    localDate: entry.localDate,
    startedDate: entry.startedDate,
    doneDate: entry.doneDate,
    movedFrom: entry.movedFrom,
  };
}

/** A scheduled workout as the shared rules read it. */
export const scheduledRef = (entry: ScheduledWorkoutRecord) => ({
  localDate: entry.localDate,
  done: entry.doneDate !== null,
  inProgress: entry.doneDate === null && entry.startedDate !== null,
  hasDay: entry.planDayId !== null,
});

/**
 * The client's active plan from `ownerId` (the coach whose plan it is, or the client in solo
 * mode) with its days, Next up and this week's progress (PRD §8). In calendar mode (§8.3), Next
 * up is today's scheduled workout and the week counts the scheduled ones. The rules live in
 * `packages/shared`; this only gathers their inputs. `today` is the caller's device date.
 */
export async function assignmentOverview(
  store: Store,
  clientId: string,
  ownerId: string | null,
  today: string,
  now: Date,
) {
  // A block that is over hands over to the next queued one first (PRD §8.5).
  await store.advanceProgram(clientId, ownerId, today, now);
  const assignment = await store.findActiveAssignment(clientId, ownerId);
  if (!assignment) return null;

  const { start, end } = weekOf(today);
  const calendar = assignment.scheduleMode === "calendar";
  // This week and next, so Today opens offline through next week (PRD §8.3).
  const horizon = addDays(start, 13);
  const [weekSessions, completions, scheduled, next, program] = await Promise.all([
    store.listSessionsBetween(clientId, start, end),
    store.latestCompletionsByDay(assignment.id),
    calendar ? store.listScheduled(clientId, start, horizon, assignment.id) : [],
    calendar ? store.nextScheduled(clientId, assignment.id, horizon) : null,
    store.listProgram(clientId, ownerId),
  ]);
  const live = scheduled.filter((entry) => isScheduledLive(scheduledRef(entry), today));
  // A calendar holds one copy per date (PRD §8.3), so only the sessions it shows are sent.
  const shown = new Set([...live.map((e) => e.planDayId), next?.planDayId]);
  const sent = calendar ? assignment.days.filter((day) => shown.has(day.id)) : assignment.days;
  // Each day with the same header the Plan screen and Next up show (PRD §8).
  const days = sent.map((day) => ({
    dayId: day.id,
    position: day.position,
    title: day.title,
    description: day.description,
    muscleTags: dayMuscleTags(day.muscleTagsOverride, day.exercises),
    estimatedMinutes: estimateDayMinutes(day.exercises),
  }));

  let nextUp: (typeof days)[number] | null;
  if (calendar) {
    // Today's first scheduled workout that isn't done yet; none on a rest day.
    const todays = live.find((e) => e.localDate === today && e.doneDate === null);
    nextUp = days.find((day) => day.dayId === todays?.planDayId) ?? null;
  } else {
    const index = nextUpIndex(assignment.days, completions);
    nextUp = (index === null ? undefined : days[index]) ?? null;
  }

  const week = calendar
    ? (() => {
        const scheduledThisWeek = scheduledWeek({ today, entries: live.map(scheduledRef) });
        return {
          ...scheduledThisWeek,
          target: scheduledThisWeek.target === 0 ? null : scheduledThisWeek.target,
        };
      })()
    : weeklyProgress({ today, weeklyTarget: assignment.weeklyTarget, sessions: weekSessions });
  const current = program.find((b) => b.status === "current");
  const queued = program.find((b) => b.status === "queued");
  const blockEnd =
    assignment.startsOn !== null && assignment.lengthWeeks !== null
      ? blockEndDate(assignment.startsOn, assignment.lengthWeeks)
      : null;

  return {
    id: assignment.id,
    planId: assignment.planId,
    sourcePlanId: assignment.sourcePlanId,
    planTitle: assignment.planTitle,
    scheduleMode: assignment.scheduleMode,
    startedAt: assignment.startedAt.toISOString(),
    dayCount: days.length,
    nextUp,
    days,
    week,
    // Rotation only (PRD §8.5): how many are left this week and whether that still fits.
    pace: calendar ? null : weeklyPace({ today, target: week.target, completed: week.completed }),
    block: {
      startsOn: assignment.startsOn,
      lengthWeeks: assignment.lengthWeeks,
      lengthSessions: assignment.lengthSessions,
      /** The week of the block today falls in (1-based), when it has a start. */
      weekNumber: assignment.startsOn === null ? null : blockWeekNumber(assignment.startsOn, today),
      end: blockEnd,
      completedSessions: current?.completedSessions ?? 0,
      next: queued ? { title: queued.planTitle } : null,
      /** Quick fill's starting weekdays (PRD §8.3). */
      weekdays: assignment.weekdays,
    },
    calendar: calendar
      ? { entries: live.map(toScheduledDto), next: next && toScheduledDto(next) }
      : null,
  };
}
