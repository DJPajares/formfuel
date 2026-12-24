"use client";

import { REST_EXTEND_SECONDS, restSecondsLeft } from "@formfuel/shared";
import { Bell, Zap } from "lucide-react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { SPRING_SNAPPY } from "@/lib/motion";
import type { RestTimer } from "@/lib/offline/db";
import { restOverAlert } from "@/lib/rest-alert";
import {
  canOfferRestNotifications,
  requestRestNotifications,
  scheduleRestNotification,
} from "@/lib/rest-notify";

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

/** Details of the next set to perform, shown in the rest bar and fullscreen reminder. */
export interface RestNextSet {
  exerciseName: string;
  setLabel: string;
  prescription: string;
  rir?: string | null;
  summary: string;
}

/**
 * The rest timer in live mode (PRD §9.1): a radial countdown in the bottom dock with an "Up next"
 * preview, +15 s and skip. At zero it fills the screen, so it's seen from a bench, and plays a
 * sound or vibrates where the platform allows (#6 spike). A tap anywhere closes it.
 */
export function RestBar({
  sessionId,
  rest,
  nextSet,
  allDone = false,
  onExtend,
  onDone,
  onOver,
}: {
  sessionId: string;
  rest: RestTimer;
  /** Upcoming exercise and set details, if any remain. */
  nextSet?: RestNextSet | null;
  /** True when every set in the workout is already completed. */
  allDone?: boolean;
  onExtend: () => void;
  onDone: () => void;
  /** Called when rest runs out and the full-screen alarm shows, so open menus can close. */
  onOver?: () => void;
}) {
  const t = useTranslations("Live");
  const reducedMotion = useReducedMotion();
  const now = useNow(rest.endsAt);
  const left = restSecondsLeft(rest.endsAt, now);
  const over = left === 0;

  const alerted = useRef<number | null>(null);
  useEffect(() => {
    if (!over || alerted.current === rest.endsAt) return;
    alerted.current = rest.endsAt;
    if (Date.now() - rest.endsAt < ALERT_WINDOW_MS) restOverAlert();
  }, [over, rest.endsAt]);

  // A system notification for when rest ends off screen (lib/rest-notify.ts), set again when more
  // time is added or the next set changes. Never cancelled here: leaving the page keeps it.
  const notifyTitle = rest.active ? t("restOverKickerActive") : t("restOverKicker");
  const notifyBody = nextSet
    ? t("upNext", { summary: nextSet.summary })
    : allDone
      ? t("allSetsDone")
      : t("upNextExercise");
  // Kept for the offer below, which sets it up as soon as notifications are allowed.
  const scheduleLatest = useRef<() => void>(() => {});
  useEffect(() => {
    const schedule = () => {
      if (Date.now() >= rest.endsAt) return;
      scheduleRestNotification({
        sessionId,
        endsAt: rest.endsAt,
        title: notifyTitle,
        body: notifyBody,
        url: window.location.pathname + window.location.search,
      });
    };
    scheduleLatest.current = schedule;
    schedule();
  }, [sessionId, rest.endsAt, notifyTitle, notifyBody]);

  // "Notify me" shows while the device hasn't answered; its tap brings the browser's prompt.
  // The bar only renders on the device (the rest lives in IndexedDB), so this reads it directly.
  const [canOffer, setCanOffer] = useState(canOfferRestNotifications);
  const allowNotifications = () => {
    void requestRestNotifications().then((granted) => {
      setCanOffer(canOfferRestNotifications());
      if (granted) scheduleLatest.current();
    });
  };

  // The overlay covers everything, so it takes focus: Enter or Space then closes it, never an
  // Undo button hidden underneath.
  const overlay = useRef<HTMLButtonElement>(null);
  const notifyOver = useEffectEvent(() => onOver?.());
  useEffect(() => {
    if (!over) return;
    overlay.current?.focus();
    notifyOver();
  }, [over]);

  const progress = rest.seconds > 0 ? Math.min(1, left / rest.seconds) : 0;
  // Past one full turn, so the ring empties clockwise from the top.
  const dashOffset = RING_CIRCUMFERENCE * (1 + progress);
  const subtitle = nextSet
    ? t("upNext", { summary: nextSet.summary })
    : allDone
      ? t("allSetsDone")
      : t("upNextExercise");
  const announce = over
    ? nextSet
      ? t("restOverAnnounceNext", {
          exercise: nextSet.exerciseName,
          set: nextSet.setLabel,
          prescription: nextSet.prescription,
        })
      : allDone
        ? t("allSetsDone")
        : t("restOverAnnounce")
    : "";

  return (
    <>
      {/* Mounted with the bar, so the end of rest is read out when it changes. */}
      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>
      {over ? (
        // Portalled: the bottom bar's backdrop blur would otherwise trap a fixed overlay inside it.
        createPortal(
          <m.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={SPRING_SNAPPY}
            className="fixed inset-0 z-40"
          >
            <Button
              ref={overlay}
              type="button"
              onClick={onDone}
              className="bg-energy text-energy-foreground hover:bg-energy focus-visible:ring-energy-foreground size-full h-full flex-col items-center justify-start overflow-y-auto rounded-none pt-[calc(1.5rem+env(safe-area-inset-top))] pr-[calc(1.5rem+env(safe-area-inset-right))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] pl-[calc(1.5rem+env(safe-area-inset-left))] text-center whitespace-normal focus-visible:ring-4 focus-visible:ring-inset active:translate-y-0"
            >
              <span className="my-auto flex w-full max-w-sm flex-col items-center gap-6">
                <span className="flex flex-col items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="relative flex size-20 items-center justify-center"
                  >
                    {reducedMotion === false && (
                      <m.span
                        className="bg-energy-foreground/20 absolute inset-0 rounded-full"
                        animate={{ scale: [1, 1.28, 1], opacity: [0.35, 0.7, 0.35] }}
                        transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                      />
                    )}
                    <span className="bg-energy-foreground/15 relative flex size-16 items-center justify-center rounded-full">
                      <Zap className="size-8" />
                    </span>
                  </span>
                  <span className="text-sm font-bold tracking-widest uppercase opacity-90">
                    {rest.active ? t("restOverKickerActive") : t("restOverKicker")}
                  </span>
                </span>

                {nextSet ? (
                  <span className="flex w-full flex-col items-center gap-4">
                    <span className="max-w-full text-3xl leading-tight font-extrabold tracking-tight wrap-break-word sm:text-4xl">
                      {nextSet.exerciseName}
                    </span>
                    <span className="bg-energy-foreground/12 border-energy-foreground/20 flex w-full flex-col items-center gap-1 rounded-3xl border px-6 py-4">
                      <span className="text-sm font-semibold">
                        {nextSet.rir
                          ? t("restOverMeta", { set: nextSet.setLabel, rir: nextSet.rir })
                          : nextSet.setLabel}
                      </span>
                      <span className="text-3xl leading-tight font-extrabold tracking-tight tabular-nums sm:text-4xl">
                        {nextSet.prescription}
                      </span>
                    </span>
                  </span>
                ) : (
                  <span className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                    {allDone ? t("allSetsDone") : t("restOverTitle")}
                  </span>
                )}

                <span className="bg-energy-foreground/15 mt-2 rounded-full px-5 py-2.5 text-sm font-semibold">
                  {t("restOverTap")}
                </span>
              </span>
            </Button>
          </m.div>,
          document.body,
        )
      ) : (
        <m.section
          aria-label={t("restLabel")}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING_SNAPPY}
          className="bg-surface border-energy/40 relative flex flex-col gap-2.5 rounded-2xl border-2 p-3 sm:flex-row sm:items-center"
        >
          {/* Crisp pulsing border & glow while resting between sets */}
          {reducedMotion === false && (
            <m.span
              aria-hidden="true"
              className="border-energy/70 pointer-events-none absolute -inset-[2px] rounded-2xl border-2"
              style={{
                boxShadow: "0 0 22px -2px color-mix(in oklch, var(--energy) 38%, transparent)",
              }}
              animate={{ opacity: [0.2, 0.9, 0.2] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            />
          )}
          <div className="relative flex min-w-0 flex-1 items-center gap-3">
            <div className="relative flex size-14 shrink-0 items-center justify-center">
              {reducedMotion === false && (
                <m.span
                  aria-hidden="true"
                  className="bg-energy/25 pointer-events-none absolute inset-0 rounded-full"
                  animate={{ scale: [0.94, 1.2, 0.94], opacity: [0.2, 0.65, 0.2] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                />
              )}
              <svg className="relative size-14 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
                <circle
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  fill="none"
                  className="stroke-surface-raised"
                  strokeWidth="4"
                />
                <m.circle
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  fill="none"
                  className="stroke-energy-ink"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  initial={false}
                  animate={{ strokeDashoffset: dashOffset }}
                  transition={
                    reducedMotion !== false ? { duration: 0 } : { duration: 0.25, ease: "linear" }
                  }
                />
              </svg>
              <Zap className="text-energy-ink absolute size-5" aria-hidden="true" />
            </div>

            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-energy-ink text-sm font-semibold">
                {rest.active ? t("restActive") : t("restRecovering")}
              </span>
              {/* The clock isn't read out every second; the start and the end are. */}
              <span className="text-5xl leading-none font-bold tabular-nums" aria-hidden="true">
                {restClock(left)}
              </span>
              <span className="text-muted-foreground mt-1 truncate text-sm">{subtitle}</span>
            </div>
          </div>

          <div className="relative grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
            {canOffer && (
              <Button
                type="button"
                variant="ghost"
                className="col-span-2 h-12 rounded-xl px-4 font-semibold"
                aria-label={t("restNotifyLabel")}
                onClick={allowNotifications}
              >
                <Bell aria-hidden="true" />
                {t("restNotify")}
              </Button>
            )}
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
        </m.section>
      )}
    </>
  );
}
