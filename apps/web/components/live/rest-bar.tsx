"use client";

import { REST_EXTEND_SECONDS, restSecondsLeft } from "@formfuel/shared";
import { Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import type { RestTimer } from "@/lib/offline/db";
import { restOverAlert } from "@/lib/rest-alert";

/** An alert only when rest ends while live mode is open, not long after (a reload, a locked phone). */
const ALERT_WINDOW_MS = 10_000;
const RING_RADIUS = 20;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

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
 * The rest timer in live mode (PRD §9.1): a radial countdown in the bottom dock with an "Up next"
 * preview, +15 s and skip. At zero it fills the screen, so it's seen from a bench, and plays a
 * sound or vibrates where the platform allows (#6 spike). A tap anywhere closes it.
 */
export function RestBar({
  rest,
  nextUp,
  allDone = false,
  onExtend,
  onDone,
}: {
  rest: RestTimer;
  /** Short description of the upcoming set (e.g. "Set 3 · 80 kg × 8"), if any. */
  nextUp?: string | null;
  /** True when every set in the workout is already completed. */
  allDone?: boolean;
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
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);
  const subtitle = nextUp
    ? t("upNext", { summary: nextUp })
    : allDone
      ? t("allSetsDone")
      : t("upNextExercise");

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
            className="bg-primary text-primary-foreground hover:bg-primary fixed inset-0 z-40 h-auto flex-col gap-4 rounded-none p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center whitespace-normal focus-visible:ring-4 focus-visible:ring-inset"
          >
            <span
              aria-hidden="true"
              className="bg-primary-foreground/15 flex size-20 items-center justify-center rounded-full"
            >
              <Zap className="size-10" />
            </span>
            <span className="text-5xl font-bold tracking-tight">{t("restOverTitle")}</span>
            {nextUp && (
              <span className="bg-primary-foreground/15 rounded-full px-4 py-1.5 text-base font-semibold">
                {t("upNext", { summary: nextUp })}
              </span>
            )}
            <span className="text-base opacity-90">{t("restOverHint")}</span>
          </Button>,
          document.body,
        )
      ) : (
        <section
          aria-label={t("restLabel")}
          className="bg-surface border-primary/40 flex flex-col gap-2.5 rounded-2xl border-2 p-3 sm:flex-row sm:items-center"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="relative flex size-14 shrink-0 items-center justify-center">
              <svg className="size-14 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
                <circle
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  fill="none"
                  className="stroke-surface-raised"
                  strokeWidth="4"
                />
                <circle
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  fill="none"
                  className="stroke-primary transition-[stroke-dashoffset] duration-300 ease-linear"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <Zap className="text-primary absolute size-5" aria-hidden="true" />
            </div>

            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-primary text-sm font-semibold">{t("restRecovering")}</span>
              {/* The clock isn't read out every second; the start and the end are. */}
              <span className="text-5xl leading-none font-bold tabular-nums" aria-hidden="true">
                {restClock(left)}
              </span>
              <span className="text-muted-foreground mt-1 truncate text-sm">{subtitle}</span>
            </div>
          </div>

          <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
            <Button
              type="button"
              variant="outline"
              className="h-12 rounded-xl px-4 font-semibold"
              onClick={onExtend}
            >
              {t("restExtend", { seconds: REST_EXTEND_SECONDS })}
            </Button>
            <Button
              type="button"
              className="h-12 rounded-xl px-4 font-semibold"
              aria-label={t("restSkipLabel")}
              onClick={onDone}
            >
              {t("restSkip")}
            </Button>
          </div>
        </section>
      )}
    </>
  );
}
