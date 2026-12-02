"use client";

import { formatRepRange, isMuscle, type LoadUnit } from "@formfuel/shared";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ExerciseDetails, useFormatRest } from "@/components/plan-builder/exercise-details";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { Button } from "@/components/ui/button";
import type { PlanExerciseDraft } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

const DOT_STYLES = { warmup: "bg-set-warmup", working: "bg-set-working", drop: "bg-set-drop" };

interface ExerciseCardProps {
  item: PlanExerciseDraft;
  index: number;
  total: number;
  unit: LoadUnit;
  /** Expanded inline (tablet and desktop). On phone a tap opens the sets sheet instead. */
  open: boolean;
  /** Tablet or desktop width, where the card expands in place. */
  wide: boolean;
  restMode: "set" | "round" | "none";
  /** Position in its superset ("A1", "A2"), or null when not in one. */
  supersetTag: string | null;
  nextName: string | null;
  onToggle: () => void;
  onChange: (next: PlanExerciseDraft) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onRemove: () => void;
  onDragStart: (index: number) => void;
  onDragEnd: () => void;
  onDropOn: (targetIndex: number) => void;
}

/** A short summary of an exercise's prescription: "4 × 6–8" and "RIR 2 · 2:30 rest · +1 warm-up". */
export function usePrescription(item: PlanExerciseDraft, restMode: "set" | "round" | "none") {
  const t = useTranslations("PlanBuilder");
  const formatRest = useFormatRest();
  const working = item.sets.filter((s) => s.setType === "working");
  const first = working[0] ?? item.sets[0];
  const scheme = first
    ? t("cardScheme", {
        count: working.length,
        reps: formatRepRange(first.repMin, first.repMax),
      })
    : t("setCount", { count: 0 });
  const parts: string[] = [];
  if (first?.targetRir !== null && first?.targetRir !== undefined) {
    parts.push(t("cardRir", { rir: first.targetRir }));
  }
  parts.push(
    restMode === "none" ? t("cardNoRest") : t("cardRest", { rest: formatRest(item.restSeconds) }),
  );
  const warmups = item.sets.filter((s) => s.setType === "warmup").length;
  const drops = item.sets.filter((s) => s.setType === "drop").length;
  if (warmups > 0) parts.push(t("cardWarmups", { count: warmups }));
  if (drops > 0) parts.push(t("cardDrops", { count: drops }));
  return { scheme, detail: parts };
}

/**
 * One exercise in the day: its muscle map, name, prescription and set dots in a header that opens
 * the details. Reorder by drag or by the move buttons.
 */
export function ExerciseCard({
  item,
  index,
  total,
  unit,
  open: openProp,
  wide,
  restMode,
  supersetTag,
  nextName,
  onToggle,
  onChange,
  onMove,
  onRemove,
  onDragStart,
  onDragEnd,
  onDropOn,
}: ExerciseCardProps) {
  const open = openProp && wide;
  const t = useTranslations("PlanBuilder");
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
  const [dragOver, setDragOver] = useState(false);
  const { scheme, detail } = usePrescription(item, restMode);
  const muscles = format.list(
    item.exercise.primaryMuscles.map((m) => (isMuscle(m) ? tMuscle(m) : m)),
    { type: "unit" },
  );
  const detailsId = `details-${item.id}`;

  return (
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
        "bg-card min-w-0 rounded-2xl border transition-[border-color,box-shadow] motion-reduce:transition-none",
        supersetTag && "bg-primary/6",
        open && "md:border-border md:shadow-xl md:shadow-black/20",
        dragOver && "border-primary",
      )}
    >
      <div className="flex items-center gap-1 pr-2">
        <span
          draggable
          onDragStart={() => onDragStart(index)}
          onDragEnd={() => {
            setDragOver(false);
            onDragEnd();
          }}
          className="text-muted-foreground/70 hidden cursor-grab self-stretch pl-2 md:flex md:items-center"
          aria-hidden="true"
        >
          <GripVertical className="size-4" />
        </span>
        <Button
          type="button"
          variant="ghost"
          data-exercise-header={item.id}
          // Tablet and desktop expand the card in place; phone opens a dialog sheet.
          {...(wide
            ? { "aria-expanded": open, "aria-controls": open ? detailsId : undefined }
            : { "aria-haspopup": "dialog" as const })}
          onClick={onToggle}
          className="h-auto min-h-18 min-w-0 flex-1 justify-start gap-3 rounded-2xl p-2.5 text-left font-normal whitespace-normal hover:bg-transparent md:gap-4"
        >
          <ExerciseThumb
            primary={item.exercise.primaryMuscles}
            secondary={item.exercise.secondaryMuscles}
            className="h-12 w-16 md:h-14 md:w-19"
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-2">
              {supersetTag && (
                <span className="bg-primary text-primary-foreground rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums">
                  {supersetTag}
                </span>
              )}
              <span className="truncate text-base font-semibold">{item.exercise.name}</span>
              {item.exercise.isCustom && (
                <span className="text-muted-foreground shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold">
                  {t("pickerYours")}
                </span>
              )}
            </span>
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
              <span className="font-semibold tabular-nums md:hidden">{scheme}</span>
              <span className="text-muted-foreground truncate md:hidden">
                {format.list(detail, { type: "unit" })}
              </span>
              <span className="text-muted-foreground hidden truncate md:inline">{muscles}</span>
            </span>
          </span>
          <span className="hidden items-end gap-0.5 self-center sm:flex" aria-hidden="true">
            {item.sets.map((set) => (
              <span key={set.id} className={cn("h-5 w-1.5 rounded-sm", DOT_STYLES[set.setType])} />
            ))}
          </span>
          <span className="hidden w-40 shrink-0 flex-col items-end gap-0.5 md:flex">
            <span className="text-lg font-semibold tabular-nums">{scheme}</span>
            <span className="text-muted-foreground w-full truncate text-right text-xs">
              {format.list(detail, { type: "unit" })}
            </span>
          </span>
          <ChevronDown
            className={cn(
              "text-muted-foreground hidden size-5 shrink-0 transition-transform motion-reduce:transition-none md:block",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        </Button>
      </div>

      {open && (
        <div id={detailsId} className="flex flex-col gap-4 px-4 pt-1 pb-4">
          <ExerciseDetails
            item={item}
            unit={unit}
            restMode={restMode}
            nextName={nextName}
            onChange={onChange}
          />
          <div className="flex items-center justify-end gap-1 border-t pt-3">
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
              className="hover:text-danger h-11 gap-1.5 lg:h-9"
              onClick={onRemove}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {t("removeExerciseShort")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
