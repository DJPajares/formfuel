import type { Session } from "@supabase/supabase-js";
import { useCallback, useState } from "react";
import { api, as } from "./api";
import { currentSession } from "./supabase";
import { type Answer, useAnswer } from "./use-answer";

// The notifications of the last 14 days, the same as on the web. They name who flagged pain, so
// they are asked for each time and never kept on the phone.

const loadInbox = async (session: Session) => {
  const res = await api.me.inbox.$get({}, as(session));
  if (!res.ok) throw new Error("inbox_failed");
  return res.json();
};
type InboxAnswer = Awaited<ReturnType<typeof loadInbox>>;
export type InboxItem = InboxAnswer["items"][number];

export type Inbox = Answer<InboxAnswer> & {
  /** How many are new, in both views. */
  unread: number;
  /** How many are new in one view. */
  unreadIn: (view: InboxItem["view"]) => number;
  /** The time of the newest line read here. */
  seen: string;
  /** Marks what an answer showed as read, here and on the person's other devices. */
  markSeen: (shown: InboxAnswer) => void;
};

export function useInboxAnswer(accountId: string): Inbox {
  const answer = useAnswer(null, accountId, loadInbox);
  /** The newest line seen here: an answer from before the server knew still counts it as new. */
  const [seen, setSeen] = useState("");
  const { data } = answer;

  const markSeen = useCallback(
    (shown: InboxAnswer) => {
      const upTo = shown.items[0]?.at;
      if (!upTo || shown.unread.coach + shown.unread.client === 0) return;
      setSeen(upTo);
      void currentSession()
        .then((session) =>
          session?.user.id === accountId
            ? api.me.inbox.seen.$post({ json: { upTo } }, as(session))
            : null,
        )
        // Offline: the next visit sends it again.
        .catch(() => undefined);
    },
    [accountId],
  );
  const fresh = data?.items.filter((item) => item.unread && item.at > seen) ?? [];
  return {
    ...answer,
    unread: fresh.length,
    unreadIn: (view) => fresh.filter((item) => item.view === view).length,
    seen,
    markSeen,
  };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long ago, in the largest unit that fits. The phone's engine can't word it (no Intl for it). */
export function timeAgo(
  at: string,
  now: number,
): { unit: "now" | "minutes" | "hours" | "days"; count: number } {
  // A phone clock that runs behind would give a time ahead.
  const past = Math.max(0, now - Date.parse(at));
  if (past < MINUTE) return { unit: "now", count: 0 };
  if (past < HOUR) return { unit: "minutes", count: Math.floor(past / MINUTE) };
  if (past < DAY) return { unit: "hours", count: Math.floor(past / HOUR) };
  return { unit: "days", count: Math.floor(past / DAY) };
}
