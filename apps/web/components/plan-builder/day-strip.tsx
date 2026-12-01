"use client";

import { estimateDayMinutes } from "@formfuel/shared";
import { Plus, Repeat } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PlanDayDraft } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

/** Rough per-exercise bar height, so a day card shows its shape at a glance. */
function barHeight(sets: number): number {
  return 6 + Math.min(16, sets * 3);
}

interface DayStripProps {
  days: PlanDayDraft[];
  activeId: string | null;
  canAdd: boolean;
  onSelect: (clientId: string) => void;
  onAdd: () => void;
  onMove: (fromIndex: number, toIndex: number) => void;
}

/**
 * The rotation as a row of day cards (PRD §8): clients always get the next day in this order, and
 * after the last day it starts again from Day 1. Drag a card to reorder; the day header has move
 * buttons for keyboard and touch.
 */
export function DayStrip({ days, activeId, canAdd, onSelect, onAdd, onMove }: DayStripProps) {
  const t = useTranslations("PlanBuilder");
  const dragIndex = useRef<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  return (
    <div className="-mx-4 overflow-x-auto px-4 pt-1 pb-3 [scrollbar-width:thin] md:mx-0 md:px-0.5">
      <ol aria-label={t("daysSection")} className="flex items-stretch gap-3">
        {days.map((day, index) => {
          const selected = day.clientId === activeId;
          const minutes = estimateDayMinutes(
            day.exercises.map((e) => ({
              restSeconds: e.restSeconds,
              supersetGroup: e.supersetGroup,
              sets: e.sets,
            })),
          );
          const sets = day.exercises.reduce(
            (sum, e) => sum + e.sets.filter((s) => s.setType !== "warmup").length,
            0,
          );
          return (
            <li key={day.clientId} className="flex shrink-0">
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
                className="flex"
              >
                <Button
                  type="button"
                  variant="ghost"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => onSelect(day.clientId)}
                  className={cn(
                    "bg-card h-auto w-44 flex-col items-stretch justify-start gap-2 rounded-2xl border p-3.5 text-left font-normal whitespace-normal md:w-56",
                    "hover:bg-card hover:border-foreground/25 motion-safe:transition-[transform,border-color,box-shadow] motion-safe:hover:-translate-y-0.5",
                    selected && "border-primary ring-primary shadow-primary/30 shadow-lg ring-1",
                    overIndex === index && "border-primary",
                  )}
                >
                  <span className="text-muted-foreground flex items-center justify-between text-xs font-semibold tracking-wider uppercase">
                    {t("dayCardLabel", { number: index + 1 })}
                    <span className="font-medium tracking-normal normal-case tabular-nums">
                      {t("durationShort", { minutes })}
                    </span>
                  </span>
                  <span className="truncate text-base font-bold tracking-tight md:text-lg">
                    {day.title || t("untitledDay")}
                  </span>
                  <span className="flex h-5 items-end gap-0.5" aria-hidden="true">
                    {day.exercises.map((e) => (
                      <span
                        key={e.id}
                        style={{ height: barHeight(e.sets.length) }}
                        className={cn(
                          "w-2 rounded-sm",
                          e.supersetGroup === null ? "bg-foreground/20" : "bg-primary",
                        )}
                      />
                    ))}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {day.exercises.length === 0
                      ? t("dayCardEmpty")
                      : t("dayCardMeta", { exercises: day.exercises.length, sets })}
                  </span>
                </Button>
              </div>
            </li>
          );
        })}
        <li className="flex shrink-0">
          <Button
            type="button"
            variant="outline"
            disabled={!canAdd}
            onClick={onAdd}
            className="text-muted-foreground hover:text-primary hover:border-primary hover:bg-primary/10 h-auto min-h-28 w-28 flex-col gap-1.5 rounded-2xl border-2 border-dashed font-semibold"
          >
            <Plus className="size-5" aria-hidden="true" />
            {t("addDay")}
          </Button>
        </li>
        <li className="text-muted-foreground flex shrink-0 items-center gap-2 px-2 text-sm whitespace-nowrap">
          <Repeat className="size-5" aria-hidden="true" />
          {t("rotationLoop")}
        </li>
      </ol>
    </div>
  );
}
