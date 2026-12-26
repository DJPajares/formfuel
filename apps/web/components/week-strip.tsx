"use client";

import type { ScheduledStatus } from "@formfuel/shared";
import { Check, X } from "lucide-react";
import { useFormatter } from "next-intl";
import { Button } from "@/components/ui/button";
import { utcDate } from "@/components/weekly-digest-data";
import { cn } from "@/lib/utils";

export interface StripDay {
  date: string;
  /** What the day holds, or null for nothing. */
  status: ScheduledStatus | null;
  /** The whole day in words, for screen readers. */
  label: string;
}

/** A day's mark: a shape for each status, so color is never the only signal. */
function Mark({ status, selected }: { status: ScheduledStatus | null; selected: boolean }) {
  return (
    <span className="flex h-3.5 items-center justify-center" aria-hidden="true">
      {status === "done" && (
        <Check className={cn("size-3.5", !selected && "text-success")} strokeWidth={3} />
      )}
      {status === "missed" && (
        <X className={cn("size-3.5", !selected && "text-warning")} strokeWidth={3} />
      )}
      {(status === "today" || status === "inProgress" || status === "upcoming") && (
        <span
          className={cn(
            "size-1.5 rounded-full",
            selected ? "bg-current" : status === "upcoming" ? "bg-muted-foreground" : "bg-primary",
          )}
        />
      )}
    </span>
  );
}

/**
 * This week, Monday to Sunday, one column a day. With `onSelect` each day is a button that shows
 * its workout; without it (a rotation has no dates to open) the week is only read.
 */
export function WeekStrip({
  days,
  selected,
  today,
  label,
  onSelect,
  className,
}: {
  days: readonly StripDay[];
  selected: string;
  today: string;
  label: string;
  onSelect?: (date: string) => void;
  className?: string;
}) {
  const format = useFormatter();
  return (
    <ul aria-label={label} className={cn("grid grid-cols-7 gap-1", className)}>
      {days.map((day) => {
        const current = day.date === selected;
        const box = cn(
          "flex h-18 w-full flex-col items-center justify-center gap-0.5 rounded-[1.125rem] p-0 tabular-nums",
          current && "bg-foreground text-background",
        );
        const face = (
          <>
            <span
              className={cn(
                "text-sm leading-tight font-normal",
                !current &&
                  (day.date === today ? "text-primary font-semibold" : "text-muted-foreground"),
              )}
            >
              {format.dateTime(utcDate(day.date), { weekday: "short", timeZone: "UTC" })}
            </span>
            <span className="text-lg leading-tight font-semibold">
              {format.dateTime(utcDate(day.date), { day: "numeric", timeZone: "UTC" })}
            </span>
            <Mark status={day.status} selected={current} />
          </>
        );
        return (
          <li
            key={day.date}
            aria-current={day.date === today ? "date" : undefined}
            className="min-w-0"
          >
            {onSelect ? (
              <Button
                type="button"
                variant="ghost"
                aria-label={day.label}
                aria-pressed={current}
                onClick={() => onSelect(day.date)}
                className={cn(
                  box,
                  current &&
                    "hover:bg-foreground hover:text-background dark:hover:bg-foreground focus-visible:ring-offset-background focus-visible:ring-offset-2",
                )}
              >
                {face}
              </Button>
            ) : (
              <span className={box}>
                <span className="sr-only">{day.label}</span>
                <span aria-hidden="true" className="contents">
                  {face}
                </span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
