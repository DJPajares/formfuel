"use client";

import {
  formatDuration,
  formatRepRange,
  isMuscle,
  type LoadUnit,
  type WorkoutSection,
} from "@formfuel/shared";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Link2,
  Trash2,
  Unlink2,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ExerciseDetails, useFormatRest } from "@/components/plan-builder/exercise-details";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { Button } from "@/components/ui/button";
import type { PlanExerciseDraft } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

const DOT_STYLES = { warmup: "bg-set-warmup", working: "bg-set-working", drop: "bg-set-drop" };

/**
 * How the editor shows an exercise: phone opens a sheet, tablet expands the card in place, and
 * desktop selects it into the side panel.
 */
export type EditorMode = "phone" | "inline" | "panel";

interface ExerciseCardProps {
  item: PlanExerciseDraft;
  index: number;
  /** The number shown on the card: its place in its section. Defaults to `index + 1`. */
  number?: number;
  total: number;
  unit: LoadUnit;
  mode: EditorMode;
  /** Expanded inline (tablet), or shown in the side panel (desktop). */
  open: boolean;
  restMode: "set" | "round" | "none";
  /** Position in its superset ("A1", "A2"), or null when not in one. */
  supersetTag: string | null;
  nextName: string | null;
  /** The section it shows in: the one chosen, else the one worked out from its place. */
  section: WorkoutSection;
  /** Whether it runs straight into the next exercise as a superset. */
  linked: boolean;
  /** The next exercise, which this one can be linked with, or null for the last. */
  followingName: string | null;
  clientId: string | null;
  /** Phone reorder mode: shows one-thumb up/down buttons directly on each card. */
  reordering?: boolean;
  /** True while this card is being dragged. */
  dragging?: boolean;
  onToggle: () => void;
  onChange: (next: PlanExerciseDraft) => void;
  onMove: (direction: -1 | 1) => void;
  onLink: (linked: boolean) => void;
  onRemove: () => void;
  onDragStart: (index: number) => void;
  onDragEnd: () => void;
  onDropOn: (targetIndex: number) => void;
}

/** A short summary of an exercise's prescription: "4 × 6–8" or "2 × 30s" and rest/RIR details. */
export function usePrescription(item: PlanExerciseDraft, restMode: "set" | "round" | "none") {
  const t = useTranslations("PlanBuilder");
  const formatRest = useFormatRest();
  const working = item.sets.filter((s) => s.setType === "working");
  const primarySets = working.length > 0 ? working : item.sets;
  const first = primarySets[0];
  const scheme = first
    ? first.targetDurationSeconds != null
      ? t("cardScheme", {
          count: primarySets.length,
          reps: formatDuration(first.targetDurationSeconds),
        })
      : t("cardScheme", {
          count: primarySets.length,
          reps: formatRepRange(first.repMin, first.repMax),
        })
    : t("setCount", { count: 0 });
  const parts: string[] = [];
  if (first?.targetDurationSeconds == null && first?.targetRir != null) {
    parts.push(t("cardRir", { rir: first.targetRir }));
  }
  if (item.restSeconds > 0 || restMode === "none") {
    parts.push(
      restMode === "none"
        ? t("cardNoRest")
        : t(item.activeRest ? "cardRestActive" : "cardRest", {
            rest: formatRest(item.restSeconds),
          }),
    );
  }
  const warmups = item.sets.filter((s) => s.setType === "warmup").length;
  const drops = item.sets.filter((s) => s.setType === "drop").length;
  if (working.length > 0 && warmups > 0) parts.push(t("cardWarmups", { count: warmups }));
  if (drops > 0) parts.push(t("cardDrops", { count: drops }));
  return { scheme, detail: parts };
}

/**
 * Move, superset and remove for one exercise: under an open card on tablet, in the side panel on
 * desktop, and in the sets sheet on phone.
 */
