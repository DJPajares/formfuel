import { toLocalDateString } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useState } from "react";
import { api, as } from "./api";
import { currentSession, savedAccount } from "./supabase";
import { useAnswer } from "./use-answer";

// Progress and history (PRD §11): the server works them out, and the phone keeps the last answer.

/** Coaching ended: the coach may not see that client's records anymore. */
const isGone = (status: number, session: Session, clientId: string) =>
  status === 403 && clientId !== session.user.id;

const loadProgress = async (session: Session, clientId: string) => {
  const res = await api.clients[":clientId"].progress.$get(
    { param: { clientId }, query: { date: toLocalDateString() } },
    as(session),
  );
  if (isGone(res.status, session, clientId)) return null;
  if (!res.ok) throw new Error("progress_failed");
  return res.json();
};
export type ClientProgress = NonNullable<Awaited<ReturnType<typeof loadProgress>>>;
export type ExerciseProgress = ClientProgress["exercises"][number];

const loadPage = async (session: Session, clientId: string, before?: string) => {
  const res = await api.clients[":clientId"].sessions.$get(
    { param: { clientId }, query: before ? { before } : {} },
    as(session),
  );
  if (isGone(res.status, session, clientId)) return null;
  if (!res.ok) throw new Error("sessions_failed");
  return res.json();
};
type Page = NonNullable<Awaited<ReturnType<typeof loadPage>>>;
export type PastWorkout = Page["sessions"][number];

/** Whose records: the signed-in person's own, or a client's. A client's never stay on the phone. */
type Whose = { accountId: string; clientId: string };

export function useProgress({ accountId, clientId }: Whose) {
  const load = useCallback((session: Session) => loadProgress(session, clientId), [clientId]);
  return useAnswer(clientId === accountId ? "progress" : null, accountId, load, {
    withWorkouts: true,
  });
}

const loadWorkout = async (session: Session, clientId: string, sessionId: string) => {
  const res = await api.clients[":clientId"].sessions[":sessionId"].$get(
    { param: { clientId, sessionId } },
    as(session),
  );
  if (res.status === 404 || isGone(res.status, session, clientId)) return null;
  if (!res.ok) throw new Error("workout_failed");
  return res.json();
};
/** One workout, which may not be finished. */
export type OneWorkout = NonNullable<Awaited<ReturnType<typeof loadWorkout>>>;

/** One workout with its notes and replies. Null: it isn't there, or isn't theirs to see. */
export function useWorkout({ accountId, clientId }: Whose, sessionId: string) {
  const load = useCallback(
    (session: Session) => loadWorkout(session, clientId, sessionId),
    [clientId, sessionId],
  );
  return useAnswer(null, accountId, load, { withWorkouts: true });
}

/** The finished workouts, newest first. Of their own, the first page is kept on the phone. */
export function useHistory({ accountId, clientId }: Whose) {
  const load = useCallback((session: Session) => loadPage(session, clientId), [clientId]);
  const newest = useAnswer(clientId === accountId ? "sessions" : null, accountId, load, {
    withWorkouts: true,
  });
  const [older, setOlder] = useState<(Page & { after: string }) | null>(null);
  const [loading, setLoading] = useState(false);
  /** The page that couldn't be had. */
  const [missed, setMissed] = useState<string | null>(null);
  const after = newest.data?.nextBefore ?? null;
  // A new workout moves the first page on: older ones loaded before would leave a gap.
  const rest = older && older.after === after ? older : null;
  const nextBefore = rest ? rest.nextBefore : after;

  async function loadOlder() {
    if (!after || !nextBefore) return;
    setLoading(true);
    setMissed(null);
    try {
      const session = await currentSession();
      if (session?.user.id !== accountId) throw new Error("no_session");
      const page = await loadPage(session, clientId, nextBefore);
      if (savedAccount()?.id !== accountId) return;
      if (page === null) return void newest.refresh();
      setOlder({ ...page, after, sessions: [...(rest?.sessions ?? []), ...page.sessions] });
    } catch {
      setMissed(nextBefore);
    } finally {
      setLoading(false);
    }
  }
  return {
    ...newest,
    workouts: newest.data && [...newest.data.sessions, ...(rest?.sessions ?? [])],
    older: !nextBefore
      ? null
      : loading
        ? ("loading" as const)
        : missed === nextBefore
          ? ("failed" as const)
          : ("idle" as const),
    loadOlder,
  };
}
