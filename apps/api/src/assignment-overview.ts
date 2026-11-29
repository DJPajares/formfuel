import {
  dayMuscleTags,
  estimateDayMinutes,
  nextUpIndex,
  weeklyProgress,
  weekOf,
} from "@formfuel/shared";
import type { Store } from "./store";

/**
 * The client's active plan with its days, Next up and this week's progress (PRD §8). The rules live in
 * `packages/shared`; this only gathers their inputs. `today` is the caller's device date.
 */
export async function assignmentOverview(store: Store, clientId: string, today: string) {
  const assignment = await store.findActiveAssignment(clientId);
  if (!assignment) return null;

  const { start, end } = weekOf(today);
  const [weekSessions, completions] = await Promise.all([
    store.listSessionsBetween(clientId, start, end),
    store.latestCompletionsByDay(assignment.id),
  ]);
  const index = nextUpIndex(assignment.days, completions);
  // Each day with the same header the Plan screen and Next up show (PRD §8).
  const days = assignment.days.map((day) => ({
    dayId: day.id,
    position: day.position,
    title: day.title,
    description: day.description,
    muscleTags: dayMuscleTags(day.muscleTagsOverride, day.exercises),
    estimatedMinutes: estimateDayMinutes(day.exercises),
  }));

  return {
    id: assignment.id,
    planId: assignment.planId,
    planTitle: assignment.planTitle,
    startedAt: assignment.startedAt.toISOString(),
    dayCount: assignment.days.length,
    nextUp: (index === null ? undefined : days[index]) ?? null,
    days,
    week: weeklyProgress({
      today,
      weeklyTarget: assignment.weeklyTarget,
      sessions: weekSessions,
    }),
  };
}