export function ExerciseActions({
  name,
  index,
  total,
  linked,
  followingName,
  size = "default",
  onMove,
  onLink,
  onRemove,
}: {
  name: string;
  index: number;
  total: number;
  linked: boolean;
  followingName: string | null;
  size?: "default" | "large";
  onMove: (direction: -1 | 1) => void;
  onLink: (linked: boolean) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("PlanBuilder");
  const icon = size === "large" ? "size-12" : "size-11 lg:size-9";
  const button = size === "large" ? "h-12" : "h-11 lg:h-9";
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={icon}
        focusableWhenDisabled
        disabled={index <= 0}
        aria-label={t("moveExerciseUp", { name })}
        onClick={() => onMove(-1)}
      >
        <ArrowUp className="size-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={icon}
        focusableWhenDisabled
        disabled={index >= total - 1}
        aria-label={t("moveExerciseDown", { name })}
        onClick={() => onMove(1)}
      >
        <ArrowDown className="size-4" aria-hidden="true" />
      </Button>
      {followingName !== null && (
        <Button
          type="button"
          variant="ghost"
          className={cn(button, "gap-1.5", linked && "text-primary hover:text-primary")}
          aria-label={
            linked
              ? t("unlinkSupersetLabel", { name, next: followingName })
              : t("linkSupersetLabel", { name, next: followingName })
          }
          onClick={() => onLink(!linked)}
        >
          {linked ? (
            <Unlink2 className="size-4" aria-hidden="true" />
          ) : (
            <Link2 className="size-4" aria-hidden="true" />
          )}
          {linked ? t("unlinkSuperset") : t("linkSuperset")}
        </Button>
      )}
      {size === "large" ? (
        // Phone: an icon, so the row fits one line.
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn(icon, "hover:text-danger ml-auto")}
          aria-label={t("removeExercise", { name })}
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          className={cn(button, "hover:text-danger ml-auto gap-1.5")}
          aria-label={t("removeExercise", { name })}
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          {t("removeExerciseShort")}
        </Button>
      )}
    </div>
  );
}

/**
 * One exercise in the session: its tag, muscle map, name, prescription and set dots. Phone opens
 * the sets sheet, tablet expands the card, desktop selects it into the side panel. Reorder by
 * drag or by the move buttons.
 */
