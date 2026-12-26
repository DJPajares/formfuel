"use client";

import { useTranslations } from "next-intl";
import { startHref } from "@/components/client-plan";
import { useShortDate } from "@/lib/short-date";
import { StatusLabel } from "@/components/schedule-status";
import type { WorkoutPreview } from "@/components/workout-preview-sheet";
import { entryStatus, type ScheduledEntry } from "@/lib/schedule";

/** A dated workout as the preview sheet shows it, from Plan and from the calendar. */
export function useScheduledPreview() {
  const t = useTranslations("Schedule");
  const shortDate = useShortDate();
  return (entry: ScheduledEntry, today: string, onMove?: (() => void) | null): WorkoutPreview => {
    const status = entryStatus(entry, today);
    return {
      dayId: entry.dayId,
      title: entry.title,
      meta: shortDate(entry.localDate),
      status: <StatusLabel status={status} movedFrom={entry.movedFrom} />,
      onMove: onMove ?? null,
      // A finished workout's day is gone once all its dates are done: it isn't "removed".
      removedText:
        status === "done" && entry.doneDate
          ? t("doneHistory", { date: shortDate(entry.doneDate) })
          : undefined,
      start:
        entry.dayId === null || status === "done"
          ? null
          : status === "missed"
            ? {
                href: startHref(entry.dayId, entry.id),
                label: t("doLate"),
                ariaLabel: t("doLateLabel", { title: entry.title }),
              }
            : {
                href: startHref(entry.dayId, entry.id),
                label: t(status === "inProgress" ? "resumeLabelFor" : "startLabelFor", {
                  title: entry.title,
                }),
              },
    };
  };
}
