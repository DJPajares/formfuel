"use client";

import { formatRepRange, type LoadUnit, type SetType, uuidv7 } from "@formfuel/shared";
import { Plus, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ExerciseDemo } from "@/components/exercise-demo";
import { SetRow } from "@/components/plan-builder/set-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { PlanExerciseDraft, PlanSetDraft } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

/** Set pill colors: the set type is also written on every pill, so color is never the only cue. */
export const SET_PILL_STYLES: Record<SetType, string> = {
  warmup: "bg-set-warmup/12 text-set-warmup",
  working: "bg-set-working/14 text-set-working",
  drop: "bg-set-drop/12 text-set-drop",
};

const REP_PRESETS = [
  [3, 5],
  [6, 8],
  [8, 10],
  [10, 12],
  [12, 15],
  [15, 20],
] as const;
const RIR_PRESETS = [0, 1, 2, 3, 4] as const;
const REST_PRESETS = [60, 90, 120, 150, 180] as const;
const MAX_SETS = 50;
const MAX_CUES = 20;

export const CHIP_CLASS =
  "h-11 min-w-11 rounded-full border border-border px-3.5 text-sm font-semibold tabular-nums text-foreground hover:bg-surface-raised aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground lg:h-9";

/** "90 s", "2 min" or "2:30", for rest chips and card summaries. */
export function useFormatRest() {
  const t = useTranslations("PlanBuilder");
  const format = useFormatter();
  return (seconds: number) => {
    if (seconds < 120) return t("restSeconds", { seconds });
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return rest === 0
      ? t("restMinutes", { minutes })
      : t("restMinSec", { minutes, seconds: format.number(rest, { minimumIntegerDigits: 2 }) });
  };
}

/** The label on a set pill: "Warm", "Drop", or the working set's number ("Set 2"). */
export function useSetLabels(sets: readonly PlanSetDraft[]): string[] {
  const t = useTranslations("PlanBuilder");
  return sets.map((set, index) => {
    if (set.setType !== "working") return t(`setPillShort_${set.setType}`);
    const number = sets.slice(0, index + 1).filter((s) => s.setType === "working").length;
    return t("setPillWorking", { number });
  });
}

function every<T>(items: readonly T[], test: (item: T) => boolean): boolean {
  return items.length > 0 && items.every(test);
}

interface ExerciseDetailsProps {
  item: PlanExerciseDraft;
  unit: LoadUnit;
  /** Where rest applies: after each set, after each superset round, or not at all. */
  restMode: "set" | "round" | "none";
  /** The next exercise in the superset, when this one leads straight into it. */
  nextName: string | null;
  onChange: (next: PlanExerciseDraft) => void;
}

/**
 * Everything about one exercise in a day: its sets as pills (pick one to edit its type, reps, load
 * and RIR), one-tap reps, RIR and rest for all working sets, form cues and the demo link. Inline
 * on tablet and desktop, in a bottom sheet on phone.
 */
