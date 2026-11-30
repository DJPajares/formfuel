"use client";

import { REST_EXTEND_SECONDS, restSecondsLeft } from "@formfuel/shared";
import { Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import type { RestTimer } from "@/lib/offline/db";
import { restOverAlert } from "@/lib/rest-alert";

/** An alert only when rest ends while live mode is open, not long after (a reload, a locked phone). */
const ALERT_WINDOW_MS = 10_000;

/** "1:30" for 90 seconds. */
export const restClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * The current time, ticking until `endsAt`, and at once when the page shows again (after a lock).
 * Nothing ticks once rest is over.
 */
function useNow(endsAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => tick(), 250);
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= endsAt) window.clearInterval(id);
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [endsAt]);
  return now;
}

/**
 * The rest timer in live mode (PRD §9.1): a countdown from the stored end time in the bottom bar,
 * with +15 s and skip. At zero it fills the screen, so it's seen from a bench, and plays a sound or
 * vibrates where the platform allows (#6 spike). A tap anywhere closes it.
 */
export function RestBar({
  rest,
  onExtend,
  onDone,
}: {
  rest: RestTimer;
  onExtend: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("Live");
  const now = useNow(rest.endsAt);
  const left = restSecondsLeft(rest.endsAt, now);
  const over = left === 0;

  const alerted = useRef<number | null>(null);
  useEffect(() => {
    if (!over || alerted.current === rest.endsAt) return;
    alerted.current = rest.endsAt;
    if (Date.now() - rest.endsAt < ALERT_WINDOW_MS) restOverAlert();
  }, [over, rest.endsAt]);

  // The overlay covers everything, so it takes focus: Enter or Space then closes it, never an
  // Undo button hidden underneath.
  const overlay = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (over) overlay.current?.focus();
  }, [over]);

  const progress = rest.seconds > 0 ? Math.min(1, left / rest.seconds) : 0;

  return (
    <>
      {/* Mounted with the bar, so the end of rest is read out when it changes. */}
      <p className="sr-only" aria-live="assertive">
        {over ? t("restOverAnnounce") : ""}
      </p>
      {over ? (
        // Portalled: the bottom bar's backdrop blur would otherwise trap a fixed overlay inside it.
        createPortal(
          <Button
            ref={overlay}
            type="button"
            onClick={onDone}
            className="bg-primary hover:bg-primary fixed inset-0 z-40 h-auto flex-col gap-4 rounded-none p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center whitespace-normal focus-visible:ring-4 focus-visible:ring-inset"
          >
            <Timer className="size-14" aria-hidden="true" />
            <span className="text-5xl font-semibold tracking-tight">{t("restOverTitle")}</span>
            <span className="text-lg">{t("restOverHint")}</span>
          </Button>,
          document.body,
        )
      ) : (
        <section
          aria-label={t("restLabel")}
          className="bg-surface flex flex-col gap-2 rounded-xl border p-3"
        >
          <div className="flex items-center gap-3">
            <Timer className="size-6 shrink-0" aria-hidden="true" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium">{t("rest")}</span>
              {/* The clock isn't read out every second; the start and the end are. */}
              <span className="text-5xl leading-none font-semibold tabular-nums" aria-hidden="true">
                {restClock(left)}
              </span>
            </div>
            <Button type="button" variant="outline" className="h-12 px-4" onClick={onExtend}>
              {t("restExtend", { seconds: REST_EXTEND_SECONDS })}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-12 px-4"
              aria-label={t("restSkipLabel")}
              onClick={onDone}
            >
              {t("restSkip")}
            </Button>
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full" aria-hidden="true">
            <div
              className="bg-primary h-full rounded-full"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </section>
      )}
    </>
  );
}
