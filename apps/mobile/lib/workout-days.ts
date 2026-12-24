import type { PlanOverview, WorkoutDayRecord } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { api, as } from "./api";
import { workouts } from "./db";
import { readSaved, removeSaved, savedNames, writeSaved } from "./saved";
import { currentSession, savedAccount } from "./supabase";

// The plan days live mode runs (PRD §9), saved on the phone ahead of time so any of them opens
// offline (PRD §20.1).

/** The day, or null when it isn't in the person's plan. Throws when the server can't be reached. */
async function fetchDay(session: Session, dayId: string): Promise<WorkoutDayRecord | null> {
  const res = await api.clients[":clientId"]["workout-days"][":dayId"].$get(
    { param: { clientId: session.user.id, dayId } },
    as(session),
  );
  if (res.status === 404 || res.status === 422) return null;
  if (!res.ok) throw new Error("day_failed");
  const day: WorkoutDayRecord = await res.json();
  // Signed out meanwhile: nothing of theirs stays on the phone.
  if (savedAccount()?.id === session.user.id) writeSaved(`day:${dayId}`, session.user.id, day);
  return day;
}

/**
 * Saves the plan's days: every day of a rotation, or this and next week's workouts on a calendar.
 * Days no longer in it are dropped, except the one being trained.
 */
export async function saveWorkoutDays(
  session: Session,
  overview: PlanOverview | null,
): Promise<void> {
  const clientId = session.user.id;
  const ids = new Set(
    overview?.calendar
      ? [overview.calendar.next, ...overview.calendar.entries].flatMap((e) => e?.dayId ?? [])
      : overview?.days.map((day) => day.dayId),
  );
  const keep = new Set(
    [...ids, workouts.open(clientId)?.session.planDayId].map((id) => `day:${id}`),
  );
  for (const name of savedNames(clientId)) {
    if (name.startsWith("day:") && !keep.has(name)) removeSaved(name, clientId);
  }
  // One that fails keeps its last copy.
  await Promise.allSettled([...ids].map((id) => fetchDay(session, id)));
}

export type DayAnswer =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "failed" }
  | { kind: "ready"; day: WorkoutDayRecord };

/**
 * A plan day as it was when the screen opened, so a plan edited meanwhile can't move the sets being
 * logged. The saved copy opens at once; Today keeps it up to date.
 */
export function useWorkoutDay(clientId: string, dayId: string): [DayAnswer, () => void] {
  const [answer, setAnswer] = useState<DayAnswer>(() => {
    const day = readSaved<WorkoutDayRecord>(`day:${dayId}`, clientId);
    return day ? { kind: "ready", day } : { kind: "loading" };
  });
  const loading = answer.kind === "loading";
  useEffect(() => {
    if (!loading) return;
    let active = true;
    const load = async (): Promise<DayAnswer> => {
      const session = await currentSession();
      if (session?.user.id !== clientId) return { kind: "failed" };
      const day = await fetchDay(session, dayId);
      return day ? { kind: "ready", day } : { kind: "missing" };
    };
    void load()
      .catch((): DayAnswer => ({ kind: "failed" }))
      .then((next) => active && setAnswer(next));
    return () => {
      active = false;
    };
  }, [loading, clientId, dayId]);
  const retry = useCallback(() => setAnswer({ kind: "loading" }), []);
  return [answer, retry];
}
