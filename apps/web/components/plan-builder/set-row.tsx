"use client";

import {
  formatDuration,
  formatRepRange,
  type LoadBasis,
  type LoadUnit,
  normalizeRepRange,
  parseDurationSeconds,
  SET_LIMITS,
  SET_TYPES,
  type SetType,
  stepDurationSeconds,
  stepLoadKg,
  toDisplayLoad,
  toStoredKg,
  type TrackingMode,
} from "@formfuel/shared";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PlanSetDraft } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

const SET_TYPE_STYLES: Record<SetType, string> = {
  warmup: "text-set-warmup border-set-warmup/40 bg-set-warmup/10 dark:bg-set-warmup/10",
  working: "text-set-working border-set-working/40 bg-set-working/10 dark:bg-set-working/10",
  drop: "text-set-drop border-set-drop/40 bg-set-drop/10 dark:bg-set-drop/10",
};

const REPS_MAX = 500;
const RIR_MAX = 10;

/**
 * The set table's columns, adapting cleanly to the exercise's tracking mode.
 */
const SET_GRID_FULL =
  "grid grid-cols-[2rem_minmax(0,1fr)_2.75rem] gap-x-1.5 gap-y-2 @[26rem]:grid-cols-[2rem_7.5rem_minmax(0,1fr)_minmax(0,1fr)_3.5rem_2.75rem] @[26rem]:items-center";
const SET_GRID_REPS =
  "grid grid-cols-[2rem_7.5rem_minmax(0,1fr)_2.75rem] items-center gap-x-1.5 gap-y-2";
const SET_GRID_DURATION = "grid grid-cols-[2rem_minmax(0,1fr)_2.75rem] items-center gap-x-1.5";

/** "8", "8-10" or "8–10" as a rep range, or null when it isn't one. */
export function parseRepRange(text: string): { repMin: number; repMax: number } | null {
  const match = /^\s*(\d{1,3})\s*(?:[-–—]\s*(\d{1,3}))?\s*$/.exec(text);
  if (!match) return null;
  const min = Math.min(REPS_MAX, Number(match[1]));
  const max = match[2] === undefined ? min : Math.min(REPS_MAX, Number(match[2]));
  return normalizeRepRange(Math.min(min, max), Math.max(min, max));
}

/** Set type options with translated labels, for the Select `items` prop. */
function useSetTypeItems(): { value: SetType; label: string }[] {
  const t = useTranslations("PlanBuilder");
  return SET_TYPES.map((type) => ({ value: type, label: t(`setType_${type}`) }));
}

