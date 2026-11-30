"use client";

import {
  formatRepRange,
  type LoadUnit,
  SET_LIMITS,
  type SetValues,
  stepLoadKg,
  toDisplayLoad,
} from "@formfuel/shared";
import { Check, Minus, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { formatLoad } from "@/lib/format";
import type { PlannedSet } from "@/lib/offline/workout";
import { cn } from "@/lib/utils";

/** One stepper: a big minus, the value, a big plus (PRD §9.1). */
function Stepper({
  label,
  value,
  unit,
  onStep,
  canDecrease,
  canIncrease,
}: {
  label: string;
  value: string;
  unit: string;
  onStep: (direction: 1 | -1) => void;
  canDecrease: boolean;
  canIncrease: boolean;
}) {
  const t = useTranslations("Live");
  return (
    <fieldset className="m-0 flex min-w-0 flex-1 items-center gap-1 border-0 p-0">
      <legend className="sr-only">{label}</legend>
      <Button
        type="button"
        variant="outline"
        className="size-12 shrink-0"
        aria-label={t("decrease", { label })}
        disabled={!canDecrease}
        onClick={() => onStep(-1)}
      >
        <Minus className="size-5" aria-hidden="true" />
      </Button>
      <output
        aria-live="polite"
        className="flex min-w-0 flex-1 flex-col items-center leading-tight tabular-nums"
      >
        <span className="text-[1.75rem] leading-none font-semibold">{value}</span>
        <span className="text-muted-foreground text-xs">{unit}</span>
      </output>
      <Button
        type="button"
        variant="outline"
        className="size-12 shrink-0"
        aria-label={t("increase", { label })}
        disabled={!canIncrease}
        onClick={() => onStep(1)}
      >
        <Plus className="size-5" aria-hidden="true" />
      </Button>
    </fieldset>
  );
}

/**
 * A planned set in live mode: what the plan asks for, reps and load steppers pre-filled, and the
 * check that completes it in one tap. A completed set stays editable, and tapping its check again
 * undoes it.
 */
export function SetRow({
  id,
  number,
  planned,
  values,
  done,
  note,
  unit,
  onChange,
  onToggle,
}: {
  id?: string;
  /** The set's label number among working and drop sets; null for a warm-up. */
  number: number | null;
  planned: PlannedSet;
  values: SetValues;
  done: boolean;
  /** A line under the target, such as the exercise a set was done as before a swap. */
  note?: string | null;
  unit: LoadUnit;
  onChange: (values: SetValues) => void;
  onToggle: () => void;
}) {
  const t = useTranslations("Live");
  const format = useFormatter();
  const name =
    planned.setType === "warmup"
      ? t("warmup")
      : planned.setType === "drop"
        ? t("dropSet", { number: number ?? 0 })
        : t("setNumber", { number: number ?? 0 });
  const target = [
    t("targetReps", { reps: formatRepRange(planned.repMin, planned.repMax) }),
    planned.targetLoadKg !== null && formatLoad(format, planned.targetLoadKg, unit),
    planned.targetRir !== null && t("targetRir", { rir: planned.targetRir }),
  ].filter(Boolean);

  return (
    <li
      id={id}
      className={cn(
        "bg-surface flex flex-col gap-3 rounded-xl border p-3",
        done && "border-primary/60 bg-primary/5",
      )}
    >
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 font-semibold">
            <span
              aria-hidden="true"
              className={cn(
                "size-2.5 shrink-0 rounded-full",
                planned.setType === "warmup"
                  ? "bg-set-warmup"
                  : planned.setType === "drop"
                    ? "bg-set-drop"
                    : "bg-set-working",
              )}
            />
            {name}
          </span>
          <span className="text-muted-foreground text-sm">{target.join(" · ")}</span>
          {note && <span className="text-sm font-medium">{note}</span>}
        </div>
        <Button
          type="button"
          variant={done ? "default" : "outline"}
          aria-pressed={done}
          aria-label={done ? t("undoSet", { name }) : t("completeSet", { name })}
          className={cn("size-14 shrink-0 rounded-full", !done && "border-2")}
          onClick={onToggle}
        >
          <Check className="size-7" strokeWidth={done ? 3 : 2} aria-hidden="true" />
        </Button>
      </div>
      {/* Stacked on a phone, so the values can be large and a load like 102.5 still fits. */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Stepper
          label={t("repsLabel", { name })}
          value={format.number(values.reps)}
          unit={t("repsUnit", { count: values.reps })}
          canDecrease={values.reps > 0}
          canIncrease={values.reps < SET_LIMITS.repsMax}
          onStep={(direction) =>
            onChange({
              ...values,
              reps: Math.min(SET_LIMITS.repsMax, Math.max(0, values.reps + direction)),
            })
          }
        />
        <Stepper
          label={t("loadLabel", { name })}
          value={format.number(toDisplayLoad(values.loadKg, unit), { maximumFractionDigits: 1 })}
          unit={t("loadUnit", { unit })}
          canDecrease={values.loadKg > 0}
          canIncrease={values.loadKg < SET_LIMITS.loadKgMax}
          onStep={(direction) =>
            onChange({
              ...values,
              loadKg: Math.min(SET_LIMITS.loadKgMax, stepLoadKg(values.loadKg, unit, direction)),
            })
          }
        />
      </div>
    </li>
  );
}
