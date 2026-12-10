import type { WorkoutDayRecord } from "@formfuel/shared";
import { api } from "@/lib/api";
import { readCache, writeCache } from "@/lib/offline/food";

// The plan day live mode trains (PRD §9). Each read is saved on the device, so a workout opens and
// resumes offline (PRD §20.1); Today saves every day of the plan ahead of time.

export type WorkoutDay = WorkoutDayRecord;

export type DayLoad =
  | { kind: "ready"; day: WorkoutDay; fromCache: boolean }
  | { kind: "notFound" }
  | { kind: "failed" };

const cacheKey = (dayId: string) => `workoutDay:${dayId}`;

async function fetchDay(clientId: string, dayId: string): Promise<DayLoad | undefined> {
  try {
    const res = await api.clients[":clientId"]["workout-days"][":dayId"].$get({
      param: { clientId, dayId },
    });
    if (res.status === 404 || res.status === 422) return { kind: "notFound" };
    if (!res.ok) return undefined;
    const day: WorkoutDay = await res.json();
    await writeCache(clientId, cacheKey(dayId), day);
    return { kind: "ready", day, fromCache: false };
  } catch {
    return undefined;
  }
}

/** A saved day in today's shape: days saved before secondary muscles, descriptions or active
 *  rest were sent have none. */
function fromCache(day: WorkoutDay): WorkoutDay {
  return {
    ...day,
    description: day.description ?? null,
    exercises: day.exercises.map((ex) => ({
      ...ex,
      secondaryMuscles: ex.secondaryMuscles ?? [],
      activeRest: ex.activeRest ?? false,
    })),
  };
}

/** The day from the API, or the copy saved on this device when the network fails. */
export async function loadWorkoutDay(clientId: string, dayId: string): Promise<DayLoad> {
  const fresh = await fetchDay(clientId, dayId);
  if (fresh) return fresh;
  const cached = await readCache<WorkoutDay>(clientId, cacheKey(dayId));
  return cached ? { kind: "ready", day: fromCache(cached), fromCache: true } : { kind: "failed" };
}

/** Saves every day of the active plan on this device, so any of them opens offline. */
export async function saveWorkoutDays(clientId: string, dayIds: readonly string[]): Promise<void> {
  await Promise.all(dayIds.map((dayId) => fetchDay(clientId, dayId)));
}
