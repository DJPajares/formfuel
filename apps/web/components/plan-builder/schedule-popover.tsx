"use client";

import {
  addDays,
  type IsoWeekday,
  MAX_WEEKLY_TARGET,
  MIN_WEEKLY_TARGET,
  planTrainingWeekdays,
} from "@formfuel/shared";
import { CalendarDays, ChevronDown, Minus, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { utcDate } from "@/components/weekly-digest-data";
import { WeekdayPicker } from "@/components/weekday-picker";
import { cn } from "@/lib/utils";

/** A Monday, to name the weekdays in the viewer's language. */
const A_MONDAY = "2024-01-01";

/**
 * A plan's schedule (PRD §6.1, §8.3): how many times a week it is done and the days it suggests.
 * Both fill the calendar when the plan is added to one; the coach can still change them there.
 */
export function SchedulePopover({
  weeklyTarget,
  weekdays,
  dayCount,
  onTargetChange,
  onWeekdaysChange,
  className,
}: {
  weeklyTarget: number | null;
  /** The plan's own suggested days; empty: the default spread is shown. */
  weekdays: readonly IsoWeekday[];
  dayCount: number;
  onTargetChange: (next: number | null) => void;
  onWeekdaysChange: (next: IsoWeekday[]) => void;
  className?: string;
}) {
  const t = useTranslations("PlanBuilder");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const daysLabelId = useId();
  const countLabelId = useId();
  const shownDays = planTrainingWeekdays({
    suggestedWeekdays: weekdays,
    weeklyTarget,
    dayCount: Math.max(1, dayCount),
  });
  const dayNames = format.list(
    shownDays.map((d) =>
      format.dateTime(utcDate(addDays(A_MONDAY, d - 1)), { weekday: "short", timeZone: "UTC" }),
    ),
    { type: "unit", style: "short" },
  );
  const summary =
    weeklyTarget === null
      ? t("scheduleNotSet")
      : t("scheduleSummary", { count: weeklyTarget, days: dayNames });

  const step = (delta: number) => {
    const current = weeklyTarget ?? MIN_WEEKLY_TARGET - 1;
    const next = current + delta;
    if (next < MIN_WEEKLY_TARGET) return onTargetChange(null);
    onTargetChange(Math.min(MAX_WEEKLY_TARGET, next));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className={cn(
              "bg-card hover:bg-surface-raised/60 h-auto min-h-12 w-full justify-start gap-3 rounded-2xl border px-3.5 py-2 text-left font-normal whitespace-normal",
              className,
            )}
          />
        }
      >
        <CalendarDays className="text-primary size-5 shrink-0" aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-muted-foreground text-xs font-semibold">
            {t("scheduleHeading")}
          </span>
          <span className="truncate text-base font-semibold md:text-sm">{summary}</span>
        </span>
        <ChevronDown className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="bg-card w-[22.75rem] max-w-[calc(100vw-1rem)] gap-4 rounded-2xl p-4 shadow-xl"
      >
        <div className="flex items-center justify-between gap-3">
          <span id={countLabelId} className="text-base font-semibold md:text-sm">
            {t("scheduleTimesLabel")}
          </span>
          <span className="bg-surface-raised flex items-center gap-1 rounded-xl p-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 rounded-lg lg:size-9"
              aria-label={t("scheduleFewer")}
              disabled={weeklyTarget === null}
              onClick={() => step(-1)}
            >
              <Minus className="size-4" aria-hidden="true" />
            </Button>
            <output
              aria-labelledby={countLabelId}
              className="w-10 text-center font-mono text-sm font-semibold"
            >
              {weeklyTarget === null ? t("weeklyTargetOff") : format.number(weeklyTarget)}
            </output>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 rounded-lg lg:size-9"
              aria-label={t("scheduleMore")}
              disabled={weeklyTarget !== null && weeklyTarget >= MAX_WEEKLY_TARGET}
              onClick={() => step(1)}
            >
              <Plus className="size-4" aria-hidden="true" />
            </Button>
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <span id={daysLabelId} className="text-base font-semibold md:text-sm">
            {t("scheduleDaysLabel")}
          </span>
          <WeekdayPicker
            labelledBy={daysLabelId}
            value={shownDays}
            onChange={onWeekdaysChange}
            disabled={weeklyTarget === null}
            spacing={1}
          />
        </div>
        <p className="text-muted-foreground text-sm leading-relaxed md:text-xs">
          {weeklyTarget === null ? t("scheduleOffHint") : t("scheduleHint")}
        </p>
      </PopoverContent>
    </Popover>
  );
}
