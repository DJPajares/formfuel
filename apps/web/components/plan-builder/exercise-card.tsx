"use client";

import { formatRepRange, type LoadUnit, type SetType } from "@formfuel/shared";
import { ArrowDown, ArrowUp, GripVertical, Plus, SlidersHorizontal, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ExerciseDemo } from "@/components/exercise-demo";
import { SetEditor } from "@/components/plan-builder/set-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PlanExerciseDraft } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

const SET_PILL_STYLES: Record<SetType, string> = {
  warmup: "text-set-warmup border-set-warmup/40 bg-set-warmup/10",
  working: "text-set-working border-set-working/40 bg-set-working/10",
  drop: "text-set-drop border-set-drop/40 bg-set-drop/10",
};

const MAX_CUES = 20;

interface ExerciseCardProps {
  item: PlanExerciseDraft;
  index: number;
  total: number;
  unit: LoadUnit;
  /**
   * Where this exercise's rest applies: after each set, after each superset round (the last
   * exercise of a superset), or not at all (any earlier exercise of a superset).
   */
  restMode: "set" | "round" | "none";
  /** Position in its superset ("A1", "A2"), or null when not in one. */
  supersetTag: string | null;
  onChange: (next: PlanExerciseDraft) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onRemove: () => void;
  onOpenMobileSets: () => void;
  onDragStart: (index: number) => void;
  onDragEnd: () => void;
  onDropOn: (targetIndex: number) => void;
}

/** One exercise in a plan day: rest, cues, inline sets on tablet/desktop, sheet trigger on phone. */
export function ExerciseCard({
  item,
  index,
  total,
  unit,
  restMode,
  supersetTag,
  onChange,
  onMove,
  onRemove,
  onOpenMobileSets,
  onDragStart,
  onDragEnd,
  onDropOn,
}: ExerciseCardProps) {
  const t = useTranslations("PlanBuilder");
  const [newCue, setNewCue] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const restId = `rest-${item.id}`;

  function updateCue(cueIndex: number, value: string) {
    const nextCues = item.cues.map((c, idx) => (idx === cueIndex ? value : c));
    onChange({ ...item, cues: nextCues });
  }

  function removeCue(cueIndex: number) {
    onChange({ ...item, cues: item.cues.filter((_, idx) => idx !== cueIndex) });
  }

  function addCue() {
    const trimmed = newCue.trim();
    if (!trimmed || item.cues.length >= MAX_CUES) return;
    onChange({ ...item, cues: [...item.cues, trimmed] });
    setNewCue("");
  }

  return (
    <article className="@container min-w-0">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          onDropOn(index);
        }}
        className={cn(
          "bg-card flex flex-col gap-4 rounded-xl border p-4 transition-colors",
          dragOver && "border-primary bg-surface-raised/50",
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <span
              draggable
              onDragStart={() => onDragStart(index)}
              onDragEnd={() => {
                setDragOver(false);
                onDragEnd();
              }}
              className="text-muted-foreground hidden cursor-grab pt-1 md:inline-flex"
              aria-hidden="true"
            >
              <GripVertical className="size-4" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="flex items-baseline gap-2 text-base font-semibold">
                {supersetTag && (
                  <span className="text-primary text-sm font-semibold tabular-nums">
                    {supersetTag}
                  </span>
                )}
                {item.exercise.name}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {item.exercise.primaryMuscles.map((muscle) => (
                  <span
                    key={muscle}
                    className="bg-muscle-primary/15 text-muscle-primary rounded-md px-2 py-0.5 text-sm font-medium"
                  >
                    {muscle}
                  </span>
                ))}
                <span className="text-muted-foreground text-sm">{item.exercise.equipment}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 lg:size-9"
              focusableWhenDisabled
              disabled={index === 0}
              aria-label={t("moveExerciseUp", { name: item.exercise.name })}
              onClick={() => onMove(index, index - 1)}
            >
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 lg:size-9"
              focusableWhenDisabled
              disabled={index === total - 1}
              aria-label={t("moveExerciseDown", { name: item.exercise.name })}
              onClick={() => onMove(index, index + 1)}
            >
              <ArrowDown className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 lg:size-9"
              aria-label={t("removeExercise", { name: item.exercise.name })}
              onClick={onRemove}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <ExerciseDemo name={item.exercise.name} videoUrl={item.exercise.videoUrl} />

        <div className="grid gap-4 @[30rem]:grid-cols-[9rem_1fr]">
          {restMode === "none" ? (
            <p className="text-muted-foreground text-sm">{t("restSkipped")}</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={restId}>
                {restMode === "round" ? t("restRoundLabel") : t("restSecondsLabel")}
              </Label>
              <Input
                id={restId}
                type="number"
                inputMode="numeric"
                min={0}
                max={3600}
                step={15}
                className="h-11 text-base tabular-nums lg:h-9 lg:text-sm"
                value={item.restSeconds}
                onChange={(event) => {
                  const val = Number.parseInt(event.target.value, 10);
                  onChange({ ...item, restSeconds: Number.isNaN(val) ? 0 : Math.max(0, val) });
                }}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <p className="text-sm leading-none font-medium">{t("cuesLabel")}</p>
            <div className="flex flex-col gap-1.5">
              {item.cues.map((cue, cueIndex) => (
                <div key={`${item.id}-cue-${cueIndex}`} className="flex items-center gap-1.5">
                  <Input
                    type="text"
                    maxLength={200}
                    aria-label={t("cueItemLabel", { number: cueIndex + 1 })}
                    className="h-11 flex-1 text-base lg:h-9 lg:text-sm"
                    value={cue}
                    onChange={(event) => updateCue(cueIndex, event.target.value)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 lg:size-9"
                    aria-label={t("removeCue", { number: cueIndex + 1 })}
                    onClick={() => removeCue(cueIndex)}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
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
                  disabled={item.cues.length >= MAX_CUES}
                  onClick={addCue}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {t("addCueButton")}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Tablet and desktop: inline sets editor */}
        <div className="hidden border-t pt-3 md:block">
          <SetEditor
            sets={item.sets}
            unit={unit}
            onChange={(nextSets) => onChange({ ...item, sets: nextSets })}
          />
        </div>

        {/* Phone: compact set summary + sheet trigger */}
        <div className="flex flex-col gap-2.5 border-t pt-3 md:hidden">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-muted-foreground text-sm font-medium">
              {t("setCount", { count: item.sets.length })}
            </span>
            {item.sets.map((set) => (
              <span
                key={set.id}
                className={cn(
                  "rounded-md border px-2 py-0.5 text-sm font-medium tabular-nums",
                  SET_PILL_STYLES[set.setType],
                )}
              >
                {t("mobileSetPill", {
                  type: t(`setTypeShort_${set.setType}`),
                  reps: formatRepRange(set.repMin, set.repMax),
                })}
              </span>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full gap-2"
            onClick={onOpenMobileSets}
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            {t("editSets")}
          </Button>
        </div>
      </div>
    </article>
  );
}
