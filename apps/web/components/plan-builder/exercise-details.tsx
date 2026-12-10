"use client";

import {
  defaultPrescription,
  formatDuration,
  formatRepRange,
  isTrackingMode,
  loadBasisOf,
  type LoadUnit,
  normalizeRepRange,
  TRACKING_MODES,
  type TrackingMode,
  trackingModeOf,
  uuidv7,
  WORKOUT_SECTIONS,
  isWorkoutSection,
  type WorkoutSection,
} from "@formfuel/shared";
import { Plus, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ExerciseDemo } from "@/components/exercise-demo";
import { ClientAvailableAtNote, LastTimeNote } from "@/components/plan-builder/last-time";
import { SetRow, SetStepperCard, SetTableHeader } from "@/components/plan-builder/set-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
export const REST_PRESETS = [30, 60, 90, 120, 180] as const;
const SHORT_DURATION_PRESETS = [20, 30, 45, 60, 90, 120] as const;
// Machine cardio: short intervals (sprints) and steady blocks.
const CARDIO_DURATION_PRESETS = [20, 30, 60, 300, 600, 900, 1200, 1800, 2700] as const;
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
  /** The section it shows in: the one chosen, else the one worked out from its place. */
  section: WorkoutSection;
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
 * Everything about one exercise in a session: tracking mode, sets (a table on tablet and desktop,
 * stepper cards on phone), rest, one-tap presets, form cues and the demo.
 */
