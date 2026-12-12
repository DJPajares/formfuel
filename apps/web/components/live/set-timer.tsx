"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Check, Maximize2, Minimize2, Pause, Play, RotateCcw, Timer } from "lucide-react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SPRING_SNAPPY } from "@/lib/motion";
import { countdownBeep, restOverAlert, unlockAudio } from "@/lib/rest-alert";
import { cn } from "@/lib/utils";

/** Seconds to get into position before a timed set starts. Skippable. */
export const GET_READY_SECONDS = 5;
/** Beep on each of the last few seconds of the get-ready count and of the set itself. */
const BEEP_FROM_SECONDS = 3;
/** Sound only when a phase ends while the timer is on screen, not long after (a locked phone). */
const ALERT_WINDOW_MS = 2_000;
const RING_RADIUS = 45;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

type Phase =
  | { kind: "idle" }
  | { kind: "ready"; endsAt: number }
  | { kind: "running"; endsAt: number }
  | { kind: "paused"; leftMs: number }
  | { kind: "finished" };

interface TimerState {
  /** The set's duration this state belongs to; a stepper change starts over. */
  target: number;
  phase: Phase;
  /** Whether the full-screen view is showing (the timer keeps going when it's minimized). */
  open: boolean;
}

const IDLE: Phase = { kind: "idle" };

const padTwo = (n: number) => String(n).padStart(2, "0");

/** Formats countdown seconds as M:SS (or H:MM:SS) for the live set timer readout. */
function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return hours > 0 ? `${hours}:${padTwo(mins)}:${padTwo(secs)}` : `${mins}:${padTwo(secs)}`;
}

/**
 * Moves a phase on by the clock: the get-ready count hands over to the set at its exact end time
 * (not at the next tick), and the set finishes at its end time, so a locked phone never drifts.
 */
function advance(phase: Phase, targetMs: number, now: number): Phase {
  if (phase.kind === "ready" && now >= phase.endsAt) {
    return advance({ kind: "running", endsAt: phase.endsAt + targetMs }, targetMs, now);
  }
  if (phase.kind === "running" && now >= phase.endsAt) return { kind: "finished" };
  return phase;
}

const msLeft = (phase: Phase, now: number) =>
  phase.kind === "ready" || phase.kind === "running"
    ? Math.max(0, phase.endsAt - now)
    : phase.kind === "paused"
      ? phase.leftMs
      : 0;

/**
 * The timer for a timed set (planks, stretches, cardio intervals). Start opens it full screen
 * with a short, skippable get-ready count so the person can get into position, then the set's
 * countdown runs with a large progress ring, readable from a mat or a bike. It can be minimized
 * back into the set card and keeps running there. Times come from stored end timestamps.
 */
