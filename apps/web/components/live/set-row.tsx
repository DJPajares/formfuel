"use client";

import {
  formatDuration,
  formatRepRange,
  type LoadBasis,
  type LoadUnit,
  restSecondsLeft,
  SET_LIMITS,
  type SetType,
  type SetValues,
  stepDurationSeconds,
  stepLoadKg,
  toDisplayLoad,
  type TrackingMode,
} from "@formfuel/shared";
import { Check, Minus, Pause, Play, Plus, RotateCcw, Timer, TrendingUp } from "lucide-react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatLoad } from "@/lib/format";
import { SPRING_POP, SPRING_SNAPPY } from "@/lib/motion";
import type { PlannedSet } from "@/lib/offline/workout";
import { cn } from "@/lib/utils";

/** Whether a working set improves on the last logged set at this position (heavier or more reps). */
function isUpFromLast(
  mode: TrackingMode,
  setType: SetType,
  values: SetValues,
  previous?: SetValues | null,
): boolean {
  if (mode === "duration" || setType !== "working" || !previous) return false;
  if (mode === "reps") return values.reps > previous.reps;
  const loadHigher = values.loadKg > previous.loadKg + 0.01 && values.reps >= previous.reps;
  const repsHigher = values.loadKg >= previous.loadKg - 0.01 && values.reps > previous.reps;
  return loadHigher || repsHigher;
}

function setTypeStyles(setType: SetType) {
  if (setType === "warmup") {
    return {
      dot: "bg-set-warmup",
      pill: "bg-surface border border-set-warmup/50 text-set-warmup",
      text: "text-set-warmup",
    };
  }
  if (setType === "drop") {
    return {
      dot: "bg-set-drop",
      pill: "bg-surface border border-set-drop/50 text-set-drop",
      text: "text-set-drop",
    };
  }
  return {
    dot: "bg-set-working",
    pill: "bg-surface border border-set-working/50 text-set-working",
    text: "text-set-working",
  };
}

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
 * Timestamp-based countdown timer for timed sets (stretches, planks, cardio intervals).
 * Computes remaining time from `endsAt - Date.now()` so locking the phone never drifts.
 */
