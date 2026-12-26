"use client";

import { daysBetween } from "@formfuel/shared";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback } from "react";

/** A recent calendar date in words: today, yesterday, the weekday within a week, else the date. */
export function useDayWord() {
  const t = useTranslations("DayWord");
  const format = useFormatter();
  return useCallback(
    (localDate: string, today: string) => {
      const ago = daysBetween(localDate, today);
      if (ago === 0) return t("today");
      if (ago === 1) return t("yesterday");
      return format.dateTime(new Date(`${localDate}T00:00:00Z`), {
        ...(ago > 1 && ago < 7
          ? { weekday: "long" as const }
          : { month: "short" as const, day: "numeric" as const }),
        timeZone: "UTC",
      });
    },
    [t, format],
  );
}
