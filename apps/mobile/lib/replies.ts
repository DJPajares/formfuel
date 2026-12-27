import type { Session } from "@supabase/supabase-js";
import { useState } from "react";
import { api, as } from "./api";
import type { PastWorkout } from "./progress";
import { currentSession } from "./supabase";
import { useAnswer } from "./use-answer";

// A coach's reply to a note or pain flag (PRD §15). The ones on Today are asked for each time and not
// kept on the phone; a client's own saved history has them with its notes.

export type NoteReply = PastWorkout["notes"][number]["replies"][number];

async function signedIn(accountId: string): Promise<Session> {
  const session = await currentSession();
  if (session?.user.id !== accountId) throw new Error("no_session");
  return session;
}

/** Writes the coach's one reply to a note, over the last one. `gone`: the client removed the note. */
export async function sendReply(
  accountId: string,
  clientId: string,
  noteId: string,
  body: string,
): Promise<{ outcome: "ok"; reply: NoteReply } | { outcome: "gone" | "failed" }> {
  try {
    const res = await api.clients[":clientId"].notes[":noteId"].reply.$put(
      { param: { clientId, noteId }, json: { body } },
      as(await signedIn(accountId)),
    );
    if (res.ok) return { outcome: "ok", reply: (await res.json()).reply };
    return { outcome: res.status === 404 ? "gone" : "failed" };
  } catch {
    return { outcome: "failed" };
  }
}

export async function removeReply(
  accountId: string,
  clientId: string,
  noteId: string,
): Promise<{ outcome: "ok"; reviewed: boolean } | { outcome: "failed" }> {
  try {
    const res = await api.clients[":clientId"].notes[":noteId"].reply.$delete(
      { param: { clientId, noteId } },
      as(await signedIn(accountId)),
    );
    if (!res.ok) return { outcome: "failed" };
    // Taking it back opens a pain flag again that it had reviewed.
    return { outcome: "ok", reviewed: (await res.json()).acknowledgedAt !== null };
  } catch {
    return { outcome: "failed" };
  }
}

const loadUnseen = async (session: Session) => {
  const res = await api.me.replies.$get({}, as(session));
  if (!res.ok) throw new Error("replies_failed");
  return (await res.json()).replies;
};
export type UnseenReply = Awaited<ReturnType<typeof loadUnseen>>[number];

async function markSeen(accountId: string, replyId: string): Promise<boolean> {
  try {
    const res = await api.me.replies[":replyId"].seen.$post(
      { param: { replyId } },
      as(await signedIn(accountId)),
    );
    // 404: the coach took it back meanwhile.
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

/** The replies the client hasn't put away yet, newest first. */
export function useUnseenReplies(accountId: string) {
  const answer = useAnswer(null, accountId, loadUnseen);
  /** Put away here: an answer already on its way may still have them. */
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);

  async function putAway(replyId: string) {
    setFailed(false);
    setSeen((prev) => new Set([...prev, replyId]));
    if (await markSeen(accountId, replyId)) return;
    setSeen((prev) => new Set([...prev].filter((id) => id !== replyId)));
    setFailed(true);
  }
  return {
    refresh: answer.refresh,
    replies: (answer.data ?? []).filter((reply) => !seen.has(reply.id)),
    putAway,
    notSaved: failed,
  };
}

/** Puts away the replies on a workout the client is looking at. */
export async function seeReplies(accountId: string, sessionId: string): Promise<void> {
  try {
    const unseen = await loadUnseen(await signedIn(accountId));
    await Promise.all(
      unseen
        .filter((reply) => reply.session.id === sessionId)
        .map((reply) => markSeen(accountId, reply.id)),
    );
  } catch {
    // They stay on Today until the next visit.
  }
}
