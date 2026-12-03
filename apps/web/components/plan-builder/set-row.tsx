"use client";

import {
  formatRepRange,
  type LoadUnit,
  normalizeRepRange,
  SET_LIMITS,
  SET_TYPES,
  type SetType,
  toDisplayLoad,
  toStoredKg,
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
/** One tap of a load stepper: the smallest common plate jump in each unit. */
const LOAD_STEP: Record<LoadUnit, number> = { kg: 2.5, lb: 5 };

/**
 * The set table's columns (set, type, reps, load, RIR, remove), once its container is wide
 * enough; narrower, each set wraps onto two lines.
 */
const SET_GRID =
  "grid grid-cols-[2rem_minmax(0,1fr)_2.75rem] gap-x-1.5 gap-y-2 @[26rem]:grid-cols-[2rem_7.5rem_minmax(0,1fr)_minmax(0,1fr)_3.5rem_2.75rem] @[26rem]:items-center";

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
  const load = set.targetLoadKg !== null ? String(toDisplayLoad(set.targetLoadKg, unit)) : "";

  return {
    reps: {
      value: repsText ?? formatRepRange(set.repMin, set.repMax),
      onChange: (raw: string) => {
        setRepsText(raw);
        const range = parseRepRange(raw);
        if (range) onUpdate(range);
      },
      onBlur: () => setRepsText(null),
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
  };
}

interface SetRowProps {
  set: PlanSetDraft;
  index: number;
  unit: LoadUnit;
  onUpdate: (patch: Partial<PlanSetDraft>) => void;
  onRemove: () => void;
}

/** The set table's column headings, shown once the table is wide enough for columns. */
export function SetTableHeader({ unit }: { unit: LoadUnit }) {
  const t = useTranslations("PlanBuilder");
  const head = "text-muted-foreground text-xs font-bold tracking-wider uppercase";
  return (
    <div aria-hidden="true" className={cn(SET_GRID, "hidden px-1 @[26rem]:grid")}>
      <span className={head}>{t("setColSet")}</span>
      <span className={head}>{t("setColType")}</span>
      <span className={head}>{t("setColReps")}</span>
      <span className={head}>{t("setColLoad", { unit })}</span>
      <span className={head}>{t("setColRir")}</span>
      <span />
    </div>
  );
}

/**
 * One row of the set table (tablet and desktop): type, reps ("8–10"), load and RIR, always in
 * view. Fields keep what the coach types and commit a clean value on blur.
 */
export function SetRow({ set, index, unit, onUpdate, onRemove }: SetRowProps) {
  const t = useTranslations("PlanBuilder");
  const fields = useSetFields(set, unit, onUpdate);
  const number = index + 1;
  const field = "h-11 px-2 text-base tabular-nums lg:h-9 lg:text-sm";

  return (
    <div data-set-row={set.id} className={cn(SET_GRID, "rounded-lg px-1 py-1")}>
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
          aria-label={t("loadLabel", { number, unit })}
          placeholder={t("loadPlaceholder", { unit })}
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
          className="text-muted-foreground h-full w-9 shrink-0 rounded-l-xl rounded-r-none px-0"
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
          className="text-muted-foreground h-full w-9 shrink-0 rounded-l-none rounded-r-xl px-0"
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
 * One set as a card for the phone sets sheet: its type, then reps, load and RIR with − and +
 * steppers. The reps stepper moves the whole range ("6–8" to "7–9").
 */
export function SetStepperCard({
  set,
  index,
  label,
  unit,
  onUpdate,
  onRemove,
}: SetRowProps & { label: string }) {
  const t = useTranslations("PlanBuilder");
  const fields = useSetFields(set, unit, onUpdate);
  const number = index + 1;
  const step = LOAD_STEP[unit];

  function stepLoad(direction: -1 | 1) {
    const current = set.targetLoadKg === null ? 0 : toDisplayLoad(set.targetLoadKg, unit);
    // Snap to the step, so 41 goes to 42.5 or 40 rather than 43.5 or 38.5.
    const next = Math.max(0, (direction > 0 ? Math.floor : Math.ceil)(current / step) * step);
    const target = next === current ? current + direction * step : next;
    const value = Math.max(0, target);
    onUpdate({ targetLoadKg: Math.min(SET_LIMITS.loadKgMax, toStoredKg(value, unit)) });
  }

  return (
    <div
      data-set-row={set.id}
      className="bg-surface-raised/60 flex flex-col gap-2 rounded-2xl border p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <SetTypeSelect
          set={set}
          number={number}
          onUpdate={onUpdate}
          className="h-9 w-auto min-w-32 rounded-full px-3 text-xs font-bold"
        />
        <span className="text-muted-foreground flex-1 text-sm font-medium">{label}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-danger size-11"
          aria-label={t("removeSet", { number })}
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-2">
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
        <Stepper
          heading={unit}
          label={t("loadLabel", { number, unit })}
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
      </div>
    </div>
  );
}
