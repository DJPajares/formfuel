"use client";

import { addDays, type IsoWeekday } from "@formfuel/shared";
import { useFormatter } from "next-intl";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { utcDate } from "@/components/weekly-digest-data";
import { WEEKDAYS } from "@/lib/schedule";

/** A Monday, to name the weekdays in the viewer's language. */
const A_MONDAY = "2024-01-01";

/** Training weekdays as round toggles, Monday first (PRD §6.1, §8.3). */
export function WeekdayPicker({
  labelledBy,
  value,
  onChange,
  disabled = false,
  spacing = 2,
}: {
  labelledBy: string;
  value: readonly IsoWeekday[];
  onChange: (weekdays: IsoWeekday[]) => void;
  disabled?: boolean;
  /** Gap between the day toggles, in spacing units; 1 fits a week into a small popover. */
  spacing?: number;
}) {
  const format = useFormatter();
  const name = (weekday: IsoWeekday, style: "long" | "narrow") =>
    format.dateTime(utcDate(addDays(A_MONDAY, weekday - 1)), { weekday: style, timeZone: "UTC" });
  return (
    <ToggleGroup
      multiple
      aria-labelledby={labelledBy}
      value={value.map(String)}
      onValueChange={(next) => onChange(next.map(Number).toSorted((a, b) => a - b) as IsoWeekday[])}
      disabled={disabled}
      spacing={spacing}
      className="flex-wrap"
    >
      {WEEKDAYS.map((weekday) => (
        <ToggleGroupItem
          key={weekday}
          value={String(weekday)}
          variant="outline"
          aria-label={name(weekday, "long")}
          className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground size-11 rounded-full font-semibold lg:size-10"
        >
          {name(weekday, "narrow")}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