export function ExerciseDetails({
  item,
  unit,
  restMode,
  nextName,
  section,
  variant,
  clientId,
  onChange,
}: ExerciseDetailsProps) {
  const t = useTranslations("PlanBuilder");
  const tSection = useTranslations("WorkoutSections");
  const formatRest = useFormatRest();
  const [newCue, setNewCue] = useState("");
  const [restText, setRestText] = useState<string | null>(null);

  const trackingMode = trackingModeOf(item.sets, item.exercise, item.trackingMode);

  const working = item.sets.filter((s) => s.setType === "working");
  const repTargetSets = working.length > 0 ? working : item.sets;
  const repValue = REP_PRESETS.find(([lo, hi]) =>
    every(repTargetSets, (s) => s.repMin === lo && s.repMax === hi),
  );
  const rirValue = RIR_PRESETS.find((n) => every(working, (s) => s.targetRir === n));
  const durationPresets =
    item.exercise.category === "cardio" && item.exercise.equipment !== "bodyweight"
      ? CARDIO_DURATION_PRESETS
      : SHORT_DURATION_PRESETS;
  const durationValue = durationPresets.find((secs) =>
    every(item.sets, (s) => s.targetDurationSeconds === secs),
  );
  const restId = `rest-${item.id}`;
  const restIsPreset = (REST_PRESETS as readonly number[]).includes(item.restSeconds);
  const full = item.sets.length >= MAX_SETS;

  function setSets(sets: PlanSetDraft[]) {
    onChange({ ...item, sets });
  }

  function switchMode(nextMode: TrackingMode) {
    if (nextMode === trackingMode) return;
    const preset = defaultPrescription(item.exercise);
    if (nextMode === "duration") {
      const fallbackSeconds = preset.targetDurationSeconds ?? 30;
      onChange({
        ...item,
        trackingMode: nextMode,
        sets: item.sets.map((s) => ({
          ...s,
          setType: "working",
          repMin: 0,
          repMax: 0,
          targetLoadKg: null,
          targetRir: null,
          targetDurationSeconds: s.targetDurationSeconds ?? fallbackSeconds,
        })),
      });
      return;
    }
    if (nextMode === "reps") {
      onChange({
        ...item,
        trackingMode: nextMode,
        sets: item.sets.map((s) => ({
          ...s,
          ...normalizeRepRange(s.repMin > 0 ? s.repMin : 10, s.repMax > 0 ? s.repMax : 12),
          targetLoadKg: null,
          targetRir: null,
          targetDurationSeconds: null,
        })),
      });
      return;
    }
    onChange({
      ...item,
      trackingMode: nextMode,
      sets: item.sets.map((s) => ({
        ...s,
        ...normalizeRepRange(s.repMin > 0 ? s.repMin : 8, s.repMax > 0 ? s.repMax : 10),
        targetDurationSeconds: null,
      })),
    });
  }

  function updateSet(id: string, patch: Partial<PlanSetDraft>) {
    setSets(item.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function updateWorking(patch: Partial<PlanSetDraft>) {
    if (working.length > 0) {
      setSets(item.sets.map((s) => (s.setType === "working" ? { ...s, ...patch } : s)));
    } else {
      setSets(item.sets.map((s) => ({ ...s, ...patch })));
    }
  }

  function added(set: PlanSetDraft, sets: PlanSetDraft[]) {
    setSets(sets);
    // On phone, focus stays on the button, so the keyboard doesn't cover the sheet.
    if (variant !== "phone") focusSoon(`[data-set-row="${set.id}"] input`);
  }

  /** Adds a copy of the last set: N taps, N more sets of the same shape. */
  function addSameSet() {
    if (full) return;
    const base = item.sets.at(-1);
    const preset = defaultPrescription(item.exercise);
    const copy: PlanSetDraft =
      trackingMode === "duration"
        ? {
            id: uuidv7(),
            setType: "working",
            repMin: 0,
            repMax: 0,
            targetLoadKg: null,
            targetRir: null,
            targetDurationSeconds:
              base?.targetDurationSeconds ?? preset.targetDurationSeconds ?? 30,
          }
        : {
            id: uuidv7(),
            setType: base?.setType ?? preset.setType,
            repMin: base?.repMin && base.repMin > 0 ? base.repMin : 8,
            repMax: base?.repMax && base.repMax > 0 ? base.repMax : 12,
            targetLoadKg: trackingMode === "reps_load" ? (base?.targetLoadKg ?? null) : null,
            targetRir: trackingMode === "reps_load" ? (base?.targetRir ?? null) : null,
            targetDurationSeconds: null,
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
      targetDurationSeconds: null,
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
      targetDurationSeconds: null,
    };
    added(drop, [...item.sets, drop]);
  }

  function removeSet(id: string) {
    const index = item.sets.findIndex((s) => s.id === id);
    const next = item.sets.filter((s) => s.id !== id);
    setSets(next);
    // The remove button is gone: focus the set that took its place, or the add button.
    const neighbour = next[Math.min(index, next.length - 1)];
    focusSoon(
      neighbour && variant !== "phone"
        ? `[data-set-row="${neighbour.id}"] input`
        : `[data-add-set="${item.id}"]`,
    );
  }

  function addCue() {
    const trimmed = newCue.trim();
    if (!trimmed || item.cues.length >= MAX_CUES) return;
    onChange({ ...item, cues: [...item.cues, trimmed] });
    setNewCue("");
  }

  return (
    <div className="@container flex min-w-0 flex-col gap-5">
      {/* Right under the exercise's name, so the demo is the first thing to reach, not the last. */}
      <ExerciseDemo
        name={item.exercise.name}
        videoUrl={item.exercise.videoUrl}
        animationClip={item.exercise.animationClip}
      />
      <LastTimeNote clientId={clientId} exerciseId={item.exerciseId} unit={unit} />
      <ClientAvailableAtNote clientId={clientId} exerciseId={item.exerciseId} />

      <div className="flex flex-col gap-2">
        <p id={`section-head-${item.id}`} className={HEADING}>
          {t("sectionHeading")}
        </p>
        <ToggleGroup
          aria-labelledby={`section-head-${item.id}`}
          aria-describedby={item.section ? undefined : `section-hint-${item.id}`}
          value={[section]}
          onValueChange={(value: string[]) => {
            // Picking the section it already shows in still saves it, so it stops being a guess.
            const next = value[0] ?? section;
            if (isWorkoutSection(next)) onChange({ ...item, section: next });
          }}
          className="flex flex-wrap gap-1.5"
        >
          {WORKOUT_SECTIONS.map((s) => (
            <ToggleGroupItem key={s} value={s} className={CHIP_CLASS}>
              {tSection(s)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {!item.section && (
          <p id={`section-hint-${item.id}`} className="text-muted-foreground text-xs">
            {t("sectionAutoHint")}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <p id={`mode-head-${item.id}`} className={HEADING}>
          {t("trackingModeHeading")}
        </p>
        <ToggleGroup
          aria-labelledby={`mode-head-${item.id}`}
          value={[trackingMode]}
          onValueChange={(value: string[]) => {
            const next = value[0];
            if (next && isTrackingMode(next)) switchMode(next);
          }}
          className="flex flex-wrap gap-1.5"
        >
          {TRACKING_MODES.map((m) => (
            <ToggleGroupItem key={m} value={m} className={CHIP_CLASS}>
              {t(`trackingMode_${m}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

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
                unit={unit}
                mode={trackingMode}
                loadBasis={loadBasisOf(item.exercise.equipment)}
                onUpdate={(patch) => updateSet(set.id, patch)}
                onRemove={() => removeSet(set.id)}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <SetTableHeader
              unit={unit}
              mode={trackingMode}
              loadBasis={loadBasisOf(item.exercise.equipment)}
            />
            {item.sets.map((set, index) => (
              <SetRow
                key={set.id}
                set={set}
                index={index}
                unit={unit}
                mode={trackingMode}
                loadBasis={loadBasisOf(item.exercise.equipment)}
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
            {item.sets.length === 0 ? t("addFirstSet") : t("addSameSet")}
          </Button>
          {trackingMode !== "duration" && (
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
          )}
          {trackingMode === "reps_load" && (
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
          )}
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
              value={restIsPreset ? [String(item.restSeconds)] : []}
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
              // A preset shows as its chip; the box holds only a time of the coach's own.
              value={restText ?? (restIsPreset ? "" : String(item.restSeconds))}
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
        {/* Intervals: the rest is an easy pace, not a stop. Offered on timed sets, where it fits. */}
        {restMode !== "none" && (trackingMode === "duration" || item.activeRest) && (
          <div className="bg-surface-raised/60 flex min-h-12 items-center justify-between gap-3 rounded-xl px-3.5 py-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              <Label
                htmlFor={`active-rest-${item.id}`}
                className="text-base font-medium md:text-sm"
              >
                {t("activeRestLabel")}
              </Label>
              <p id={`active-rest-hint-${item.id}`} className="text-muted-foreground text-sm">
                {t("activeRestHint")}
              </p>
            </div>
            <Switch
              id={`active-rest-${item.id}`}
              size="lg"
              aria-describedby={`active-rest-hint-${item.id}`}
              checked={item.activeRest}
              onCheckedChange={(checked) => onChange({ ...item, activeRest: checked })}
            />
          </div>
        )}
      </div>

      {trackingMode === "duration" && item.sets.length > 0 && (
        <div className="flex flex-col gap-2">
          <p id={`dur-${item.id}`} className={HEADING}>
            {t("durationHeading")}
          </p>
          <ToggleGroup
            aria-labelledby={`dur-${item.id}`}
            value={durationValue === undefined ? [] : [String(durationValue)]}
            onValueChange={(value: string[]) => {
              if (value[0] !== undefined) {
                setSets(item.sets.map((s) => ({ ...s, targetDurationSeconds: Number(value[0]) })));
              }
            }}
            className="flex flex-wrap gap-1.5"
          >
            {durationPresets.map((secs) => (
              <ToggleGroupItem key={secs} value={String(secs)} className={CHIP_CLASS}>
                {formatDuration(secs)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}

      {trackingMode !== "duration" && item.sets.length > 0 && (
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

          {trackingMode === "reps_load" && working.length > 0 && (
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
          )}
        </div>
      )}

      <div className="flex flex-col gap-2 border-t pt-4">
        <p className="text-muted-foreground text-xs font-bold tracking-wider uppercase">
          {t("cuesLabel")}
        </p>
        <ul className="flex flex-col gap-1.5">
          {item.cues.map((cue, cueIndex) => (
            <li key={`${item.id}-cue-${cueIndex}`} className="flex items-start gap-1.5">
              {/* Wraps, so a long cue reads in full; a cue stays one line of text. */}
              <Textarea
                rows={1}
                maxLength={200}
                aria-label={t("cueItemLabel", { number: cueIndex + 1 })}
                className="hover:bg-surface-raised focus-visible:bg-surface-raised min-h-11 flex-1 resize-none border-transparent bg-transparent py-2.5 text-base lg:min-h-9 lg:py-1.5 lg:text-sm dark:bg-transparent"
                value={cue}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                  }
                }}
                onChange={(event) =>
                  onChange({
                    ...item,
                    cues: item.cues.map((c, idx) =>
                      idx === cueIndex ? event.target.value.replaceAll("\n", " ") : c,
                    ),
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
      </div>
    </div>
  );
}
