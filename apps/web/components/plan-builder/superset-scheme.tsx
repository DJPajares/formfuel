"use client";

import { formatRepRange, type SupersetScheme } from "@formfuel/shared";
import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import {
  CHIP_CLASS,
  REST_PRESETS,
  useFormatRest,
} from "@/components/plan-builder/exercise-details";
import { parseRepRange } from "@/components/plan-builder/set-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

/** A superset made in one step: the sets every member shares, and rest after each round. */
export interface SupersetSetup extends SupersetScheme {
  restSeconds: number;
}

export const DEFAULT_SUPERSET_SETUP: SupersetSetup = {
  rounds: 3,
  repMin: 8,
  repMax: 12,
  restSeconds: 90,
};

/** As many as a typed scheme allows ("row + curl 12x10"). */
const MAX_ROUNDS = 20;
const HEADING = "text-muted-foreground text-xs font-bold tracking-wider uppercase";

/** Rounds and reps, set once for every exercise in a superset. */
export function SupersetSchemeFields({
  value,
  onChange,
  className,
}: {
  value: SupersetScheme;
  onChange: (next: SupersetScheme) => void;
  className?: string;
}) {
  const t = useTranslations("PlanBuilder");
  const id = useId();
  const [repsText, setRepsText] = useState<string | null>(null);
  const [roundsText, setRoundsText] = useState<string | null>(null);
  const rounds = (next: number) =>
    onChange({ ...value, rounds: Math.max(1, Math.min(MAX_ROUNDS, next)) });

  return (
    <div className={cn("grid grid-cols-2 gap-3", className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={`${id}-rounds`} className={HEADING}>
          {t("schemeRounds")}
        </label>
        <div className="bg-background focus-within:border-primary flex h-12 items-center rounded-xl border lg:h-10">
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground h-full w-11 shrink-0 rounded-l-xl rounded-r-none px-0"
            aria-label={t("stepDown", { label: t("schemeRounds") })}
            focusableWhenDisabled
            disabled={value.rounds <= 1}
            onClick={() => rounds(value.rounds - 1)}
          >
            <Minus className="size-4" aria-hidden="true" />
          </Button>
          <Input
            id={`${id}-rounds`}
            type="text"
            inputMode="numeric"
            className="h-full min-w-0 rounded-none border-0 bg-transparent px-0 text-center text-base font-bold tabular-nums shadow-none focus-visible:ring-0 dark:bg-transparent"
            value={roundsText ?? String(value.rounds)}
            onChange={(event) => {
              setRoundsText(event.target.value);
              const next = Number.parseInt(event.target.value, 10);
              if (!Number.isNaN(next) && next >= 1) rounds(next);
            }}
            onBlur={() => setRoundsText(null)}
          />
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground h-full w-11 shrink-0 rounded-l-none rounded-r-xl px-0"
            aria-label={t("stepUp", { label: t("schemeRounds") })}
            focusableWhenDisabled
            disabled={value.rounds >= MAX_ROUNDS}
            onClick={() => rounds(value.rounds + 1)}
          >
            <Plus className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={`${id}-reps`} className={HEADING}>
          {t("schemeReps")}
        </label>
        <Input
          id={`${id}-reps`}
          type="text"
          inputMode="text"
          aria-describedby={`${id}-reps-hint`}
          placeholder={t("schemeRepsPlaceholder")}
          className="h-12 rounded-xl text-center text-base font-bold tabular-nums lg:h-10"
          value={repsText ?? formatRepRange(value.repMin, value.repMax)}
          onChange={(event) => {
            setRepsText(event.target.value);
            const range = parseRepRange(event.target.value);
            if (range) onChange({ ...value, ...range });
          }}
          onBlur={() => setRepsText(null)}
        />
        <span id={`${id}-reps-hint`} className="sr-only">
          {t("schemeRepsHint")}
        </span>
      </div>
    </div>
  );
}

/** Rest after each round of a superset: the usual chips. */
export function SupersetRestField({
  value,
  onChange,
}: {
  value: number;
  onChange: (seconds: number) => void;
}) {
  const t = useTranslations("PlanBuilder");
  const formatRest = useFormatRest();
  const id = useId();
  // A rest set elsewhere (75 s) shows as its own chip, so the value is never hidden.
  const known: readonly number[] = REST_PRESETS;
  const presets = known.includes(value)
    ? known
    : [...REST_PRESETS, value].toSorted((a, b) => a - b);
  return (
    <div className="flex flex-col gap-1.5">
      <p id={id} className={HEADING}>
        {t("schemeRest")}
      </p>
      <ToggleGroup
        aria-labelledby={id}
        value={[String(value)]}
        onValueChange={(next: string[]) => {
          if (next[0] !== undefined) onChange(Number(next[0]));
        }}
        className="flex flex-wrap gap-1.5"
      >
        {presets.map((n) => (
          <ToggleGroupItem key={n} value={String(n)} className={CHIP_CLASS}>
            {formatRest(n)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
