import { toLocalDateString } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { api, as } from "./api";
import { currentSession, savedAccount } from "./supabase";
import { onSyncTried } from "./sync";
import { useAnswer } from "./use-answer";

// Progress and history (PRD §11): the server works them out, and the phone keeps the last answer.

const loadProgress = async (session: Session) => {
  const res = await api.clients[":clientId"].progress.$get(
    { param: { clientId: session.user.id }, query: { date: toLocalDateString() } },
    as(session),
  );
  if (!res.ok) throw new Error("progress_failed");
  return res.json();
};
export type ClientProgress = Awaited<ReturnType<typeof loadProgress>>;
export type ExerciseProgress = ClientProgress["exercises"][number];

const loadPage = async (session: Session, before?: string) => {
  const res = await api.clients[":clientId"].sessions.$get(
    { param: { clientId: session.user.id }, query: before ? { before } : {} },
    as(session),
  );
  if (!res.ok) throw new Error("sessions_failed");
  return res.json();
};
const loadNewest = (session: Session) => loadPage(session);
type Page = Awaited<ReturnType<typeof loadPage>>;
export type PastWorkout = Page["sessions"][number];

/** Asks again once a workout logged here has reached the server, so it is counted. */
function useAnswerWithWorkouts<T>(
  name: "progress" | "sessions",
  clientId: string,
  load: (session: Session) => Promise<T>,
) {
  const answer = useAnswer(name, clientId, load);
  const { refresh } = answer;
  useEffect(() => onSyncTried((sentWorkout) => void (sentWorkout && refresh())), [refresh]);
  return answer;
}

export const useProgress = (clientId: string) =>
  useAnswerWithWorkouts("progress", clientId, loadProgress);

/** The finished workouts, newest first. The first page is kept on the phone, older ones aren't. */
export function useHistory(clientId: string) {
  const newest = useAnswerWithWorkouts("sessions", clientId, loadNewest);
  const [older, setOlder] = useState<(Page & { after: string }) | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const after = newest.data?.nextBefore ?? null;
  // A new workout moves the first page on: older ones loaded before would leave a gap.
  const rest = older && older.after === after ? older : null;
  const nextBefore = rest ? rest.nextBefore : after;

  async function loadOlder() {
    if (!after || !nextBefore) return;
    setState("loading");
    try {
      const session = await currentSession();
      if (session?.user.id !== clientId) throw new Error("no_session");
      const page = await loadPage(session, nextBefore);
      if (savedAccount()?.id !== clientId) return;
      setOlder({ ...page, after, sessions: [...(rest?.sessions ?? []), ...page.sessions] });
      setState("idle");
    } catch {
      setState("failed");
    }
  }
  return {
    ...newest,
    workouts: newest.data && [...newest.data.sessions, ...(rest?.sessions ?? [])],
    older: nextBefore ? state : null,
    loadOlder,
  };
}
