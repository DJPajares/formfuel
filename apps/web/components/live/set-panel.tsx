"use client";

import {
  formatDuration,
  formatRepRange,
  isUpFromLast,
  type LoadBasis,
  type LoadUnit,
  type PrefillReason,
  SET_LIMITS,
  type SetStart,
  type SetType,
  type SetValues,
  stepDurationSeconds,
  stepLoadKg,
  toDisplayLoad,
  type TrackingMode,
} from "@formfuel/shared";
import { ArrowLeftRight, Check, Minus, Plus, RotateCcw, TrendingUp } from "lucide-react";
import * as m from "motion/react-m";
import { useFormatter, useTranslations } from "next-intl";
import { SetTimer } from "@/components/live/set-timer";
import { Button } from "@/components/ui/button";
import { formatLoad } from "@/lib/format";
import { SPRING_POP } from "@/lib/motion";
import type { PlannedSet } from "@/lib/offline/workout";
import { cn } from "@/lib/utils";

/** The panel of the shown set, to bring it into view. */
export const SET_PANEL_ID = "set-panel";

/** Each set type's color, always beside its name. */
const TYPE_DOT: Record<SetType, string> = {
  warmup: "bg-set-warmup",
  working: "bg-set-working",
  drop: "bg-set-drop",
};

const durationOf = (values: SetValues, planned: PlannedSet) =>
  values.durationSeconds ?? planned.targetDurationSeconds ?? 30;

/** Columns that keep every set in view; fewer on a phone when a set's text is long. */
function stripColumns(count: number, long: boolean) {
  if (count <= 1) return "grid-cols-1";
  if (count === 2) return "grid-cols-2";
  if (count === 3) return "grid-cols-3";
  if (count === 5 || count === 6) return "grid-cols-3 lg:grid-cols-6";
  if (long) return count === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3 sm:grid-cols-4";
  return "grid-cols-4";
}

/** An exercise's sets side by side: what's logged, the one up now, and what's left. */
export function SetStrip({
  label,
  count,
  long,
  children,
}: {
  label: string;
  count: number;
  /** A name or value too wide for a quarter of a phone ("Drop set 3", "102.5 × 10"). */
  long: boolean;
  children: React.ReactNode;
}) {
  return (
    <ol aria-label={label} className={cn("grid gap-2", stripColumns(count, long))}>
      {children}
    </ol>
  );
}

/** One set in the strip. A tap shows it below, ready to log or change. */
export function SetChip({
  name,
  planned,
  mode,
  values,
  previous,
  done,
  active,
  note,
  unit,
  onSelect,
}: {
  /** "Warm-up", "Set 2"... */
  name: string;
  planned: PlannedSet;
  mode: TrackingMode;
  values: SetValues;
  /** Last logged values for this exercise and set position, if any. */
  previous?: SetValues | null;
  done: boolean;
  /** Whether this set is the one shown below. */
  active: boolean;
  /** The exercise a set was done as before a swap. */
  note?: string | null;
  unit: LoadUnit;
  onSelect: () => void;
}) {
  const t = useTranslations("Live");
  const format = useFormatter();
  const duration = formatDuration(durationOf(values, planned));
  const byReps = mode === "reps" || (mode === "reps_load" && values.loadKg <= 0);
  const load = formatLoad(format, values.loadKg, unit);
  const up = done && isUpFromLast(mode, planned.setType, values, previous);

  const label =
    mode === "duration"
      ? t(done ? "editSetLabelDuration" : "upcomingSetLabelDuration", { name, duration })
      : byReps
        ? t(done ? "editSetLabelReps" : "upcomingSetLabelReps", { name, reps: values.reps })
        : t(done ? "editSetLabel" : "upcomingSetLabel", { name, load, reps: values.reps });

  return (
    <li>
      <Button
        type="button"
        variant="ghost"
        aria-current={active ? "step" : undefined}
        aria-label={[label, note, up ? t("beatingLast") : null].filter(Boolean).join(". ")}
        className={cn(
          "h-full min-h-14 w-full flex-col gap-0.5 rounded-2xl px-0.5 py-2 font-normal whitespace-normal lg:h-full",
          active
            ? "bg-foreground text-background hover:bg-foreground hover:text-background dark:hover:bg-foreground"
            : done
              ? "bg-success/15 hover:bg-success/25 dark:hover:bg-success/25"
              : "bg-surface text-muted-foreground hover:bg-surface-raised dark:hover:bg-surface-raised",
        )}
        onClick={onSelect}
      >
        <span className="flex items-center gap-0.5 text-sm leading-tight whitespace-nowrap">
          {done ? (
            <m.span
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING_POP}
              className={cn(!active && "text-success")}
            >
              <Check className="size-3" strokeWidth={3.5} aria-hidden="true" />
            </m.span>
          ) : (
            <span
              aria-hidden="true"
              className={cn("mr-0.5 size-1.5 shrink-0 rounded-full", TYPE_DOT[planned.setType])}
            />
          )}
          {name}
        </span>
        <span className="flex items-center gap-1 text-base leading-tight font-semibold tabular-nums max-[389px]:text-sm">
          {mode === "duration"
            ? duration
            : byReps
              ? t("prRepsValue", { reps: values.reps })
              : // The unit shows on the panel below; the chip stays short.
                t("setChipValue", {
                  load: format.number(toDisplayLoad(values.loadKg, unit), {
                    maximumFractionDigits: 1,
                  }),
                  reps: values.reps,
                })}
          {up && (
            <TrendingUp
              className={cn("size-3.5 shrink-0", !active && "text-success")}
              aria-hidden="true"
            />
          )}
          {note && <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden="true" />}
        </span>
      </Button>
    </li>
  );
}

