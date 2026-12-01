"use client";

import { TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

interface PainFlag {
  id: string;
  body: string;
  createdAt: string;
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
  onAcknowledged,
}: {
  clientId: string;
  /** After each acknowledgement, with the flag's id. */
  onAcknowledged: (noteId: string) => void;
}) {
  const t = useTranslations("PainFlags");
  const format = useFormatter();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [flags, setFlags] = useState<PainFlag[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    let active = true;
    void fetchFlags(clientId).then((next) => {
      if (active) setFlags(next);
    });
    return () => {
      active = false;
    };
  }, [clientId]);

  async function acknowledge(noteId: string) {
    setBusy(noteId);
    setFailed(false);
    try {
      const res = await api.clients[":clientId"].notes[":noteId"].acknowledge.$post({
        param: { clientId, noteId },
      });
      // 404: already gone (removed by the client); either way it's no longer open.
      if (!res.ok && res.status !== 404) throw new Error("acknowledge_failed");
      const left = (flags ?? []).filter((flag) => flag.id !== noteId);
      setFlags(left);
      setStatus(t("acknowledgedStatus", { count: left.length }));
      onAcknowledged(noteId);
      // The pressed button is gone: keep keyboard focus in this section.
      heading.current?.focus();
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  // A failed load shows nothing here: the client list still counts the flags.
  if (!flags || (flags.length === 0 && !status)) return null;

  const date = (localDate: string) =>
    format.dateTime(new Date(`${localDate}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <h3
        id={`${id}-title`}
        ref={heading}
        tabIndex={-1}
        className="flex items-center gap-2 text-base font-semibold outline-none"
      >
        <TriangleAlert className="text-danger size-5" aria-hidden="true" />
        {t("heading", { count: flags.length })}
      </h3>
      <p aria-live="polite" className="text-muted-foreground text-sm empty:hidden">
        {status}
      </p>
      {flags.length > 0 && (
        <ul className="flex flex-col gap-2">
          {flags.map((flag) => (
            <li
              key={flag.id}
              className="bg-surface border-danger flex flex-col gap-3 rounded-lg border p-4 md:flex-row md:items-start"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="text-muted-foreground text-sm">
                  {t("context", {
                    date: date(flag.localDate),
                    workout: flag.sessionTitle ?? t("untitled"),
                    about: flag.subjectName ?? t("wholeWorkout"),
                  })}
                </p>
                <p className="text-base break-words whitespace-pre-line md:text-sm">{flag.body}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-11 shrink-0 md:px-4"
                focusableWhenDisabled
                disabled={busy === flag.id}
                onClick={() => void acknowledge(flag.id)}
              >
                {busy === flag.id ? t("acknowledging") : t("acknowledge")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {failed && <ErrorNotice>{t("failed")}</ErrorNotice>}
    </section>
  );
}