export function ExerciseCard({
  item,
  index,
  number,
  total,
  unit,
  mode,
  open: openProp,
  restMode,
  supersetTag,
  nextName,
  section,
  linked,
  followingName,
  clientId,
  reordering = false,
  dragging = false,
  onToggle,
  onChange,
  onMove,
  onLink,
  onRemove,
  onDragStart,
  onDragEnd,
  onDropOn,
}: ExerciseCardProps) {
  const expanded = openProp && mode === "inline";
  const selected = openProp && mode === "panel";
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
  const tag = supersetTag ?? String(number ?? index + 1);
  // Beside the side panel the list is narrow: the scheme goes under the name, without the
  // muscle map or the scheme column, so the name keeps its room.
  const narrow = mode === "panel";
  const canReorder = total > 1;

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        if (!dragging) setDragOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragOver(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragOver(false);
        onDropOn(index);
      }}
      className={cn(
        "bg-card min-w-0 rounded-2xl border transition-[border-color,box-shadow,opacity] motion-reduce:transition-none",
        supersetTag && "bg-primary/6",
        expanded && "shadow-xl shadow-black/20",
        selected && "border-primary ring-primary/40 ring-1",
        dragOver && !dragging && "border-primary ring-primary/40 ring-2",
        dragging && "opacity-50",
      )}
    >
      <div className="flex items-center gap-1 pr-2">
        {canReorder && (
          <span
            draggable
            onDragStart={() => onDragStart(index)}
            onDragEnd={() => {
              setDragOver(false);
              onDragEnd();
            }}
            title={t("dragToReorder", { name: item.exercise.name })}
            className="text-muted-foreground/70 hover:text-foreground hidden cursor-grab self-stretch pl-2.5 active:cursor-grabbing md:flex md:items-center"
            aria-hidden="true"
          >
            <GripVertical className="size-4" />
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          data-exercise-header={item.id}
          {...(mode === "inline"
            ? { "aria-expanded": expanded, "aria-controls": expanded ? detailsId : undefined }
            : mode === "panel"
              ? {
                  "aria-current": selected ? ("true" as const) : undefined,
                  "aria-controls": selected ? `panel-${item.id}` : undefined,
                }
              : { "aria-haspopup": "dialog" as const })}
          onClick={onToggle}
          className="h-auto min-h-16 min-w-0 flex-1 justify-start gap-3 rounded-2xl p-2.5 text-left font-normal whitespace-normal hover:bg-transparent md:min-h-18 md:gap-4"
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg px-1 text-xs font-bold tabular-nums",
              supersetTag
                ? "bg-primary text-primary-foreground"
                : "bg-surface-raised text-muted-foreground",
            )}
          >
            {tag}
          </span>
          <ExerciseThumb
            primary={item.exercise.primaryMuscles}
            secondary={item.exercise.secondaryMuscles}
            className={cn("hidden h-12 w-16 md:h-14 md:w-19", narrow ? "xl:block" : "sm:block")}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-2">
              {supersetTag && <span className="sr-only">{supersetTag}</span>}
              <span className="truncate text-base font-semibold">{item.exercise.name}</span>
              {item.exercise.isCustom && (
                <span className="text-muted-foreground shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold">
                  {t("pickerYours")}
                </span>
              )}
            </span>
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
              <span className={cn("font-semibold tabular-nums", !narrow && "md:hidden")}>
                {scheme}
              </span>
              <span className={cn("text-muted-foreground truncate", !narrow && "md:hidden")}>
                {format.list(detail, { type: "unit" })}
              </span>
              {!narrow && (
                <span className="text-muted-foreground hidden truncate md:inline">{muscles}</span>
              )}
            </span>
          </span>
          <span
            className={cn("flex items-end gap-0.5 self-center", reordering && "hidden md:flex")}
            aria-hidden="true"
          >
            {item.sets.map((set) => (
              <span
                key={set.id}
                className={cn("h-4 w-1 rounded-sm md:h-5 md:w-1.5", DOT_STYLES[set.setType])}
              />
            ))}
          </span>
          <span
            className={cn("hidden w-36 shrink-0 flex-col items-end gap-0.5", !narrow && "md:flex")}
          >
            <span className="text-lg font-semibold tabular-nums">{scheme}</span>
            <span className="text-muted-foreground w-full truncate text-right text-xs">
              {format.list(detail, { type: "unit" })}
            </span>
          </span>
          {mode === "inline" && (
            <ChevronDown
              className={cn(
                "text-muted-foreground size-5 shrink-0 transition-transform motion-reduce:transition-none",
                expanded && "rotate-180",
              )}
              aria-hidden="true"
            />
          )}
          {mode === "phone" && !reordering && (
            <ChevronRight className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
          )}
        </Button>

        {canReorder && (
          <div
            className={cn(
              "shrink-0 items-center gap-0.5",
              reordering ? "flex" : "hidden md:flex lg:flex-col lg:gap-0",
            )}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                "text-muted-foreground hover:text-foreground",
                reordering ? "size-11" : "size-11 lg:size-8",
              )}
              focusableWhenDisabled
              disabled={index <= 0}
              aria-label={t("moveExerciseUp", { name: item.exercise.name })}
              onClick={() => onMove(-1)}
            >
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                "text-muted-foreground hover:text-foreground",
                reordering ? "size-11" : "size-11 lg:size-8",
              )}
              focusableWhenDisabled
              disabled={index >= total - 1}
              aria-label={t("moveExerciseDown", { name: item.exercise.name })}
              onClick={() => onMove(1)}
            >
              <ArrowDown className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>

      {expanded && (
        <div id={detailsId} className="flex flex-col gap-4 px-4 pt-1 pb-4">
          <ExerciseDetails
            item={item}
            unit={unit}
            restMode={restMode}
            nextName={nextName}
            section={section}
            variant="table"
            clientId={clientId}
            onChange={onChange}
          />
          <div className="border-t pt-3">
            <ExerciseActions
              name={item.exercise.name}
              index={index}
              total={total}
              linked={linked}
              followingName={followingName}
              onMove={onMove}
              onLink={onLink}
              onRemove={onRemove}
            />
          </div>
        </div>
      )}
    </div>
  );
}
