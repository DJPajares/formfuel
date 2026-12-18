"use client";

import { estimateDayMinutes } from "@formfuel/shared";
import { Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import type { PlanDayDraft } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

interface WorkoutNavProps {
  days: PlanDayDraft[];
  activeId: string | null;
  canAdd: boolean;
  onSelect: (clientId: string) => void;
  onAdd: () => void;
  onMove: (fromIndex: number, toIndex: number) => void;
}

function minutesOf(day: PlanDayDraft): number {
  return estimateDayMinutes(
    day.exercises.map((e) => ({
      restSeconds: e.restSeconds,
      supersetGroup: e.supersetGroup,
      sets: e.sets,
    })),
  );
}

/**
 * The plan's workouts in order (PRD §8), as a list beside the editor on desktop. Clients get them
 * in this order and then it repeats. Drag one to reorder; the workout menu also moves it.
 */
export function WorkoutList({ days, activeId, canAdd, onSelect, onAdd, onMove }: WorkoutNavProps) {
  const t = useTranslations("PlanBuilder");
  const format = useFormatter();
  const dragIndex = useRef<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  return (
    <section aria-labelledby="workouts-heading" data-day-strip className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 px-1 pb-1.5">
        <h2
          id="workouts-heading"
          className="text-muted-foreground text-xs font-bold tracking-wider uppercase"
        >
          {t("workoutsHeading")}
        </h2>
        <span className="text-muted-foreground text-xs">{t("workoutsOrderHint")}</span>
      </div>
      <ol className="flex flex-col gap-1">
        {days.map((day, index) => {
          const selected = day.clientId === activeId;
          return (
            <li key={day.clientId}>
              <div
                draggable
                onDragStart={() => {
                  dragIndex.current = index;
                }}
                onDragEnd={() => {
                  dragIndex.current = null;
                  setOverIndex(null);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setOverIndex(index);
                }}
                onDragLeave={() => setOverIndex(null)}
                onDrop={(event) => {
                  event.preventDefault();
                  setOverIndex(null);
                  if (dragIndex.current !== null && dragIndex.current !== index) {
                    onMove(dragIndex.current, index);
                  }
                  dragIndex.current = null;
                }}
              >
                <Button
                  type="button"
                  variant="ghost"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => onSelect(day.clientId)}
                  className={cn(
                    "h-auto w-full justify-start gap-3 rounded-xl border border-transparent px-2.5 py-2 text-left font-normal whitespace-normal",
                    selected && "bg-card border-primary/50 hover:bg-card",
                    overIndex === index && "border-primary",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold",
                      selected
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-raised text-muted-foreground",
                    )}
                  >
                    {format.number(index + 1)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">
                      {day.title || t("untitledDay")}
                    </span>
                    <span className="text-muted-foreground truncate text-xs">
                      {day.exercises.length === 0
                        ? t("dayCardEmpty")
                        : t("workoutListMeta", {
                            exercises: day.exercises.length,
                            minutes: minutesOf(day),
                          })}
                    </span>
                  </span>
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
      <Button
        type="button"
        variant="ghost"
        data-add-day
        disabled={!canAdd}
        onClick={onAdd}
        className="text-muted-foreground hover:text-foreground mt-1 h-10 gap-2 rounded-xl border border-dashed font-semibold"
      >
        <Plus className="size-4" aria-hidden="true" />
        {t("addDay")}
      </Button>
    </section>
  );
}

/** The plan's workouts as tabs above the editor, on phone and tablet. */
export function WorkoutTabs({ days, activeId, canAdd, onSelect, onAdd }: WorkoutNavProps) {
  const t = useTranslations("PlanBuilder");
  const format = useFormatter();
  return (
    <div className="flex items-center gap-2" data-day-strip>
      <ScrollShadow orientation="horizontal" size={24} className="min-w-0 flex-1">
        <div className="flex w-max gap-1.5">
          {days.map((day, index) => {
            const selected = day.clientId === activeId;
            return (
              <Button
                key={day.clientId}
                type="button"
                variant="ghost"
                aria-current={selected ? "true" : undefined}
                onClick={() => onSelect(day.clientId)}
                className={cn(
                  "bg-card h-11 max-w-48 shrink-0 gap-2 rounded-xl border px-3.5 font-semibold",
                  selected
                    ? "border-primary bg-primary/10 hover:bg-primary/15"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="text-muted-foreground font-mono text-xs">
                  {format.number(index + 1)}
                </span>
                <span className="truncate">{day.title || t("untitledDay")}</span>
              </Button>
            );
          })}
        </div>
      </ScrollShadow>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        data-add-day
        disabled={!canAdd}
        onClick={onAdd}
        aria-label={t("addDay")}
        className="text-muted-foreground size-11 shrink-0 rounded-xl border border-dashed"
      >
        <Plus className="size-5" aria-hidden="true" />
      </Button>
    </div>
  );
}