export function ExerciseDetails({
  item,
  unit,
  restMode,
  nextName,
  onChange,
}: ExerciseDetailsProps) {
  const t = useTranslations("PlanBuilder");
  const formatRest = useFormatRest();
  const labels = useSetLabels(item.sets);
  const [selectedId, setSelectedId] = useState<string | null>(item.sets[0]?.id ?? null);
  const [newCue, setNewCue] = useState("");
  const [restText, setRestText] = useState<string | null>(null);

  const selectedIndex = item.sets.findIndex((s) => s.id === selectedId);
  const selected = selectedIndex >= 0 ? item.sets[selectedIndex] : undefined;
  const working = item.sets.filter((s) => s.setType === "working");
  const repValue = REP_PRESETS.find(([lo, hi]) =>
    every(working, (s) => s.repMin === lo && s.repMax === hi),
  );
  const rirValue = RIR_PRESETS.find((n) => every(working, (s) => s.targetRir === n));
  const restId = `rest-${item.id}`;

  function setSets(sets: PlanSetDraft[]) {
    onChange({ ...item, sets });
  }

  function updateWorking(patch: Partial<PlanSetDraft>) {
    setSets(item.sets.map((s) => (s.setType === "working" ? { ...s, ...patch } : s)));
  }

  /** Adds a copy of the picked set (or the last set) right after it: N taps, N sets of one shape. */
  function addSameSet() {
    if (item.sets.length >= MAX_SETS) return;
    const base = selected ?? item.sets.at(-1);
    const copy: PlanSetDraft = {
      id: uuidv7(),
      setType: base?.setType ?? "working",
      repMin: base?.repMin ?? 8,
      repMax: base?.repMax ?? 12,
      targetLoadKg: base?.targetLoadKg ?? null,
      targetRir: base?.targetRir ?? null,
    };
    const at = selected ? selectedIndex + 1 : item.sets.length;
    setSets([...item.sets.slice(0, at), copy, ...item.sets.slice(at)]);
    setSelectedId(copy.id);
  }

  function addWarmup() {
    if (item.sets.length >= MAX_SETS) return;
    const first = working[0];
    const warmup: PlanSetDraft = {
      id: uuidv7(),
      setType: "warmup",
      repMin: first?.repMax ?? 10,
      repMax: first?.repMax ?? 10,
      targetLoadKg: null,
      targetRir: null,
    };
    setSets([warmup, ...item.sets]);
    setSelectedId(warmup.id);
  }

  function addDrop() {
    if (item.sets.length >= MAX_SETS) return;
    const last = working.at(-1);
    const reps = last?.repMax ?? 12;
    const drop: PlanSetDraft = {
      id: uuidv7(),
      setType: "drop",
      repMin: reps,
      repMax: reps + 4,
      targetLoadKg: null,
      targetRir: last?.targetRir ?? null,
    };
    setSets([...item.sets, drop]);
    setSelectedId(drop.id);
  }

  function removeSet(id: string) {
    const index = item.sets.findIndex((s) => s.id === id);
    const next = item.sets.filter((s) => s.id !== id);
    setSets(next);
    setSelectedId(next[Math.min(index, next.length - 1)]?.id ?? null);
  }

  function addCue() {
    const trimmed = newCue.trim();
    if (!trimmed || item.cues.length >= MAX_CUES) return;
    onChange({ ...item, cues: [...item.cues, trimmed] });
    setNewCue("");
  }

  return (
    <div className="@container flex min-w-0 flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {item.sets.map((set, index) => {
            const label = labels[index] ?? "";
            const reps = formatRepRange(set.repMin, set.repMax);
            return (
              <Button
                key={set.id}
                type="button"
                variant="ghost"
                aria-pressed={set.id === selectedId}
                aria-label={t("setPillLabel", { label, reps })}
                onClick={() => setSelectedId(set.id)}
                className={cn(
                  "h-13 min-w-15 flex-col gap-0 rounded-2xl px-3 motion-safe:transition-transform motion-safe:hover:-translate-y-0.5",
                  "aria-pressed:ring-foreground aria-pressed:ring-2",
                  SET_PILL_STYLES[set.setType],
                )}
              >
                <span className="text-[0.7rem] font-bold tracking-wider uppercase">{label}</span>
                <span className="text-base font-semibold tabular-nums">{reps}</span>
              </Button>
            );
          })}
          <Button
            type="button"
            variant="outline"
            className="h-13 min-w-13 rounded-2xl border-dashed"
            disabled={item.sets.length >= MAX_SETS}
            aria-label={t("addSameSetLabel")}
            onClick={addSameSet}
          >
            <Plus className="size-5" aria-hidden="true" />
          </Button>
          <span className="flex-1" />
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground h-11 gap-2 lg:h-9"
            disabled={item.sets.length >= MAX_SETS}
            onClick={addWarmup}
          >
            <span className="bg-set-warmup size-2 rounded-full" aria-hidden="true" />
            {t("addWarmup")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground h-11 gap-2 lg:h-9"
            disabled={item.sets.length >= MAX_SETS}
            onClick={addDrop}
          >
            <span className="bg-set-drop size-2 rounded-full" aria-hidden="true" />
            {t("addDrop")}
          </Button>
        </div>

        {item.sets.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noSets")}</p>
        ) : (
          selected && (
            <div className="bg-surface-raised/60 rounded-2xl p-3">
              <SetRow
                key={selected.id}
                set={selected}
                index={selectedIndex}
                unit={unit}
                onUpdate={(patch) =>
                  setSets(item.sets.map((s) => (s.id === selected.id ? { ...s, ...patch } : s)))
                }
                onRemove={() => removeSet(selected.id)}
              />
            </div>
          )
        )}
      </div>

      <div className="grid gap-5 @[40rem]:grid-cols-[auto_auto] @[40rem]:justify-start @[40rem]:gap-x-8">
        <div className="flex flex-col gap-2">
          <p
            id={`reps-${item.id}`}
            className="text-muted-foreground text-xs font-bold tracking-wider uppercase"
          >
            {t("repsHeading")}
          </p>
          <ToggleGroup
            aria-labelledby={`reps-${item.id}`}
            value={repValue ? [repValue.join("-")] : []}
            onValueChange={(value: string[]) => {
              const preset = REP_PRESETS.find((p) => p.join("-") === value[0]);
              if (preset) updateWorking({ repMin: preset[0], repMax: preset[1] });
            }}
            className="flex w-full flex-wrap gap-1.5"
          >
            {REP_PRESETS.map(([lo, hi]) => (
              <ToggleGroupItem key={lo} value={`${lo}-${hi}`} className={CHIP_CLASS}>
                {formatRepRange(lo, hi)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex flex-col gap-2">
          <p
            id={`rir-${item.id}`}
            className="text-muted-foreground text-xs font-bold tracking-wider uppercase"
          >
            {t("rirHeading")}
          </p>
          <ToggleGroup
            aria-labelledby={`rir-${item.id}`}
            value={rirValue === undefined ? [] : [String(rirValue)]}
            onValueChange={(value: string[]) =>
              updateWorking({ targetRir: value[0] === undefined ? null : Number(value[0]) })
            }
            className="flex flex-wrap gap-1.5"
          >
            {RIR_PRESETS.map((n) => (
              <ToggleGroupItem
                key={n}
                value={String(n)}
                aria-label={t("rirOptionLabel", { rir: n })}
                className={CHIP_CLASS}
              >
                {n}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex flex-col gap-2 @[40rem]:col-span-2">
          <p
            id={`rest-head-${item.id}`}
            className="text-muted-foreground text-xs font-bold tracking-wider uppercase"
          >
            {restMode === "round" ? t("restRoundHeading") : t("restHeading")}
          </p>
          {restMode === "none" ? (
            <p className="text-muted-foreground text-sm">
              {t("restSkippedInto", { name: nextName ?? "" })}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <ToggleGroup
                aria-labelledby={`rest-head-${item.id}`}
                value={
                  (REST_PRESETS as readonly number[]).includes(item.restSeconds)
                    ? [String(item.restSeconds)]
                    : []
                }
                onValueChange={(value: string[]) => {
                  if (value[0] === undefined) return;
                  setRestText(null);
                  onChange({ ...item, restSeconds: Number(value[0]) });
                }}
                className="flex flex-wrap gap-1.5"
              >
                {REST_PRESETS.map((n) => (
                  <ToggleGroupItem key={n} value={String(n)} className={CHIP_CLASS}>
                    {formatRest(n)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Input
                id={restId}
                type="number"
                inputMode="numeric"
                min={0}
                max={3600}
                step={15}
                aria-label={t("restOtherLabel")}
                placeholder={t("restOtherPlaceholder")}
                className="h-11 w-24 rounded-full text-center text-base tabular-nums lg:h-9 lg:text-sm"
                value={restText ?? String(item.restSeconds)}
                onChange={(event) => {
                  setRestText(event.target.value);
                  const val = Number.parseInt(event.target.value, 10);
                  if (!Number.isNaN(val)) {
                    onChange({ ...item, restSeconds: Math.min(3600, Math.max(0, val)) });
                  }
                }}
                onBlur={() => setRestText(null)}
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t pt-4">
        <p className="text-muted-foreground text-xs font-bold tracking-wider uppercase">
          {t("cuesLabel")}
        </p>
        <ul className="flex flex-col gap-1.5">
          {item.cues.map((cue, cueIndex) => (
            <li key={`${item.id}-cue-${cueIndex}`} className="flex items-center gap-1.5">
              <Input
                type="text"
                maxLength={200}
                aria-label={t("cueItemLabel", { number: cueIndex + 1 })}
                className="h-11 flex-1 border-transparent bg-transparent text-base hover:bg-surface-raised focus-visible:bg-surface-raised lg:h-9 lg:text-sm"
                value={cue}
                onChange={(event) =>
                  onChange({
                    ...item,
                    cues: item.cues.map((c, idx) => (idx === cueIndex ? event.target.value : c)),
                  })
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 lg:size-9"
                aria-label={t("removeCue", { number: cueIndex + 1 })}
                onClick={() =>
                  onChange({ ...item, cues: item.cues.filter((_, idx) => idx !== cueIndex) })
                }
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-1.5">
          <Input
            type="text"
            maxLength={200}
            value={newCue}
            onChange={(event) => setNewCue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addCue();
              }
            }}
            placeholder={t("addCuePlaceholder")}
            aria-label={t("addCuePlaceholder")}
            className="h-11 flex-1 text-base lg:h-9 lg:text-sm"
          />
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 gap-1 lg:h-9"
            disabled={item.cues.length >= MAX_CUES || newCue.trim().length === 0}
            onClick={addCue}
          >
            <Plus className="size-4" aria-hidden="true" />
            {t("addCueButton")}
          </Button>
        </div>
        <ExerciseDemo name={item.exercise.name} videoUrl={item.exercise.videoUrl} />
      </div>
    </div>
  );
}