export function SetTimer({
  targetSeconds,
  exerciseName,
  setName,
  onLog,
}: {
  targetSeconds: number;
  exerciseName?: string;
  /** "Set 2", "Warm-up"... */
  setName: string;
  /** Logs this set (offered once time is up). */
  onLog: () => void;
}) {
  const t = useTranslations("Live");
  const reducedMotion = useReducedMotion();
  const [state, setState] = useState<TimerState>({
    target: targetSeconds,
    phase: IDLE,
    open: false,
  });
  // Only read while a phase is ticking, and every start sets it first.
  const [now, setNow] = useState(0);
  const lastBeep = useRef<number | null>(null);
  const mainAction = useRef<HTMLButtonElement>(null);

  // A changed duration starts over (the stepper is only reachable while minimized).
  const current = state.target === targetSeconds ? state : null;
  const phase = current?.phase ?? IDLE;
  const open = current?.open ?? false;
  const targetMs = Math.max(1, targetSeconds) * 1000;

  const ticking = phase.kind === "ready" || phase.kind === "running";
  const endsAt = ticking ? phase.endsAt : null;

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      const next = advance(phase, targetMs, time);
      const left = Math.ceil(msLeft(next, time) / 1000);
      if (next.kind !== phase.kind) {
        // A phase ends this moment, or long ago (back from a lock): only the first gets a sound.
        const readyEndedAt = phase.kind === "ready" ? phase.endsAt : null;
        const setEndsAt = phase.kind === "ready" ? endsAt + targetMs : endsAt;
        if (
          next.kind === "running" &&
          readyEndedAt !== null &&
          time - readyEndedAt < ALERT_WINDOW_MS
        ) {
          countdownBeep("go");
        }
        if (next.kind === "finished" && time - setEndsAt < ALERT_WINDOW_MS) restOverAlert();
        lastBeep.current = null;
        setState((prev) => ({ ...prev, target: targetSeconds, phase: next }));
        return;
      }
      if (left > 0 && left <= BEEP_FROM_SECONDS && lastBeep.current !== left) {
        // No 3-2-1 over a set this short: it would beep the whole time.
        if (next.kind === "ready" || targetSeconds > BEEP_FROM_SECONDS * 2) countdownBeep("tick");
        lastBeep.current = left;
      }
    };
    tick();
    const interval = window.setInterval(tick, 100);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
    // `phase` changes identity only with a new phase, which is when the clock should restart.
  }, [endsAt, phase, targetMs, targetSeconds]);

  const update = (next: Partial<Omit<TimerState, "target">>) =>
    setState({ target: targetSeconds, phase, open, ...next });

  function start() {
    // A tap, so the browser lets the countdown beeps play.
    unlockAudio();
    const time = Date.now();
    setNow(time);
    lastBeep.current = null;
    update({ phase: { kind: "ready", endsAt: time + GET_READY_SECONDS * 1000 }, open: true });
  }

  function skipCountdown() {
    const time = Date.now();
    setNow(time);
    lastBeep.current = null;
    countdownBeep("go");
    update({ phase: { kind: "running", endsAt: time + targetMs } });
  }

  function pause() {
    if (phase.kind !== "running") return;
    const left = Math.max(0, phase.endsAt - Date.now());
    update({ phase: left > 0 ? { kind: "paused", leftMs: left } : { kind: "finished" } });
  }

  function resume() {
    if (phase.kind !== "paused") return;
    unlockAudio();
    const time = Date.now();
    setNow(time);
    lastBeep.current = null;
    update({ phase: { kind: "running", endsAt: time + phase.leftMs } });
  }

  function reset() {
    lastBeep.current = null;
    update({ phase: IDLE, open: false });
  }

  const left = msLeft(phase, now);
  const secondsLeft =
    phase.kind === "idle" ? targetSeconds : phase.kind === "finished" ? 0 : Math.ceil(left / 1000);
  const fraction =
    phase.kind === "ready"
      ? left / (GET_READY_SECONDS * 1000)
      : phase.kind === "running" || phase.kind === "paused"
        ? left / targetMs
        : 1;
  const finished = phase.kind === "finished";
  const inlineReadout =
    phase.kind === "ready"
      ? t("setTimerGetReadyShort", { seconds: secondsLeft })
      : finished
        ? t("setTimerDone")
        : formatCountdown(secondsLeft);

  const kicker =
    phase.kind === "ready"
      ? t("setTimerGetReady")
      : phase.kind === "paused"
        ? t("setTimerPaused")
        : finished
          ? t("setTimerDone")
          : t("setTimerGo");
  // Read out on each phase change, not every second.
  const announce =
    phase.kind === "ready"
      ? t("setTimerGetReadyAnnounce", { seconds: GET_READY_SECONDS })
      : phase.kind === "running"
        ? t("setTimerGo")
        : phase.kind === "paused"
          ? t("setTimerPaused")
          : finished
            ? t("setTimerDone")
            : "";

  return (
    <>
      <div
        className={cn(
          "bg-surface-raised/60 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5",
          finished && "border-success/60 bg-success/10",
        )}
      >
        <div className="flex items-center gap-2.5">
          <Timer
            className={cn("size-5 shrink-0", finished ? "text-success" : "text-primary")}
            aria-hidden="true"
          />
          <span
            className={cn(
              "text-2xl leading-none font-bold tabular-nums",
              finished && "text-success",
              phase.kind === "ready" && "text-lg",
            )}
          >
            {inlineReadout}
          </span>
          {!open && (
            <span className="sr-only" aria-live="polite">
              {announce}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {phase.kind !== "idle" && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="bg-surface size-12 rounded-xl"
              aria-label={t("setTimerReset")}
              onClick={reset}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
            </Button>
          )}
          {phase.kind === "idle" ? (
            <Button
              type="button"
              variant="secondary"
              className="h-12 gap-1.5 rounded-xl px-4 font-semibold"
              onClick={start}
            >
              <Play className="size-4" aria-hidden="true" />
              {t("setTimerStart")}
            </Button>
          ) : finished ? null : (
            <Button
              type="button"
              variant="secondary"
              className="h-12 gap-1.5 rounded-xl px-4 font-semibold"
              aria-label={t("setTimerFullScreenLabel")}
              onClick={() => update({ open: true })}
            >
              <Maximize2 className="size-4" aria-hidden="true" />
              {t("setTimerFullScreen")}
            </Button>
          )}
        </div>
      </div>

      <DialogPrimitive.Root open={open} onOpenChange={(next) => update({ open: next })}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Popup
            initialFocus={mainAction}
            className="bg-background text-foreground data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 fixed inset-0 z-50 flex flex-col overflow-y-auto pt-[calc(1rem+env(safe-area-inset-top))] pr-[calc(1rem+env(safe-area-inset-right))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] duration-150 outline-none"
          >
            <div className="flex items-center justify-between gap-3">
              <DialogPrimitive.Title className="min-w-0 truncate text-base font-semibold sm:text-lg">
                {exerciseName
                  ? t("setSummary", { name: exerciseName, prescription: setName })
                  : setName}
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-12 shrink-0 rounded-xl"
                  />
                }
              >
                <Minimize2 className="size-5" aria-hidden="true" />
                <span className="sr-only">{t("setTimerMinimize")}</span>
              </DialogPrimitive.Close>
            </div>

            <p className="sr-only" aria-live="assertive">
              {announce}
            </p>

            <div className="my-auto flex flex-col items-center gap-4 py-4 sm:gap-6">
              <span
                className={cn(
                  "text-sm font-bold tracking-widest uppercase sm:text-base",
                  phase.kind === "ready" && "text-muted-foreground",
                  phase.kind === "running" && "text-primary",
                  phase.kind === "paused" && "text-muted-foreground",
                  finished && "text-success",
                )}
              >
                {kicker}
              </span>

              {/* The ring is sized by the shorter side, so it fits a phone held either way. */}
              <div className="@container relative aspect-square w-[min(80vw,52dvh,28rem)]">
                <svg className="size-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                  <circle
                    cx="50"
                    cy="50"
                    r={RING_RADIUS}
                    fill="none"
                    className="stroke-surface-raised"
                    strokeWidth="5"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r={RING_RADIUS}
                    fill="none"
                    className={cn(
                      phase.kind === "ready" && "stroke-foreground/70",
                      (phase.kind === "running" || phase.kind === "idle") && "stroke-primary",
                      phase.kind === "paused" && "stroke-muted-foreground",
                      finished && "stroke-success",
                      reducedMotion === false &&
                        "transition-[stroke-dashoffset] duration-100 ease-linear",
                    )}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={RING_CIRCUMFERENCE * (1 - fraction)}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  {phase.kind === "ready" ? (
                    <m.span
                      key={secondsLeft}
                      initial={reducedMotion === false ? { opacity: 0, scale: 0.7 } : false}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={SPRING_SNAPPY}
                      className="text-[42cqw] leading-none font-extrabold tabular-nums"
                    >
                      {secondsLeft}
                    </m.span>
                  ) : finished ? (
                    <Check
                      className="text-success size-[36cqw]"
                      strokeWidth={2.5}
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      className={cn(
                        "leading-none font-extrabold tracking-tight tabular-nums",
                        secondsLeft >= 3600 ? "text-[16cqw]" : "text-[24cqw]",
                        phase.kind === "paused" && "text-muted-foreground",
                      )}
                    >
                      {formatCountdown(secondsLeft)}
                    </span>
                  )}
                  {phase.kind === "ready" && (
                    <span className="text-muted-foreground mt-[3cqw] text-[max(0.875rem,5cqw)] font-medium">
                      {t("setTimerGetReadyHint")}
                    </span>
                  )}
                  {(phase.kind === "running" || phase.kind === "paused") && (
                    <span className="text-muted-foreground mt-[3cqw] text-[max(0.875rem,5cqw)] font-medium tabular-nums">
                      {t("setTimerOf", { total: formatCountdown(targetSeconds) })}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="mx-auto grid w-full max-w-md grid-cols-[auto_1fr] gap-2">
              {phase.kind === "ready" && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-14 rounded-2xl px-5 text-base font-semibold"
                    onClick={reset}
                  >
                    {t("setTimerCancel")}
                  </Button>
                  <Button
                    ref={mainAction}
                    type="button"
                    className="h-14 gap-2 rounded-2xl text-base font-semibold"
                    onClick={skipCountdown}
                  >
                    <Play className="size-5 fill-current" aria-hidden="true" />
                    {t("setTimerSkipCountdown")}
                  </Button>
                </>
              )}
              {(phase.kind === "running" || phase.kind === "paused") && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-14 rounded-2xl"
                    aria-label={t("setTimerReset")}
                    onClick={reset}
                  >
                    <RotateCcw className="size-5" aria-hidden="true" />
                  </Button>
                  <Button
                    ref={mainAction}
                    type="button"
                    variant={phase.kind === "paused" ? "default" : "secondary"}
                    className="h-14 gap-2 rounded-2xl text-base font-semibold"
                    onClick={phase.kind === "paused" ? resume : pause}
                  >
                    {phase.kind === "paused" ? (
                      <Play className="size-5 fill-current" aria-hidden="true" />
                    ) : (
                      <Pause className="size-5 fill-current" aria-hidden="true" />
                    )}
                    {phase.kind === "paused" ? t("setTimerResume") : t("setTimerPause")}
                  </Button>
                </>
              )}
              {finished && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-14 rounded-2xl"
                    aria-label={t("setTimerRestart")}
                    onClick={start}
                  >
                    <RotateCcw className="size-5" aria-hidden="true" />
                  </Button>
                  <Button
                    ref={mainAction}
                    type="button"
                    className="h-14 gap-2 rounded-2xl text-base font-semibold"
                    onClick={onLog}
                  >
                    <Check className="size-5" aria-hidden="true" />
                    {t("setTimerLog", { name: setName })}
                  </Button>
                </>
              )}
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