function SetCountdownTimer({ targetSeconds }: { targetSeconds: number }) {
  const t = useTranslations("Live");
  const [timerState, setTimerState] = useState<{
    target: number;
    endsAt: number | null;
    pausedLeftMs: number | null;
    finished: boolean;
  }>({ target: targetSeconds, endsAt: null, pausedLeftMs: null, finished: false });
  const [now, setNow] = useState(() => Date.now());

  const active = timerState.target === targetSeconds;
  const endsAt = active ? timerState.endsAt : null;
  const pausedLeftMs = active ? timerState.pausedLeftMs : null;
  const finished = active ? timerState.finished : false;

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= endsAt) {
        setTimerState({
          target: targetSeconds,
          endsAt: null,
          pausedLeftMs: null,
          finished: true,
        });
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate(150);
        }
      }
    };
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [endsAt, targetSeconds]);

  const running = endsAt !== null;
  const paused = !running && pausedLeftMs !== null;
  const secondsLeft = running
    ? restSecondsLeft(endsAt, now)
    : paused
      ? Math.ceil(pausedLeftMs / 1000)
      : finished
        ? 0
        : targetSeconds;

  function startOrResume() {
    const durationMs = paused ? pausedLeftMs : Math.max(1, targetSeconds) * 1000;
    const current = Date.now();
    setNow(current);
    setTimerState({
      target: targetSeconds,
      endsAt: current + durationMs,
      pausedLeftMs: null,
      finished: false,
    });
  }

  function pause() {
    if (endsAt === null) return;
    const left = Math.max(0, endsAt - Date.now());
    setTimerState({
      target: targetSeconds,
      endsAt: null,
      pausedLeftMs: left > 0 ? left : null,
      finished: false,
    });
  }

  function reset() {
    setTimerState({ target: targetSeconds, endsAt: null, pausedLeftMs: null, finished: false });
  }

  return (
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
          className={cn("text-2xl leading-none font-bold tabular-nums", finished && "text-success")}
        >
          {finished ? t("setTimerDone") : formatCountdown(secondsLeft)}
        </span>
        <span className="sr-only" aria-live="polite">
          {finished ? t("setTimerDone") : ""}
        </span>
      </div>
      <div className="flex items-center gap-2">
        {(running || paused || finished) && (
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
        {running ? (
          <Button
            type="button"
            variant="outline"
            className="bg-surface h-12 gap-1.5 rounded-xl px-4 font-semibold"
            onClick={pause}
          >
            <Pause className="size-4" aria-hidden="true" />
            {t("setTimerPause")}
          </Button>
        ) : (
          <Button
            type="button"
            variant={finished ? "outline" : "secondary"}
            className="h-12 gap-1.5 rounded-xl px-4 font-semibold"
            onClick={startOrResume}
          >
            <Play className="size-4" aria-hidden="true" />
            {paused ? t("setTimerResume") : t("setTimerStart")}
          </Button>
        )}
      </div>
    </div>
  );
}

/** One tactile stepper pod: label, oversized tabular readout, and 48 px minus/plus controls. */
function StepperPod({
  heading,
  label,
  value,
  onStep,
  canDecrease,
  canIncrease,
}: {
  heading: string;
  label: string;
  value: string;
  onStep: (direction: 1 | -1) => void;
  canDecrease: boolean;
  canIncrease: boolean;
}) {
  const t = useTranslations("Live");
  return (
    <fieldset className="bg-surface-raised/60 m-0 flex min-w-0 flex-col items-center gap-2 rounded-xl border p-2.5">
      <legend className="sr-only">{label}</legend>
      <span className="text-muted-foreground text-center text-sm font-medium">{heading}</span>
      <output
        aria-live="polite"
        className="text-[2rem] leading-none font-bold tracking-tight tabular-nums"
      >
        {value}
      </output>
      <div className="grid w-full grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          className="bg-surface h-12 w-full rounded-xl"
          aria-label={t("decrease", { label })}
          disabled={!canDecrease}
          onClick={() => onStep(-1)}
        >
          <Minus className="size-5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          className="bg-surface h-12 w-full rounded-xl"
          aria-label={t("increase", { label })}
          disabled={!canIncrease}
          onClick={() => onStep(1)}
        >
          <Plus className="size-5" aria-hidden="true" />
        </Button>
      </div>
    </fieldset>
  );
}

/**
 * A planned set in live mode with three progressive-disclosure states:
 * - Active spotlight: oversized tactile steppers (adapted to tracking mode) and countdown timer for timed sets.
 * - Completed pill: compact trophy row with logged values; tap to expand and edit or undo.
 * - Upcoming pill: quiet preview row; tap to jump ahead or pre-edit.
 */
export function SetRow({
  id,
  number,
  planned,
  mode,
  values,
  previous,
  done,
  active,
  note,
  unit,
  loadBasis = "default",
  onSelect,
  onChange,
  onToggle,
}: {
  id?: string;
  /** The set's label number among working and drop sets; null for a warm-up. */
  number: number | null;
  planned: PlannedSet;
  mode: TrackingMode;
  values: SetValues;
  /** Last logged values for this exercise and set position, if any. */
  previous?: SetValues | null;
  done: boolean;
  /** Whether this set is currently spotlighted with open steppers. */
  active: boolean;
  /** A line under the target, such as the exercise a set was done as before a swap. */
  note?: string | null;
  unit: LoadUnit;
  /** How load is read off the exercise's equipment (PRD §9.1). */
  loadBasis?: LoadBasis;
  onSelect: () => void;
  onChange: (values: SetValues) => void;
  onToggle: () => void;
}) {
  const t = useTranslations("Live");
  const format = useFormatter();
  const reducedMotion = useReducedMotion();

  const name =
    planned.setType === "warmup"
      ? t("warmup")
      : planned.setType === "drop"
        ? t("dropSet", { number: number ?? 0 })
        : t("setNumber", { number: number ?? 0 });

  // Warm-up and drop set names already state their type; working sets pair the dot with "Working".
  const extraTypeLabel =
    mode === "reps_load" && planned.setType === "working" ? t("workingLabel") : null;
  const styles = setTypeStyles(planned.setType);
  const formattedLoad = formatLoad(format, values.loadKg, unit);
  const durationSeconds = values.durationSeconds ?? planned.targetDurationSeconds ?? 30;
  const formattedDuration = formatDuration(durationSeconds);
  const upFromLast = isUpFromLast(mode, planned.setType, values, previous);

  const summaryReadout =
    mode === "duration"
      ? formattedDuration
      : mode === "reps"
        ? t("prRepsValue", { reps: values.reps })
        : t("prSet", { load: formattedLoad, reps: values.reps });

  const editAriaLabel =
    mode === "duration"
      ? t("editSetLabelDuration", { name, duration: formattedDuration })
      : mode === "reps"
        ? t("editSetLabelReps", { name, reps: values.reps })
        : t("editSetLabel", { name, load: formattedLoad, reps: values.reps });

  const upcomingAriaLabel =
    mode === "duration"
      ? t("upcomingSetLabelDuration", { name, duration: formattedDuration })
      : mode === "reps"
        ? t("upcomingSetLabelReps", { name, reps: values.reps })
        : t("upcomingSetLabel", { name, load: formattedLoad, reps: values.reps });

  const targetReadout =
    mode === "duration"
      ? t("targetDuration", { duration: formatDuration(planned.targetDurationSeconds ?? 30) })
      : t("targetReps", { reps: formatRepRange(planned.repMin, planned.repMax) });

  // Collapsed completed pill
  if (done && !active) {
    return (
      <m.li
        key="done"
        id={id}
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING_SNAPPY}
      >
        <Button
          type="button"
          variant="ghost"
          aria-label={editAriaLabel}
          className="bg-surface hover:bg-surface-raised/70 h-auto min-h-14 w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 font-normal"
          onClick={onSelect}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <m.span
              aria-hidden="true"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING_POP}
              className="bg-surface border-success/50 text-success flex size-7 shrink-0 items-center justify-center rounded-full border"
            >
              <Check className="size-4" strokeWidth={2.75} />
            </m.span>
            <span className="flex min-w-0 flex-col items-start text-left">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{name}</span>
                {extraTypeLabel && (
                  <span className={cn("text-sm font-medium", styles.text)}>{extraTypeLabel}</span>
                )}
              </span>
              {note && (
                <span className="text-muted-foreground max-w-full truncate text-sm">{note}</span>
              )}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {upFromLast && (
              <span className="bg-surface border-success/50 text-success inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm font-semibold">
                <TrendingUp className="size-3.5" aria-hidden="true" />
                {t("upBadge")}
              </span>
            )}
            <span className="text-sm font-semibold tabular-nums">{summaryReadout}</span>
          </span>
        </Button>
      </m.li>
    );
  }

  // Collapsed upcoming preview pill
  if (!done && !active) {
    return (
      <li id={id}>
        <Button
          type="button"
          variant="ghost"
          aria-label={upcomingAriaLabel}
          className="bg-surface/60 hover:bg-surface h-auto min-h-12 w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 font-normal"
          onClick={onSelect}
        >
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", styles.dot)} />
            <span className="text-sm font-semibold">{name}</span>
            {extraTypeLabel && (
              <span className={cn("text-sm font-medium", styles.text)}>{extraTypeLabel}</span>
            )}
            <span className="text-muted-foreground text-sm">{targetReadout}</span>
          </span>
          <span className="text-muted-foreground shrink-0 text-sm font-medium tabular-nums">
            {summaryReadout}
          </span>
        </Button>
      </li>
    );
  }

  // Spotlight active set card
  const prevSummary =
    previous && mode !== "duration"
      ? (() => {
          if (mode === "reps") {
            const repDiff = values.reps - previous.reps;
            if (repDiff !== 0) {
              return repDiff > 0
                ? t("vsLastRepsPlus", { reps: repDiff })
                : t("vsLastRepsMinus", { reps: Math.abs(repDiff) });
            }
            return null;
          }
          const displayNow = Math.round(toDisplayLoad(values.loadKg, unit) * 10) / 10;
          const displayPrev = Math.round(toDisplayLoad(previous.loadKg, unit) * 10) / 10;
          const loadDiff = Math.round((displayNow - displayPrev) * 10) / 10;
          if (Math.abs(loadDiff) >= 0.1) {
            const deltaText = format.number(Math.abs(loadDiff), {
              style: "unit",
              unit: unit === "kg" ? "kilogram" : "pound",
              maximumFractionDigits: 1,
            });
            return loadDiff > 0
              ? t("vsLastPlus", { delta: deltaText })
              : t("vsLastMinus", { delta: deltaText });
          }
          const repDiff = values.reps - previous.reps;
          if (repDiff !== 0) {
            return repDiff > 0
              ? t("vsLastRepsPlus", { reps: repDiff })
              : t("vsLastRepsMinus", { reps: Math.abs(repDiff) });
          }
          return t("vsLastMatched", {
            load: formatLoad(format, previous.loadKg, unit),
            reps: previous.reps,
          });
        })()
      : null;

  return (
    <m.li
      key="active"
      id={id}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_SNAPPY}
      className={cn(
        "from-primary/10 to-surface relative flex flex-col gap-3.5 rounded-2xl border-2 bg-gradient-to-b p-4 transition-colors",
        done ? "border-success/50" : "border-primary/50",
      )}
    >
      {/* Crisp pulsing border & glow aura on the active spotlight set card */}
      {!done && reducedMotion === false && (
        <m.span
          aria-hidden="true"
          className="border-primary/70 pointer-events-none absolute -inset-[2px] rounded-2xl border-2"
          style={{
            boxShadow:
              "0 0 24px -2px color-mix(in oklch, var(--primary) 42%, transparent), inset 0 0 16px -6px color-mix(in oklch, var(--primary) 24%, transparent)",
          }}
          animate={{ opacity: [0.2, 0.95, 0.2] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold",
              styles.pill,
            )}
          >
            <span aria-hidden="true" className={cn("size-2 rounded-full", styles.dot)} />
            {name}
          </span>
          {extraTypeLabel && (
            <span className={cn("text-sm font-medium", styles.text)}>{extraTypeLabel}</span>
          )}
          {mode === "reps_load" && planned.targetRir !== null && (
            <span className="text-muted-foreground text-sm font-medium">
              {t("targetRir", { rir: planned.targetRir })}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-sm font-medium">{targetReadout}</span>
          {upFromLast && (
            <span className="bg-surface border-success/50 text-success inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm font-semibold">
              <TrendingUp className="size-3.5" aria-hidden="true" />
              {t("beatingLast")}
            </span>
          )}
        </div>
      </div>

      {mode === "duration" ? (
        <div className="relative flex flex-col gap-3">
          <StepperPod
            heading={t("durationHeading")}
            label={t("durationLabel", { name })}
            value={formattedDuration}
            canDecrease={durationSeconds > 5}
            canIncrease={durationSeconds < SET_LIMITS.durationMax}
            onStep={(direction) =>
              onChange({
                reps: 0,
                loadKg: 0,
                durationSeconds: stepDurationSeconds(durationSeconds, direction),
              })
            }
          />
          {!done && <SetCountdownTimer targetSeconds={durationSeconds} />}
        </div>
      ) : mode === "reps" ? (
        <div className="relative">
          <StepperPod
            heading={t("repsHeading")}
            label={t("repsLabel", { name })}
            value={format.number(values.reps)}
            canDecrease={values.reps > 0}
            canIncrease={values.reps < SET_LIMITS.repsMax}
            onStep={(direction) =>
              onChange({
                loadKg: 0,
                reps: Math.min(SET_LIMITS.repsMax, Math.max(0, values.reps + direction)),
              })
            }
          />
        </div>
      ) : (
        <div className="relative grid grid-cols-2 gap-3">
          <StepperPod
            heading={t(`loadHeading_${loadBasis}`, { unit })}
            label={t(`loadLabel_${loadBasis}`, { name })}
            value={format.number(toDisplayLoad(values.loadKg, unit), { maximumFractionDigits: 1 })}
            canDecrease={values.loadKg > 0}
            canIncrease={values.loadKg < SET_LIMITS.loadKgMax}
            onStep={(direction) =>
              onChange({
                reps: values.reps,
                loadKg: Math.min(SET_LIMITS.loadKgMax, stepLoadKg(values.loadKg, unit, direction)),
              })
            }
          />
          <StepperPod
            heading={t("repsHeading")}
            label={t("repsLabel", { name })}
            value={format.number(values.reps)}
            canDecrease={values.reps > 0}
            canIncrease={values.reps < SET_LIMITS.repsMax}
            onStep={(direction) =>
              onChange({
                loadKg: values.loadKg,
                reps: Math.min(SET_LIMITS.repsMax, Math.max(0, values.reps + direction)),
              })
            }
          />
        </div>
      )}

      {(prevSummary || note || done) && (
        <div className="relative flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            {prevSummary && <span className="text-muted-foreground text-sm">{prevSummary}</span>}
            {note && <span className="text-sm font-medium">{note}</span>}
          </div>
          {done && (
            <Button
              type="button"
              variant="outline"
              className="h-12 gap-1.5 rounded-xl px-3.5"
              aria-label={t("undoSet", { name })}
              onClick={onToggle}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              {t("undoSetCta", { name })}
            </Button>
          )}
        </div>
      )}
    </m.li>
  );
}