/** One value to set: a very large number between round minus and plus buttons. */
function Stepper({
  caption,
  label,
  value,
  onStep,
  canDecrease,
  canIncrease,
}: {
  caption: string;
  label: string;
  value: string;
  onStep: (direction: 1 | -1) => void;
  canDecrease: boolean;
  canIncrease: boolean;
}) {
  const t = useTranslations("Live");
  const button = "bg-surface-raised mt-2.5 size-16 shrink-0 rounded-full lg:size-16";
  return (
    <fieldset className="m-0 flex min-w-0 items-start justify-between gap-2">
      <legend className="sr-only">{label}</legend>
      <Button
        type="button"
        variant="ghost"
        className={button}
        aria-label={t("decrease", { label })}
        disabled={!canDecrease}
        onClick={() => onStep(-1)}
      >
        <Minus className="size-6.5" aria-hidden="true" />
      </Button>
      <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
        <output
          aria-live="polite"
          className={cn(
            "flex h-21 items-center font-bold tracking-tighter tabular-nums",
            value.length > 4
              ? "text-[min(3.75rem,15vw)]/[0.95]"
              : value.length > 3
                ? "text-[min(4.5rem,18vw)]/[0.95]"
                : "text-[min(5.5rem,24vw)]/[0.95]",
          )}
        >
          {value}
        </output>
        <span className="text-muted-foreground text-base leading-tight text-balance">
          {caption}
        </span>
      </div>
      <Button
        type="button"
        variant="ghost"
        className={button}
        aria-label={t("increase", { label })}
        disabled={!canIncrease}
        onClick={() => onStep(1)}
      >
        <Plus className="size-6.5" aria-hidden="true" />
      </Button>
    </fieldset>
  );
}

