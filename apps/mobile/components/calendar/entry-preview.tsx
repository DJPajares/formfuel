import { entryStatus, type ScheduledEntry } from "@formfuel/shared";
import { useTranslations } from "use-intl";
import { WorkoutPreview } from "../workout-preview";
import { useShortDate } from "./words";

/** A dated workout's exercises, from Plan and from the calendar. */
export function EntryPreview({
  entry,
  today,
  onClose,
}: {
  entry: ScheduledEntry;
  today: string;
  onClose: () => void;
}) {
  const t = useTranslations("Schedule");
  const tPlan = useTranslations("PlanPage");
  const shortDate = useShortDate();
  const { dayId, title, localDate, doneDate } = entry;
  const status = entryStatus(entry, today);
  const start = {
    done: null,
    inProgress: { label: t("resume"), accessibilityLabel: t("resumeLabelFor", { title }) },
    today: { label: tPlan("startWorkout") },
    upcoming: { label: tPlan("startWorkout") },
    missed: { label: t("doLate"), accessibilityLabel: t("doLateLabel", { title }) },
  }[status];
  return (
    <WorkoutPreview
      workout={{
        dayId,
        title,
        meta: `${shortDate(localDate)} · ${t(`status_${status}`)}`,
        scheduledId: entry.id,
      }}
      start={start}
      // A finished workout's day is gone once all its dates are done: it isn't "removed".
      gone={doneDate ? t("doneHistory", { date: shortDate(doneDate) }) : undefined}
      onClose={onClose}
    />
  );
}
