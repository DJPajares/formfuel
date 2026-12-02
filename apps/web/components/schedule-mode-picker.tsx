"use client";

import type { ScheduleMode } from "@formfuel/shared";
import { CalendarDays, Repeat } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const MODES = [
  { mode: "rotation", icon: Repeat },
  { mode: "calendar", icon: CalendarDays },
] as const;

/**
 * How an assigned plan is scheduled (PRD §8.3): rotation (the default) or calendar dates. Two
 * toggles with a line on what the picked one means.
 */
export function ScheduleModePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: ScheduleMode;
  onChange: (mode: ScheduleMode) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("Schedule");
  const labelId = useId();
  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className="text-sm font-semibold">
        {t("modeLabel")}
      </span>
      <ToggleGroup
        aria-labelledby={labelId}
        value={[value]}
        onValueChange={(next) => {
          const picked = next[0] as ScheduleMode | undefined;
          if (picked) onChange(picked);
        }}
        disabled={disabled}
        className="w-full"
      >
        {MODES.map(({ mode, icon: Icon }) => (
          <ToggleGroupItem
            key={mode}
            value={mode}
            variant="outline"
            className="aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-primary h-11 flex-1 gap-2 rounded-xl font-semibold lg:h-10"
          >
            <Icon className="size-4" aria-hidden="true" />
            {t(mode === "rotation" ? "modeRotation" : "modeCalendar")}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-muted-foreground text-sm leading-relaxed" aria-live="polite">
        {t(value === "rotation" ? "modeRotationHint" : "modeCalendarHint")}
      </p>
    </div>
  );
}
