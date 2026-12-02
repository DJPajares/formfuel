import {
  addDays,
  dayMuscleTags,
  estimateDayMinutes,
  isScheduledLive,
  nextUpIndex,
  scheduledWeek,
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
    doneDate: entry.doneDate,
  };
}

/** A scheduled workout as the shared rules read it. */
export const scheduledRef = (entry: ScheduledWorkoutRecord) => ({
  localDate: entry.localDate,
  done: entry.doneDate !== null,
  hasDay: entry.planDayId !== null,
});

/**
 * The client's active plan with its days, Next up and this week's progress (PRD §8). In calendar
 * mode (§8.3), Next up is today's scheduled workout and the week counts the scheduled ones. The
 * rules live in `packages/shared`; this only gathers their inputs. `today` is the caller's
 * device date.
 */
export async function assignmentOverview(store: Store, clientId: string, today: string) {
  const assignment = await store.findActiveAssignment(clientId);
  if (!assignment) return null;

  const { start, end } = weekOf(today);
  const calendar = assignment.scheduleMode === "calendar";
  // This week and next, so Today opens offline through next week (PRD §8.3).
  const horizon = addDays(start, 13);
  const [weekSessions, completions, scheduled, next] = await Promise.all([
    store.listSessionsBetween(clientId, start, end),
    store.latestCompletionsByDay(assignment.id),
    calendar ? store.listScheduled(clientId, start, horizon, assignment.id) : [],
    calendar ? store.nextScheduled(clientId, assignment.id, horizon) : null,
  ]);
  // Each day with the same header the Plan screen and Next up show (PRD §8).
  const days = assignment.days.map((day) => ({
    dayId: day.id,
    position: day.position,
    title: day.title,
    description: day.description,
    muscleTags: dayMuscleTags(day.muscleTagsOverride, day.exercises),
    estimatedMinutes: estimateDayMinutes(day.exercises),
  }));
  const live = scheduled.filter((entry) => isScheduledLive(scheduledRef(entry), today));

  let nextUp: (typeof days)[number] | null;
  if (calendar) {
    // Today's first scheduled workout that isn't done yet; none on a rest day.
    const todays = live.find((e) => e.localDate === today && e.doneDate === null);
    nextUp = days.find((day) => day.dayId === todays?.planDayId) ?? null;
  } else {
    const index = nextUpIndex(assignment.days, completions);
    nextUp = (index === null ? undefined : days[index]) ?? null;
  }

  return {
    id: assignment.id,
    planId: assignment.planId,
    planTitle: assignment.planTitle,
    scheduleMode: assignment.scheduleMode,
    startedAt: assignment.startedAt.toISOString(),
    dayCount: assignment.days.length,
    nextUp,
    days,
    week: calendar
      ? (() => {
          const week = scheduledWeek({ today, entries: live.map(scheduledRef) });
          return { ...week, target: week.target === 0 ? null : week.target };
        })()
      : weeklyProgress({ today, weeklyTarget: assignment.weeklyTarget, sessions: weekSessions }),
    calendar: calendar
      ? { entries: live.map(toScheduledDto), next: next && toScheduledDto(next) }
      : null,
  };
}
