"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { NoteReply } from "@/components/note-reply";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";

interface UnseenReply extends NoteReply {
  note: { kind: "note" | "pain"; body: string };
  session: { id: string };
}

async function fetchReplies(): Promise<UnseenReply[] | null> {
  try {
    const res = await api.me.replies.$get();
    return res.ok ? (await res.json()).replies : null;
  } catch {
    return null;
  }
}

async function markSeen(replyId: string): Promise<boolean> {
  try {
    const res = await api.me.replies[":replyId"].seen.$post({ param: { replyId } });
    // 404: the coach took it back meanwhile.
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

/** Puts away the replies on a workout the client is looking at. */
export function useSeenReplies(sessionId: string, shown: boolean) {
  useEffect(() => {
    if (!shown) return;
    void fetchReplies().then((replies) =>
      Promise.all(
        (replies ?? []).filter((r) => r.session.id === sessionId).map((r) => markSeen(r.id)),
      ),
    );
  }, [sessionId, shown]);
}

/**
 * On the client's Today: their coach's newest reply to a note, until they put it away (PRD §15).
 * Shows nothing while loading, offline, or when there is none.
 */
export function CoachReplies() {
  const t = useTranslations("NoteReply");
  const [replies, setReplies] = useState<UnseenReply[]>([]);

  useEffect(() => {
    let active = true;
    void fetchReplies().then((next) => {
      if (active && next) setReplies(next);
    });
    return () => {
      active = false;
    };
  }, []);
  useRevalidateOnReturn(() => {
    void fetchReplies().then((next) => {
      if (next) setReplies(next);
    });
  });

  /** The last one was put away: its button is gone, so keyboard focus comes here. */
  const [done, setDone] = useState(false);
  const doneRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const reply = replies[0];
  if (!reply) {
    return done ? (
      <p ref={doneRef} tabIndex={-1} className="sr-only">
        {t("putAway")}
      </p>
    ) : null;
  }

  async function putAway(seen: UnseenReply) {
    setDone(replies.length === 1);
    setReplies((prev) => prev.filter((r) => r.id !== seen.id));
    if (await markSeen(seen.id)) return;
    setDone(false);
    setReplies((prev) => [seen, ...prev.filter((r) => r.id !== seen.id)]);
    toast.error(t("failed"));
  }

  return (
    <section aria-labelledby="coach-reply" className="summary-card flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className="bg-primary/15 text-primary grid size-10 shrink-0 place-items-center rounded-full">
          <MessageCircle className="size-5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="coach-reply" className="text-muted-foreground text-base">
            {t("fromCoach", { name: reply.coachName || t("yourCoach"), more: replies.length - 1 })}
          </h2>
          <p
            aria-live="polite"
            className="text-lg leading-snug font-semibold tracking-tight wrap-break-word whitespace-pre-line"
          >
            {reply.body}
          </p>
          <p className="text-muted-foreground line-clamp-2 text-sm wrap-break-word">
            {t("youWrote", { text: reply.note.body })}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 md:pl-13">
        <Button
          type="button"
          variant="secondary"
          className="bg-surface-raised h-12 rounded-full px-5 text-base font-semibold lg:h-11"
          onClick={() => void putAway(reply)}
        >
          {t("gotIt")}
        </Button>
        <Link
          href={`/profile/progress/${reply.session.id}`}
          className={buttonVariants({
            variant: "ghost",
            className: "h-12 rounded-full px-4 text-base font-semibold lg:h-11",
          })}
        >
          {t("seeWorkout")}
        </Link>
      </div>
    </section>
  );
}
