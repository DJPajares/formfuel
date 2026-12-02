"use client";

import { type IsoWeekday, MAX_WEEKLY_TARGET, suggestedWeekdays } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WeekdayPicker } from "@/components/weekday-picker";
import type { BlockSettingsDraft } from "@/lib/plan-types";

const PILL =
  "h-11 min-w-11 rounded-full px-3 text-sm font-semibold text-muted-foreground hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground lg:h-8 lg:min-w-9";

export const DEFAULT_BLOCK_SETTINGS: BlockSettingsDraft = {
  frequency: "strict",
  weeklyTargetMax: null,
  suggestedWeekdays: [],
};

/**
 * Keeps block settings valid for new days a week: flexible needs room above the lowest count, so
 * it turns strict at 7 or with no days set, and its most days stays above the lowest.
 */
export function fitBlockSettings(
  block: BlockSettingsDraft | undefined,
  weeklyTarget: number | null,
): BlockSettingsDraft | undefined {
  if (!block || block.frequency !== "flexible") return block;
  if (weeklyTarget === null || weeklyTarget >= MAX_WEEKLY_TARGET) {
    return { ...block, frequency: "strict", weeklyTargetMax: null };
  }
  const max = block.weeklyTargetMax ?? weeklyTarget + 1;
  return { ...block, weeklyTargetMax: max > weeklyTarget ? max : weeklyTarget + 1 };
}

/**
 * A plan's block settings (PRD §6.1): strict or flexible days a week, and the weekdays calendar
 * blocks suggest. Shown once the plan has days a week.
 */
export function BlockSettings({
  weeklyTarget,
  value,
  onChange,
}: {
  weeklyTarget: number;
  value: BlockSettingsDraft;
  onChange: (next: BlockSettingsDraft) => void;
}) {
  const t = useTranslations("PlanBuilder");
  const frequencyLabel = useId();
  const maxLabel = useId();
  const weekdaysLabel = useId();
  const canFlex = weeklyTarget < MAX_WEEKLY_TARGET;
  const flexible = value.frequency === "flexible" && canFlex;
  const max = Math.max(weeklyTarget + 1, value.weeklyTargetMax ?? weeklyTarget + 1);
  const weekdays =
    value.suggestedWeekdays.length > 0 ? value.suggestedWeekdays : suggestedWeekdays(weeklyTarget);
  const maxOptions = Array.from(
    { length: MAX_WEEKLY_TARGET - weeklyTarget },
    (_, i) => weeklyTarget + 1 + i,
  );

  return (
    <div className="bg-card flex flex-col gap-4 rounded-2xl border p-4">
      <div className="flex flex-col gap-2">
        <span id={frequencyLabel} className="text-sm font-semibold">
          {t("blockFrequencyLabel")}
        </span>
        <ToggleGroup
          aria-labelledby={frequencyLabel}
          value={[flexible ? "flexible" : "strict"]}
          onValueChange={(next: string[]) => {
            const picked = next[0];
            if (picked === "strict")
              onChange({ ...value, frequency: "strict", weeklyTargetMax: null });
            if (picked === "flexible" && canFlex) {
              onChange({ ...value, frequency: "flexible", weeklyTargetMax: max });
            }
          }}
          spacing={1}
          className="flex"
        >
          <ToggleGroupItem value="strict" className={PILL}>
            {t("blockStrict")}
          </ToggleGroupItem>
          <ToggleGroupItem value="flexible" className={PILL} disabled={!canFlex}>
            {t("blockFlexible")}
          </ToggleGroupItem>
        </ToggleGroup>
        <p className="text-muted-foreground text-sm leading-relaxed" aria-live="polite">
          {flexible
            ? t("blockFlexibleHint", { min: weeklyTarget, max })
            : t("blockStrictHint", { count: weeklyTarget })}
        </p>
      </div>

      {flexible && (
        <div className="flex flex-col gap-2">
          <span id={maxLabel} className="text-sm font-semibold">
            {t("blockMaxLabel")}
          </span>
          <ToggleGroup
            aria-labelledby={maxLabel}
            value={[String(max)]}
            onValueChange={(next: string[]) => {
              const picked = next[0];
              if (picked) onChange({ ...value, weeklyTargetMax: Number(picked) });
            }}
            spacing={1}
            className="flex flex-wrap"
          >
            {maxOptions.map((count) => (
              <ToggleGroupItem
                key={count}
                value={String(count)}
                aria-label={t("weeklyTargetOption", { count })}
                className={PILL}
              >
                {count}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span id={weekdaysLabel} className="text-sm font-semibold">
          {t("blockWeekdaysLabel")}
        </span>
        <WeekdayPicker
          labelledBy={weekdaysLabel}
          value={weekdays}
          onChange={(next: IsoWeekday[]) => onChange({ ...value, suggestedWeekdays: next })}
        />
        <p className="text-muted-foreground text-sm leading-relaxed">{t("blockWeekdaysHint")}</p>
      </div>
    </div>
  );
}
