import {
  addDays,
  dayMuscleTags,
  estimateDayMinutes,
  isScheduledLive,
  scheduledWeek,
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
 * mode) with its days, Next up and this week's progress (PRD §8.3). Next up is today's scheduled
 * workout and the week counts the scheduled ones. The rules live in `packages/shared`; this only
 * gathers their inputs. `today` is the caller's device date.
 */
export async function assignmentOverview(
  store: Store,
  clientId: string,
  ownerId: string | null,
  today: string,
) {
  const assignment = await store.findActiveAssignment(clientId, ownerId);
  if (!assignment) return null;

  const { start } = weekOf(today);
  // This week and next, so Today opens offline through next week (PRD §8.3).
  const horizon = addDays(start, 13);
  const [scheduled, next] = await Promise.all([
    store.listScheduled(clientId, start, horizon, assignment.id),
    store.nextScheduled(clientId, assignment.id, horizon),
  ]);
  const live = scheduled.filter((entry) => isScheduledLive(scheduledRef(entry), today));
  // A calendar holds one copy per date (PRD §8.3), so only the sessions it shows are sent.
  const shown = new Set([...live.map((e) => e.planDayId), next?.planDayId]);
  // Each day with the same header the Plan screen and Next up show (PRD §8).
  const days = assignment.days
    .filter((day) => shown.has(day.id))
    .map((day) => ({
      dayId: day.id,
      position: day.position,
      title: day.title,
      description: day.description,
      muscleTags: dayMuscleTags(day.muscleTagsOverride, day.exercises),
      estimatedMinutes: estimateDayMinutes(day.exercises),
    }));

  // Today's first scheduled workout that isn't done yet; none on a rest day.
  const todays = live.find((e) => e.localDate === today && e.doneDate === null);
  const week = scheduledWeek({ today, entries: live.map(scheduledRef) });

  return {
    id: assignment.id,
    planId: assignment.planId,
    sourcePlanId: assignment.sourcePlanId,
    planTitle: assignment.planTitle,
    scheduleMode: "calendar" as const,
    startedAt: assignment.startedAt.toISOString(),
    dayCount: days.length,
    nextUp: days.find((day) => day.dayId === todays?.planDayId) ?? null,
    days,
    week: { ...week, target: week.target === 0 ? null : week.target },
    calendar: { entries: live.map(toScheduledDto), next: next && toScheduledDto(next) },
  };
}