function SetTypeSelect({
  set,
  number,
  className,
  onUpdate,
}: {
  set: PlanSetDraft;
  number: number;
  className?: string;
  onUpdate: (patch: Partial<PlanSetDraft>) => void;
}) {
  const t = useTranslations("PlanBuilder");
  const items = useSetTypeItems();
  return (
    <Select
      items={items}
      value={set.setType}
      onValueChange={(setType) => {
        if (setType) onUpdate({ setType });
      }}
    >
      <SelectTrigger
        aria-label={t("setTypeLabel", { number })}
        className={cn("font-medium", SET_TYPE_STYLES[set.setType], className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Text fields that keep what the coach is typing, and commit a clean value on blur. */
function useSetFields(set: PlanSetDraft, unit: LoadUnit, onUpdate: SetRowProps["onUpdate"]) {
  const [repsText, setRepsText] = useState<string | null>(null);
  const [loadText, setLoadText] = useState<string | null>(null);
  const [rirText, setRirText] = useState<string | null>(null);
  const [durationText, setDurationText] = useState<string | null>(null);
  const load = set.targetLoadKg !== null ? String(toDisplayLoad(set.targetLoadKg, unit)) : "";

  return {
    reps: {
      value: repsText ?? formatRepRange(set.repMin, set.repMax),
      onChange: (raw: string) => {
        setRepsText(raw);
        const range = parseRepRange(raw);
        // "10-1" on the way to "10-12" isn't the range yet: it's committed on blur instead.
        const [first, second] = raw.match(/\d+/g) ?? [];
        const typingMax = second !== undefined && Number(second) < Number(first);
        if (range && !typingMax) onUpdate(range);
      },
      onBlur: () => {
        const range = repsText === null ? null : parseRepRange(repsText);
        if (range) onUpdate(range);
        setRepsText(null);
      },
    },
    load: {
      value: loadText ?? load,
      onChange: (raw: string) => {
        setLoadText(raw);
        const trimmed = raw.trim();
        if (!trimmed) {
          onUpdate({ targetLoadKg: null });
          return;
        }
        const num = Number.parseFloat(trimmed);
        if (!Number.isNaN(num) && num >= 0) {
          onUpdate({ targetLoadKg: Math.min(SET_LIMITS.loadKgMax, toStoredKg(num, unit)) });
        }
      },
      onBlur: () => setLoadText(null),
    },
    rir: {
      value: rirText ?? (set.targetRir !== null ? String(set.targetRir) : ""),
      onChange: (raw: string) => {
        setRirText(raw);
        const trimmed = raw.trim();
        if (!trimmed) {
          onUpdate({ targetRir: null });
          return;
        }
        const num = Number.parseInt(trimmed, 10);
        if (!Number.isNaN(num) && num >= 0) onUpdate({ targetRir: Math.min(RIR_MAX, num) });
      },
      onBlur: () => setRirText(null),
    },
    duration: {
      value:
        durationText ??
        (set.targetDurationSeconds != null ? formatDuration(set.targetDurationSeconds) : ""),
      onChange: (raw: string) => {
        setDurationText(raw);
        const seconds = parseDurationSeconds(raw);
        if (seconds !== null) onUpdate({ targetDurationSeconds: seconds });
      },
      onBlur: () => {
        const seconds = durationText === null ? null : parseDurationSeconds(durationText);
        if (seconds !== null) onUpdate({ targetDurationSeconds: seconds });
        setDurationText(null);
      },
    },
  };
}

interface SetRowProps {
  set: PlanSetDraft;
  index: number;
  unit: LoadUnit;
  mode: TrackingMode;
  loadBasis?: LoadBasis;
  onUpdate: (patch: Partial<PlanSetDraft>) => void;
  onRemove: () => void;
}

/** The set table's column headings, adapted to the exercise's tracking mode. */
export function SetTableHeader({
  unit,
  mode,
  loadBasis = "default",
}: {
  unit: LoadUnit;
  mode: TrackingMode;
  loadBasis?: LoadBasis;
}) {
  const t = useTranslations("PlanBuilder");
  const head = "text-muted-foreground text-xs font-bold tracking-wider uppercase";
  if (mode === "duration") {
    return (
      <div aria-hidden="true" className={cn(SET_GRID_DURATION, "px-1")}>
        <span className={head}>{t("setColSet")}</span>
        <span className={head}>{t("setColDuration")}</span>
        <span />
      </div>
    );
  }
  if (mode === "reps") {
    return (
      <div aria-hidden="true" className={cn(SET_GRID_REPS, "px-1")}>
        <span className={head}>{t("setColSet")}</span>
        <span className={head}>{t("setColType")}</span>
        <span className={head}>{t("setColReps")}</span>
        <span />
      </div>
    );
  }
  return (
    <div aria-hidden="true" className={cn(SET_GRID_FULL, "hidden px-1 @[26rem]:grid")}>
      <span className={head}>{t("setColSet")}</span>
      <span className={head}>{t("setColType")}</span>
      <span className={head}>{t("setColReps")}</span>
      <span className={head}>{t(`setColLoad_${loadBasis}`, { unit })}</span>
      <span className={head}>{t("setColRir")}</span>
      <span />
    </div>
  );
}

/**
 * One row of the set table (tablet and desktop), showing only the fields that make sense for the
 * exercise's tracking mode.
 */
export function SetRow({
  set,
  index,
  unit,
  mode,
  loadBasis = "default",
  onUpdate,
  onRemove,
}: SetRowProps) {
  const t = useTranslations("PlanBuilder");
  const fields = useSetFields(set, unit, onUpdate);
  const number = index + 1;
  const field = "h-11 px-2 text-base tabular-nums lg:h-9 lg:text-sm";

  if (mode === "duration") {
    return (
      <div data-set-row={set.id} className={cn(SET_GRID_DURATION, "rounded-lg px-1 py-1")}>
        <span className="text-muted-foreground text-sm font-medium tabular-nums">{number}</span>
        <Input
          type="text"
          inputMode="text"
          aria-label={t("durationLabel", { number })}
          placeholder={t("durationPlaceholder")}
          className={field}
          {...bind(fields.duration)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-danger size-11 justify-self-end lg:size-9"
          aria-label={t("removeSet", { number })}
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  if (mode === "reps") {
    return (
      <div data-set-row={set.id} className={cn(SET_GRID_REPS, "rounded-lg px-1 py-1")}>
        <span className="text-muted-foreground text-sm font-medium tabular-nums">{number}</span>
        <SetTypeSelect
          set={set}
          number={number}
          onUpdate={onUpdate}
          className="h-11 w-full rounded-md lg:h-9"
        />
        <Input
          type="text"
          inputMode="text"
          aria-label={t("repsLabel", { number })}
          placeholder={t("repsPlaceholder")}
          className={field}
          {...bind(fields.reps)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-danger size-11 justify-self-end lg:size-9"
          aria-label={t("removeSet", { number })}
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  return (
    <div data-set-row={set.id} className={cn(SET_GRID_FULL, "rounded-lg px-1 py-1")}>
      <span className="text-muted-foreground text-sm font-medium tabular-nums">{number}</span>
      <SetTypeSelect
        set={set}
        number={number}
        onUpdate={onUpdate}
        className="h-11 w-full rounded-md lg:h-9"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="text-muted-foreground hover:text-danger col-start-3 row-start-1 size-11 justify-self-end @[26rem]:col-start-6 lg:size-9"
        aria-label={t("removeSet", { number })}
        onClick={onRemove}
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
      <div className="col-span-3 col-start-1 grid grid-cols-3 gap-1.5 @[26rem]:contents">
        <Input
          type="text"
          inputMode="text"
          aria-label={t("repsLabel", { number })}
          placeholder={t("repsPlaceholder")}
          className={cn(field, "@[26rem]:col-start-3 @[26rem]:row-start-1")}
          {...bind(fields.reps)}
        />
        <Input
          type="text"
          inputMode="decimal"
          aria-label={t(`loadLabel_${loadBasis}`, { number, unit })}
          placeholder={t(`loadPlaceholder_${loadBasis}`, { unit })}
          className={cn(field, "@[26rem]:col-start-4 @[26rem]:row-start-1")}
          {...bind(fields.load)}
        />
        <Input
          type="text"
          inputMode="numeric"
          aria-label={t("rirLabel", { number })}
          placeholder={t("rirPlaceholder")}
          className={cn(field, "@[26rem]:col-start-5 @[26rem]:row-start-1")}
          {...bind(fields.rir)}
        />
      </div>
    </div>
  );
}

function bind(field: { value: string; onChange: (raw: string) => void; onBlur: () => void }) {
  return {
    value: field.value,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => field.onChange(event.target.value),
    onBlur: field.onBlur,
  };
}

/** A number field between − and + buttons, for one-thumb edits on phone. */
function Stepper({
  label,
  heading,
  inputMode,
  field,
  onStep,
  canDecrease,
}: {
  label: string;
  heading: string;
  inputMode: "numeric" | "decimal" | "text";
  field: { value: string; onChange: (raw: string) => void; onBlur: () => void };
  onStep: (direction: -1 | 1) => void;
  canDecrease: boolean;
}) {
  const t = useTranslations("PlanBuilder");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground text-xs font-bold tracking-wider uppercase">
        {heading}
      </span>
      <div className="bg-background focus-within:border-primary flex h-12 items-center rounded-xl border">
        <Button
          type="button"
          variant="ghost"
          className="text-muted-foreground h-full w-11 shrink-0 rounded-l-xl rounded-r-none px-0"
          aria-label={t("stepDown", { label })}
          focusableWhenDisabled
          disabled={!canDecrease}
          onClick={() => onStep(-1)}
        >
          <Minus className="size-4" aria-hidden="true" />
        </Button>
        <Input
          type="text"
          inputMode={inputMode}
          aria-label={label}
          placeholder="–"
          className="h-full min-w-0 rounded-none border-0 bg-transparent px-0 text-center text-base font-bold tabular-nums shadow-none focus-visible:ring-0 dark:bg-transparent"
          {...bind(field)}
        />
        <Button
          type="button"
          variant="ghost"
          className="text-muted-foreground h-full w-11 shrink-0 rounded-l-none rounded-r-xl px-0"
          aria-label={t("stepUp", { label })}
          onClick={() => onStep(1)}
        >
          <Plus className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/**
 * One set as a card for the phone sets sheet: adapts steppers to the exercise's tracking mode.
 */
export function SetStepperCard({
  set,
  index,
  unit,
  mode,
  loadBasis = "default",
  onUpdate,
  onRemove,
}: SetRowProps) {
  const t = useTranslations("PlanBuilder");
  const fields = useSetFields(set, unit, onUpdate);
  const number = index + 1;
  function stepLoad(direction: -1 | 1) {
    const next = stepLoadKg(set.targetLoadKg ?? 0, unit, direction);
    onUpdate({ targetLoadKg: Math.min(SET_LIMITS.loadKgMax, next) });
  }

  return (
    <div
      data-set-row={set.id}
      className="bg-surface-raised/60 flex flex-col gap-2 rounded-2xl border p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground w-5 text-sm font-medium tabular-nums">{number}</span>
        {mode !== "duration" && (
          <SetTypeSelect
            set={set}
            number={number}
            onUpdate={onUpdate}
            className="h-11 w-auto min-w-32 rounded-full px-3 text-sm font-bold"
          />
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-danger ml-auto size-11"
          aria-label={t("removeSet", { number })}
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
      {mode === "duration" ? (
        <Stepper
          heading={t("setColDuration")}
          label={t("durationLabel", { number })}
          inputMode="text"
          field={fields.duration}
          canDecrease={(set.targetDurationSeconds ?? 30) > 5}
          onStep={(direction) =>
            onUpdate({
              targetDurationSeconds: stepDurationSeconds(
                set.targetDurationSeconds ?? 30,
                direction,
              ),
            })
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2">
            <Stepper
              heading={t("setColReps")}
              label={t("repsLabel", { number })}
              inputMode="text"
              field={fields.reps}
              canDecrease={set.repMin > 0}
              onStep={(direction) =>
                onUpdate(
                  normalizeRepRange(
                    Math.max(0, set.repMin + direction),
                    Math.min(REPS_MAX, Math.max(0, set.repMax + direction)),
                  ),
                )
              }
            />
          </div>
          {mode === "reps_load" && (
            <>
              <Stepper
                heading={t(`setColLoad_${loadBasis}`, { unit })}
                label={t(`loadLabel_${loadBasis}`, { number, unit })}
                inputMode="decimal"
                field={fields.load}
                canDecrease={(set.targetLoadKg ?? 0) > 0}
                onStep={stepLoad}
              />
              <Stepper
                heading={t("setColRir")}
                label={t("rirLabel", { number })}
                inputMode="numeric"
                field={fields.rir}
                canDecrease={(set.targetRir ?? 0) > 0}
                onStep={(direction) =>
                  onUpdate({
                    // No target yet: + starts at 0.
                    targetRir: Math.min(RIR_MAX, Math.max(0, (set.targetRir ?? -1) + direction)),
                  })
                }
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