/** The set shown in live mode: its values, large enough to read from a bench, and how they compare. */
export function SetPanel({
  exerciseName,
  name,
  planned,
  mode,
  values,
  previous,
  done,
  note,
  unit,
  loadBasis = "default",
  start,
  targetLoadKg,
  onChange,
  onToggle,
}: {
  /** Shown on the full-screen timer of a timed set. */
  exerciseName: string;
  name: string;
  planned: PlannedSet;
  mode: TrackingMode;
  values: SetValues;
  previous?: SetValues | null;
  done: boolean;
  note?: string | null;
  unit: LoadUnit;
  /** How load is read off the exercise's equipment (PRD §9.1). */
  loadBasis?: LoadBasis;
  /** What it starts from, and why when that isn't last time's values. */
  start: SetStart;
  /** The load the plan asks for, or null. */
  targetLoadKg: number | null;
  onChange: (values: SetValues) => void;
  onToggle: () => void;
}) {
  const t = useTranslations("Live");
  const format = useFormatter();
  const durationSeconds = durationOf(values, planned);
  const upFromLast = isUpFromLast(mode, planned.setType, values, previous);
  const range = formatRepRange(planned.repMin, planned.repMax);

  const comparison = (() => {
    if (!previous || mode === "duration") return null;
    const repDiff = values.reps - previous.reps;
    const byReps = () =>
      repDiff > 0
        ? t("vsLastRepsPlus", { reps: repDiff })
        : t("vsLastRepsMinus", { reps: Math.abs(repDiff) });
    if (mode === "reps") return repDiff === 0 ? null : byReps();
    const now = Math.round(toDisplayLoad(values.loadKg, unit) * 10) / 10;
    const before = Math.round(toDisplayLoad(previous.loadKg, unit) * 10) / 10;
    const loadDiff = Math.round((now - before) * 10) / 10;
    if (Math.abs(loadDiff) >= 0.1) {
      const delta = format.number(Math.abs(loadDiff), {
        style: "unit",
        unit: unit === "kg" ? "kilogram" : "pound",
        maximumFractionDigits: 1,
      });
      return loadDiff > 0 ? t("vsLastPlus", { delta }) : t("vsLastMinus", { delta });
    }
    return repDiff === 0 ? t("vsLastSame") : byReps();
  })();

  const loadCaption = t(`loadCaption_${loadBasis}`, { unit });
  const reason = done || !previous || mode !== "reps_load" ? null : start.reason;

  const reps = (
    <Stepper
      caption={
        mode === "reps_load" && planned.targetRir !== null
          ? t("repsCaptionRir", { reps: range, rir: planned.targetRir })
          : t("repsCaption", { reps: range })
      }
      label={t("repsLabel", { name })}
      value={format.number(values.reps)}
      canDecrease={values.reps > 0}
      canIncrease={values.reps < SET_LIMITS.repsMax}
      onStep={(direction) =>
        onChange({
          loadKg: mode === "reps" ? 0 : values.loadKg,
          reps: Math.min(SET_LIMITS.repsMax, Math.max(0, values.reps + direction)),
        })
      }
    />
  );

  return (
    <section
      id={SET_PANEL_ID}
      aria-label={name}
      className="flex scroll-mt-6 scroll-mb-20 lg:scroll-mb-40 flex-col gap-5"
    >
      {mode === "duration" ? (
        <>
          <Stepper
            caption={t("durationCaption", {
              duration: formatDuration(planned.targetDurationSeconds ?? 30),
            })}
            label={t("durationLabel", { name })}
            value={formatDuration(durationSeconds)}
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
          {!done && (
            <SetTimer
              targetSeconds={durationSeconds}
              exerciseName={exerciseName}
              setName={name}
              onLog={onToggle}
            />
          )}
        </>
      ) : mode === "reps" ? (
        reps
      ) : (
        <div className="grid gap-5 xl:grid-cols-2 xl:gap-10">
          <Stepper
            caption={
              targetLoadKg === null
                ? loadCaption
                : t("loadCaptionTarget", {
                    caption: loadCaption,
                    load: format.number(toDisplayLoad(targetLoadKg, unit), {
                      maximumFractionDigits: 1,
                    }),
                  })
            }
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
          {reps}
        </div>
      )}

      {reason && previous && (
        <StartReason
          reason={reason}
          start={start.values}
          previous={previous}
          values={values}
          repMax={planned.repMax}
          unit={unit}
          onChange={onChange}
        />
      )}

      {((comparison && !reason) || note || done) && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center">
          {comparison && !reason && (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 text-base",
                upFromLast ? "text-success font-semibold" : "text-muted-foreground",
              )}
            >
              {upFromLast && <TrendingUp className="size-4" aria-hidden="true" />}
              {comparison}
            </span>
          )}
          {note && <span className="text-base font-medium">{note}</span>}
          {done && (
            <Button
              type="button"
              variant="secondary"
              className="h-12 gap-2 rounded-full px-5 text-base font-semibold lg:h-12"
              aria-label={t("undoSet", { name })}
              onClick={onToggle}
            >
              <RotateCcw className="size-4.5" aria-hidden="true" />
              {t("undoSetCta", { name })}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Why the set starts from another load than last time (PRD §9.1), with one tap to last time's load
 * and back. It never logs or changes anything by itself.
 */
function StartReason({
  reason,
  start,
  previous,
  values,
  repMax,
  unit,
  onChange,
}: {
  reason: PrefillReason;
  start: SetValues;
  previous: SetValues;
  values: SetValues;
  repMax: number;
  unit: LoadUnit;
  onChange: (values: SetValues) => void;
}) {
  const t = useTranslations("Live");
  const format = useFormatter();
  const load = (kg: number) => formatLoad(format, kg, unit);
  const other = load(values.loadKg) === load(previous.loadKg) ? start : previous;
  return (
    <div className="bg-surface mx-auto flex w-full max-w-md items-center gap-2 rounded-[1.375rem] py-2 pr-2 pl-4">
      <p className="flex min-w-0 flex-1 flex-col text-base leading-snug tabular-nums">
        <span className="font-semibold">
          {reason === "target" ? t("startTarget", { load: load(start.loadKg) }) : t("startStepUp")}
        </span>
        <span className="text-muted-foreground text-sm">
          {reason === "target"
            ? t("startTargetLast", { load: load(previous.loadKg), reps: previous.reps })
            : t("startStepUpWhy", { reps: repMax })}
        </span>
      </p>
      <Button
        type="button"
        variant="secondary"
        className="h-12 shrink-0 rounded-full px-4 text-base font-semibold lg:h-12"
        onClick={() => onChange({ reps: other.reps, loadKg: other.loadKg })}
      >
        {t("startUse", { load: load(other.loadKg) })}
      </Button>
    </div>
  );
}
