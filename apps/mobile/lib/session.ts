import { type PlanDayDraft, toDayDraft, toDaySavePayload } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useCallback } from "react";
import { useAccount } from "./account";
import { api, as } from "./api";
import type { SaveResult } from "./autosave";
import { loadLibrary } from "./exercises";
import { currentSession } from "./supabase";
import { useAnswer } from "./use-answer";

// One workout on a client's calendar, as their coach edits it (PRD §8.3). Like the calendar, it
// needs a connection and nothing is kept on the phone.

/** Null when it is gone, or they aren't this coach's client anymore. */
const loadSession = async (session: Session, clientId: string, scheduledId: string) => {
  const askedAt = performance.now();
  const [res, library] = await Promise.all([
    api.clients[":clientId"].schedule[":scheduledId"].session.$get(
      { param: { clientId, scheduledId } },
      as(session),
    ),
    loadLibrary(session),
  ]);
  if (res.status === 403 || res.status === 404) return null;
  if (!res.ok) throw new Error("session_failed");
  const { localDate, locked, day } = await res.json();
  return { localDate, locked, day: toDayDraft(day), library, askedAt };
};

export function useCalendarSession(clientId: string, scheduledId: string) {
  const { account } = useAccount();
  const load = useCallback(
    (session: Session) => loadSession(session, clientId, scheduledId),
    [clientId, scheduledId],
  );
  return useAnswer(null, account.id, load);
}

/** Whether two drafts would be saved as the same workout. */
export const sameWorkout = (a: PlanDayDraft, b: PlanDayDraft) => {
  const [one, other] = [a, b].map((day) => {
    const { title, description, exercises } = toDaySavePayload(day);
    return JSON.stringify([title, description, exercises]);
  });
  return one === other;
};

export type SessionSave = SaveResult | "locked" | "missing";

export async function saveSession(
  accountId: string,
  clientId: string,
  scheduledId: string,
  draft: PlanDayDraft,
): Promise<SessionSave> {
  // The session's own address names it, so the day's id isn't sent.
  const { title, description, exercises } = toDaySavePayload(draft);
  if (!title) return "incomplete";
  const session = await currentSession();
  if (session?.user.id !== accountId) return "failed";
  const res = await api.clients[":clientId"].schedule[":scheduledId"].session.$put(
    { param: { clientId, scheduledId }, json: { title, description, exercises } },
    as(session),
  );
  if (res.status === 409) return "locked";
  if (res.status === 403 || res.status === 404) return "missing";
  if (res.status === 422) return "refused";
  return res.ok ? "saved" : "failed";
}
