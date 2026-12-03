"use client";

import { formatRepRange, type LoadUnit, uuidv7 } from "@formfuel/shared";
import { Plus, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ExerciseDemo } from "@/components/exercise-demo";
import { LastTimeNote } from "@/components/plan-builder/last-time";
import { SetRow, SetStepperCard, SetTableHeader } from "@/components/plan-builder/set-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { PlanExerciseDraft, PlanSetDraft } from "@/lib/plan-types";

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

/** A set's short name: "Warm", "Drop", or the working set's number ("Set 2"). */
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
  /** Phone: each set as a card with steppers. Otherwise a set table. */
  variant: "table" | "phone";
  /** The client this session is for, to show what they did last time. */
  clientId: string | null;
  onChange: (next: PlanExerciseDraft) => void;
}

/** Focuses the first match once React has rendered the change. */
function focusSoon(selector: string) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());
}

const HEADING = "text-muted-foreground text-xs font-bold tracking-wider uppercase";

/**
 * Everything about one exercise in a session: every set in view (a table on tablet and desktop,
 * stepper cards on phone), rest, one-tap reps and RIR for all working sets, form cues and the
 * demo. In the desktop side panel, inline on tablet, and in a bottom sheet on phone.
 */
export function ExerciseDetails({
  item,
  unit,
  restMode,
  nextName,
  variant,
  clientId,
  onChange,
}: ExerciseDetailsProps) {
  const t = useTranslations("PlanBuilder");
  const formatRest = useFormatRest();
  const labels = useSetLabels(item.sets);
  const [newCue, setNewCue] = useState("");
  const [restText, setRestText] = useState<string | null>(null);

  const working = item.sets.filter((s) => s.setType === "working");
  const repValue = REP_PRESETS.find(([lo, hi]) =>
    every(working, (s) => s.repMin === lo && s.repMax === hi),
  );
  const rirValue = RIR_PRESETS.find((n) => every(working, (s) => s.targetRir === n));
  const restId = `rest-${item.id}`;
  const full = item.sets.length >= MAX_SETS;

  function setSets(sets: PlanSetDraft[]) {
    onChange({ ...item, sets });
  }

  function updateSet(id: string, patch: Partial<PlanSetDraft>) {
    setSets(item.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function updateWorking(patch: Partial<PlanSetDraft>) {
    setSets(item.sets.map((s) => (s.setType === "working" ? { ...s, ...patch } : s)));
  }

  function added(set: PlanSetDraft, sets: PlanSetDraft[]) {
    setSets(sets);
    focusSoon(`[data-set-row="${set.id}"] input`);
  }

  /** Adds a copy of the last set: N taps, N more sets of the same shape. */
  function addSameSet() {
    if (full) return;
    const base = item.sets.at(-1);
    const copy: PlanSetDraft = {
      id: uuidv7(),
      setType: base?.setType ?? "working",
      repMin: base?.repMin ?? 8,
      repMax: base?.repMax ?? 12,
      targetLoadKg: base?.targetLoadKg ?? null,
      targetRir: base?.targetRir ?? null,
    };
    added(copy, [...item.sets, copy]);
  }

  function addWarmup() {
    if (full) return;
    const first = working[0];
    const warmup: PlanSetDraft = {
      id: uuidv7(),
      setType: "warmup",
      repMin: first?.repMax ?? 10,
      repMax: first?.repMax ?? 10,
      targetLoadKg: null,
      targetRir: null,
    };
    // After any warm-ups already there, before the working sets.
    const at = item.sets.findIndex((s) => s.setType !== "warmup");
    const index = at === -1 ? item.sets.length : at;
    added(warmup, [...item.sets.slice(0, index), warmup, ...item.sets.slice(index)]);
  }

  function addDrop() {
    if (full) return;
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
    added(drop, [...item.sets, drop]);
  }

  function removeSet(id: string) {
    const index = item.sets.findIndex((s) => s.id === id);
    const next = item.sets.filter((s) => s.id !== id);
    setSets(next);
    // The remove button is gone: focus the set that took its place, or the add button.
    const neighbour = next[Math.min(index, next.length - 1)];
    focusSoon(neighbour ? `[data-set-row="${neighbour.id}"] input` : `[data-add-set="${item.id}"]`);
  }

  function addCue() {
    const trimmed = newCue.trim();
    if (!trimmed || item.cues.length >= MAX_CUES) return;
    onChange({ ...item, cues: [...item.cues, trimmed] });
    setNewCue("");
  }

  return (
    <div className="@container flex min-w-0 flex-col gap-5">
      <LastTimeNote clientId={clientId} exerciseId={item.exerciseId} unit={unit} />

      <section aria-label={t("setsHeading")} className="flex flex-col gap-2">
        {item.sets.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noSets")}</p>
        ) : variant === "phone" ? (
          <div className="flex flex-col gap-2">
            {item.sets.map((set, index) => (
              <SetStepperCard
                key={set.id}
                set={set}
                index={index}
                // The type is on the card already: name only working sets ("Set 2").
                label={set.setType === "working" ? (labels[index] ?? "") : ""}
                unit={unit}
                onUpdate={(patch) => updateSet(set.id, patch)}
                onRemove={() => removeSet(set.id)}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <SetTableHeader unit={unit} />
            {item.sets.map((set, index) => (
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
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            data-add-set={item.id}
            className="text-primary hover:text-primary h-11 flex-1 basis-48 gap-1.5 rounded-xl border-dashed lg:h-10"
            disabled={full}
            onClick={addSameSet}
          >
            <Plus className="size-4" aria-hidden="true" />
            {t("addSameSet")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground h-11 gap-2 lg:h-9"
            disabled={full}
            onClick={addWarmup}
          >
            <span className="bg-set-warmup size-2 rounded-full" aria-hidden="true" />
            {t("addWarmup")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground h-11 gap-2 lg:h-9"
            disabled={full}
            onClick={addDrop}
          >
            <span className="bg-set-drop size-2 rounded-full" aria-hidden="true" />
            {t("addDrop")}
          </Button>
        </div>
      </section>

      <div className="flex flex-col gap-2">
        <p id={`rest-head-${item.id}`} className={HEADING}>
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

      {working.length > 0 && (
        <div className="grid gap-5 @[40rem]:grid-cols-[auto_auto] @[40rem]:justify-start @[40rem]:gap-x-8">
          <div className="flex flex-col gap-2">
            <p id={`reps-${item.id}`} className={HEADING}>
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
            <p id={`rir-${item.id}`} className={HEADING}>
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
        </div>
      )}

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
