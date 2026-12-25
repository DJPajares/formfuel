import type { ExerciseOption, LoadUnit } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useCallback } from "react";
import { useAccount } from "./account";
import { api, as } from "./api";
import { currentSession } from "./supabase";
import { useAnswer } from "./use-answer";

/** Every exercise the coach can plan, with the ones they used last. */
export async function loadLibrary(session: Session) {
  const res = await api.exercises.$get({ query: { recent: "1" } }, as(session));
  if (!res.ok) throw new Error("exercises_failed");
  const { exercises, recentIds }: { exercises: ExerciseOption[]; recentIds: string[] } =
    await res.json();
  return { exercises, recentIds };
}
export type Library = Awaited<ReturnType<typeof loadLibrary>>;

export type NewExercise = Parameters<typeof api.exercises.$post>[0]["json"];

/**
 * Saves the coach's own exercise. The server names it, so a retry first looks whether an earlier
 * try arrived after all.
 */
export async function createExercise(
  accountId: string,
  json: NewExercise,
  /** On a retry, the exercises there were before the first try. */
  before: ReadonlySet<string> | null,
): Promise<ExerciseOption> {
  const session = await currentSession();
  if (session?.user.id !== accountId) throw new Error("no_session");
  if (before) {
    const arrived = (await loadLibrary(session)).exercises.find(
      (exercise) => exercise.isCustom && exercise.name === json.name && !before.has(exercise.id),
    );
    if (arrived) return arrived;
  }
  const res = await api.exercises.$post({ json }, as(session));
  if (!res.ok) throw new Error("exercise_failed");
  return res.json();
}

/** Changes one of the coach's own exercises. `gone`: it was deleted meanwhile. */
export async function updateExercise(
  accountId: string,
  id: string,
  json: NewExercise,
): Promise<ExerciseOption | "gone"> {
  const session = await currentSession();
  if (session?.user.id !== accountId) throw new Error("no_session");
  const res = await api.exercises[":id"].$put({ param: { id }, json }, as(session));
  if (res.status === 404) return "gone";
  if (!res.ok) throw new Error("exercise_failed");
  return res.json();
}

/** Deletes one of the coach's own exercises. `used`: a plan or a logged workout has it. */
export async function deleteExercise(accountId: string, id: string): Promise<"ok" | "used"> {
  const session = await currentSession();
  if (session?.user.id !== accountId) throw new Error("no_session");
  const res = await api.exercises[":id"].$delete({ param: { id } }, as(session));
  if (res.status === 409) return "used";
  // Already gone is as good as deleted.
  if (!res.ok && res.status !== 404) throw new Error("delete_failed");
  return "ok";
}

export function useLibrary() {
  const { account } = useAccount();
  return useAnswer(null, account.id, loadLibrary);
}

/** What the client logged for an exercise last time, null when never. */
export function useLastTime(clientId: string, exerciseId: string) {
  const { account } = useAccount();
  const load = useCallback(
    async (session: Session) => {
      const res = await api.clients[":clientId"].exercises[":exerciseId"].last.$get(
        { param: { clientId, exerciseId } },
        as(session),
      );
      if (!res.ok) throw new Error("last_failed");
      return (await res.json()).last;
    },
    [clientId, exerciseId],
  );
  return useAnswer(null, account.id, load).data ?? null;
}
export type LastTime = NonNullable<ReturnType<typeof useLastTime>>;

/** The unit the signed-in person reads loads in. */
export function useUnit(): LoadUnit {
  return useAccount().me.data?.unitPreference ?? "kg";
}
