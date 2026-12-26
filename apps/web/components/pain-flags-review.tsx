"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { toLocalDateString } from "@formfuel/shared";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { type NoteReview, useNoteReply } from "@/components/note-reply";
import { ErrorState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useDayWord } from "@/lib/day-word";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { cn } from "@/lib/utils";

interface PainFlag {
  id: string;
  body: string;
  createdAt: string;
  wholeWorkout: boolean;
  subjectName: string | null;
  localDate: string;
  sessionTitle: string | null;
}

async function fetchFlags(clientId: string): Promise<PainFlag[] | null> {
  try {
    const res = await api.clients[":clientId"]["pain-flags"].$get({ param: { clientId } });
    if (!res.ok) return null;
    return (await res.json()).flags;
  } catch {
    return null;
  }
}

/**
 * A client's pain flags the coach hasn't acknowledged (PRD §15): highlighted at the top of the
 * client until acknowledged, from any workout, finished or not. Shows nothing when there are none.
 */
export function PainFlagsReview({
  clientId,
  review,
  changeHref,
  allHref,
}: {
  clientId: string;
  /** Flags reviewed or opened again here, shared with the other lists on this screen. */
  review: NoteReview;
  /** Where the coach adapts the next session; shown beside "Reviewed" when set. */
  changeHref?: string;
  /** Shows only the newest flag, with this link to the others. */
  allHref?: string;
}) {
  const t = useTranslations("PainFlags");
  const dayWord = useDayWord();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  // undefined while loading; null when the load failed.
  const [loaded, setFlags] = useState<PainFlag[] | null | undefined>(undefined);
  const flags = loaded?.filter((flag) => !review.reviewed.get(flag.id));
  /** Opened again by taking back a reply: they may not be in what loaded. */
  const reopened = [...review.reviewed].flatMap(([noteId, done]) => (done ? [] : noteId)).join();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("");

  const load = useCallback(async () => setFlags(await fetchFlags(clientId)), [clientId]);

  useEffect(() => {
    let active = true;
    void fetchFlags(clientId).then((next) => {
      if (active && (next || !reopened)) setFlags(next);
    });
    return () => {
      active = false;
    };
  }, [clientId, reopened]);

  // Flags logged meanwhile show on return; a failed check keeps the ones already here.
  useRevalidateOnReturn(
    () => {
      void fetchFlags(clientId).then((next) => {
        if (next) setFlags(next);
      });
    },
    Boolean(loaded) && busy === null,
  );

  const say = (left: number) => setStatus(t("acknowledgedStatus", { count: left }));

  // Answering a flag reviews it too, and taking that back opens it again.
  const { openFor, sheet } = useNoteReply({
    clientId,
    finalFocus: heading,
    onReplied: (noteId, reply, reviewed) => {
      review.onReplied(noteId, reply, reviewed);
      if (reviewed) say((flags ?? []).filter((flag) => flag.id !== noteId).length);
      else setStatus("");
    },
  });

  async function acknowledge(noteId: string) {
    setBusy(noteId);
    setFailed(false);
    try {
      const res = await api.clients[":clientId"].notes[":noteId"].acknowledge.$post({
        param: { clientId, noteId },
      });
      // 404: already gone (removed by the client); either way it's no longer open.
      if (!res.ok && res.status !== 404) throw new Error("acknowledge_failed");
      review.onAcknowledged(noteId);
      say((flags ?? []).filter((flag) => flag.id !== noteId).length);
      // The pressed button is gone: keep keyboard focus in this section.
      heading.current?.focus();
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  if (loaded === null) {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => void load()}
      />
    );
  }
  if (!flags || (flags.length === 0 && !status)) return null;

  const today = toLocalDateString();
  // Oldest first, as the API sends them.
  const shown = allHref ? flags.slice(-1) : flags;

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-2.5">
      {/* One flag speaks for itself; its heading stays for screen readers and for focus. */}
      <h2
        id={`${id}-title`}
        ref={heading}
        tabIndex={-1}
        className={cn(
          "px-1 text-lg font-semibold tracking-tight outline-none",
          flags.length < 2 && "sr-only",
        )}
      >
        {t("heading", { count: flags.length })}
      </h2>
      <p aria-live="polite" className="text-muted-foreground px-1 text-sm empty:hidden">
        {status}
      </p>
      {shown.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {shown.map((flag) => (
            <li key={flag.id} className="summary-card bg-danger/12 flex flex-col gap-3.5">
              <div className="flex min-w-0 flex-col gap-1.5">
                <p className="text-xl leading-snug font-semibold tracking-tight wrap-break-word whitespace-pre-line">
                  {t("quote", { text: flag.body })}
                </p>
                <p className="text-muted-foreground text-base leading-snug">
                  {t("from", {
                    workout: flag.sessionTitle ?? t("untitled"),
                    day: dayWord(flag.localDate, today),
                    about: flag.wholeWorkout
                      ? t("wholeWorkout")
                      : (flag.subjectName ?? t("anExercise")),
                  })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className="h-11 rounded-full px-5 text-base font-semibold"
                  onClick={() =>
                    openFor({ id: flag.id, kind: "pain", body: flag.body, reply: null })
                  }
                >
                  {t("reply")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="bg-surface-raised h-11 rounded-full px-5 text-base font-semibold"
                  focusableWhenDisabled
                  disabled={busy === flag.id}
                  onClick={() => void acknowledge(flag.id)}
                >
                  {busy === flag.id ? t("acknowledging") : t("acknowledge")}
                </Button>
                {changeHref && (
                  <Link
                    href={changeHref}
                    className={buttonVariants({
                      variant: "ghost",
                      className: "h-11 rounded-full px-4 text-base font-semibold",
                    })}
                  >
                    {t("changeNext")}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {allHref && flags.length > 1 && (
        <Link
          href={allHref}
          className={buttonVariants({
            variant: "ghost",
            className: "h-11 self-start rounded-full px-4 text-base font-semibold",
          })}
        >
          {t("seeAll", { count: flags.length })}
        </Link>
      )}
      {failed && <ErrorNotice>{t("failed")}</ErrorNotice>}
      {sheet}
    </section>
  );
}
