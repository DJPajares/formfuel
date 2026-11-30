"use client";

import {
  createSetBatch,
  type LoadUnit,
  normalizeRepRange,
  SET_LIMITS,
  SET_TYPES,
  type SetType,
  toDisplayLoad,
  toStoredKg,
  uuidv7,
} from "@formfuel/shared";
import { Plus, Trash2 } from "lucide-react";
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

const MAX_SETS = 50;
const BATCH_COUNTS = [1, 2, 3, 4, 5, 6] as const;

/** Set type options with translated labels, for the Select `items` prop. */
function useSetTypeItems(): { value: SetType; label: string }[] {
  const t = useTranslations("PlanBuilder");
  return SET_TYPES.map((type) => ({ value: type, label: t(`setType_${type}`) }));
}

interface SetRowProps {
  set: PlanSetDraft;
  index: number;
  unit: LoadUnit;
  onUpdate: (patch: Partial<PlanSetDraft>) => void;
  onRemove: () => void;
}

/** Single set row with local string inputs while editing so mid-keystroke values never snap. */
function SetRow({ set, index, unit, onUpdate, onRemove }: SetRowProps) {
  const t = useTranslations("PlanBuilder");
  const setTypeItems = useSetTypeItems();
  const formattedLoad =
    set.targetLoadKg !== null ? String(toDisplayLoad(set.targetLoadKg, unit)) : "";

  const [repMinText, setRepMinText] = useState<string | null>(null);
  const [repMaxText, setRepMaxText] = useState<string | null>(null);
  const [loadText, setLoadText] = useState<string | null>(null);
  const [rirText, setRirText] = useState<string | null>(null);

  function commitReps(nextMinStr: string, nextMaxStr: string) {
    const parsedMin = Number.parseInt(nextMinStr, 10);
    const parsedMax = Number.parseInt(nextMaxStr, 10);
    const { repMin, repMax } = normalizeRepRange(
      Number.isNaN(parsedMin) ? set.repMin : Math.min(500, parsedMin),
      Number.isNaN(parsedMax) ? set.repMax : Math.min(500, parsedMax),
    );
    setRepMinText(null);
    setRepMaxText(null);
    onUpdate({ repMin, repMax });
  }

  function commitLoad(raw: string) {
    const trimmed = raw.trim();
    setLoadText(null);
    if (!trimmed) {
      onUpdate({ targetLoadKg: null });
      return;
    }
    const num = Number.parseFloat(trimmed);
    if (!Number.isNaN(num) && num >= 0) {
      onUpdate({ targetLoadKg: Math.min(SET_LIMITS.loadKgMax, toStoredKg(num, unit)) });
    }
  }

  function commitRir(raw: string) {
    const trimmed = raw.trim();
    setRirText(null);
    if (!trimmed) {
      onUpdate({ targetRir: null });
      return;
    }
    const num = Number.parseInt(trimmed, 10);
    if (!Number.isNaN(num) && num >= 0) {
      onUpdate({ targetRir: Math.min(10, num) });
    }
  }

  const number = index + 1;

  return (
    <div className="bg-surface-raised/60 grid grid-cols-2 items-end gap-2 rounded-lg border p-3 @[34rem]:grid-cols-[2rem_7.5rem_1fr_5.5rem_4.5rem_2.75rem] @[34rem]:items-center @[34rem]:border-0 @[34rem]:bg-transparent @[34rem]:p-0">
      <div className="flex items-center justify-between @[34rem]:justify-start">
        <span className="text-muted-foreground text-sm font-medium tabular-nums">{number}</span>
      </div>

      <div className="flex items-center justify-end @[34rem]:hidden">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t("removeSet", { number })}
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="col-span-2 flex flex-col gap-1 @[34rem]:col-span-1">
        <span className="text-muted-foreground text-sm @[34rem]:hidden">{t("setColType")}</span>
        <Select
          items={setTypeItems}
          value={set.setType}
          onValueChange={(setType) => {
            if (setType) onUpdate({ setType });
          }}
        >
          <SelectTrigger
            aria-label={t("setTypeLabel", { number })}
            className={cn("w-full rounded-md font-medium", SET_TYPE_STYLES[set.setType])}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {setTypeItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="col-span-2 grid grid-cols-2 gap-1.5 @[34rem]:col-span-1">
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm @[34rem]:hidden">
            {t("repMinPlaceholder")}
          </span>
          <Input
            type="text"
            inputMode="numeric"
            aria-label={t("repMinLabel", { number })}
            placeholder={t("repMinPlaceholder")}
            className="h-11 text-base tabular-nums lg:h-9 lg:text-sm"
            value={repMinText ?? String(set.repMin)}
            onChange={(event) => {
              const raw = event.target.value;
              setRepMinText(raw);
              const parsed = Number.parseInt(raw, 10);
              if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= set.repMax) {
                onUpdate({ repMin: Math.min(500, parsed) });
              }
            }}
            onBlur={(event) => commitReps(event.target.value, repMaxText ?? String(set.repMax))}
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm @[34rem]:hidden">
            {t("repMaxPlaceholder")}
          </span>
          <Input
            type="text"
            inputMode="numeric"
            aria-label={t("repMaxLabel", { number })}
            placeholder={t("repMaxPlaceholder")}
            className="h-11 text-base tabular-nums lg:h-9 lg:text-sm"
            value={repMaxText ?? String(set.repMax)}
            onChange={(event) => {
              const raw = event.target.value;
              setRepMaxText(raw);
              const parsed = Number.parseInt(raw, 10);
              if (!Number.isNaN(parsed) && parsed >= set.repMin) {
                onUpdate({ repMax: Math.min(500, parsed) });
              }
            }}
            onBlur={(event) => commitReps(repMinText ?? String(set.repMin), event.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-sm @[34rem]:hidden">
          {t("setColLoad", { unit })}
        </span>
        <Input
          type="text"
          inputMode="decimal"
          aria-label={t("loadLabel", { number, unit })}
          placeholder={t("loadPlaceholder", { unit })}
          className="h-11 text-base tabular-nums lg:h-9 lg:text-sm"
          value={loadText ?? formattedLoad}
          onChange={(event) => {
            const raw = event.target.value;
            setLoadText(raw);
            const trimmed = raw.trim();
            if (!trimmed) {
              onUpdate({ targetLoadKg: null });
            } else if (!trimmed.endsWith(".")) {
              const num = Number.parseFloat(trimmed);
              if (!Number.isNaN(num) && num >= 0) {
                onUpdate({ targetLoadKg: Math.min(SET_LIMITS.loadKgMax, toStoredKg(num, unit)) });
              }
            }
          }}
          onBlur={(event) => commitLoad(event.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-sm @[34rem]:hidden">{t("setColRir")}</span>
        <Input
          type="text"
          inputMode="numeric"
          aria-label={t("rirLabel", { number })}
          placeholder={t("rirPlaceholder")}
          className="h-11 text-base tabular-nums lg:h-9 lg:text-sm"
          value={rirText ?? (set.targetRir !== null ? String(set.targetRir) : "")}
          onChange={(event) => {
            const raw = event.target.value;
            setRirText(raw);
            const trimmed = raw.trim();
            if (!trimmed) {
              onUpdate({ targetRir: null });
            } else {
              const num = Number.parseInt(trimmed, 10);
              if (!Number.isNaN(num) && num >= 0 && num <= 10) {
                onUpdate({ targetRir: num });
              }
            }
          }}
          onBlur={(event) => commitRir(event.target.value)}
        />
      </div>

      <div className="hidden justify-end @[34rem]:flex">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 lg:size-9"
          aria-label={t("removeSet", { number })}
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

interface SetEditorProps {
  sets: PlanSetDraft[];
  unit: LoadUnit;
  onChange: (nextSets: PlanSetDraft[]) => void;
}

/** Editable set list with set type badges, rep ranges, optional load/RIR, and "Add N sets". */
export function SetEditor({ sets, unit, onChange }: SetEditorProps) {
  const t = useTranslations("PlanBuilder");
  const [batchCount, setBatchCount] = useState<number>(3);
  const [batchType, setBatchType] = useState<SetType>("working");
  const setTypeItems = useSetTypeItems();
  const batchCountItems = BATCH_COUNTS.map((count) => ({
    value: count as number,
    label: t("addSetsCount", { count }),
  }));

  function updateSet(id: string, patch: Partial<PlanSetDraft>) {
    onChange(sets.map((set) => (set.id === id ? { ...set, ...patch } : set)));
  }

  function removeSet(id: string) {
    onChange(sets.filter((set) => set.id !== id));
  }

  function addBatch() {
    const remaining = Math.max(0, MAX_SETS - sets.length);
    if (remaining === 0) return;
    const last = sets.at(-1);
    const template = {
      setType: batchType,
      repMin: last?.repMin ?? 8,
      repMax: last?.repMax ?? 12,
      targetLoadKg: last?.targetLoadKg ?? null,
      targetRir: last?.targetRir ?? null,
    };
    onChange([...sets, ...createSetBatch(template, Math.min(batchCount, remaining), uuidv7)]);
  }

  return (
    <div className="@container flex flex-col gap-3">
      {sets.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("noSets")}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="text-muted-foreground hidden grid-cols-[2rem_7.5rem_1fr_5.5rem_4.5rem_2.75rem] items-center gap-2 px-1 text-sm font-medium @[34rem]:grid">
            <span>{t("setColNumber")}</span>
            <span>{t("setColType")}</span>
            <span>{t("setColReps")}</span>
            <span>{t("setColLoad", { unit })}</span>
            <span>{t("setColRir")}</span>
            <span className="sr-only">{t("setColActions")}</span>
          </div>

          {sets.map((set, index) => (
            <SetRow
              key={set.id}
              set={set}
              index={index}
              unit={unit}
              onUpdate={(patch) => updateSet(set.id, patch)}
              onRemove={() => removeSet(set.id)}
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Select
          items={batchCountItems}
          value={batchCount}
          onValueChange={(count) => {
            if (count) setBatchCount(count);
          }}
        >
          <SelectTrigger aria-label={t("addSetsCountLabel")} className="rounded-md">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {batchCountItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          items={setTypeItems}
          value={batchType}
          onValueChange={(type) => {
            if (type) setBatchType(type);
          }}
        >
          <SelectTrigger aria-label={t("addSetsTypeLabel")} className="rounded-md">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {setTypeItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="outline"
          className="h-11 gap-1.5 lg:h-9"
          disabled={sets.length >= MAX_SETS}
          onClick={addBatch}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("addSetsButton", { count: batchCount })}
        </Button>
      </div>
    </div>
  );
}
