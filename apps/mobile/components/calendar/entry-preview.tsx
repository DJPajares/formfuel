import { canClientMove, entryStatus, type ScheduledEntry } from "@formfuel/shared";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { useStatusText } from "../schedule-status";
import { Text } from "../text";
import { WorkoutPreview } from "../workout-preview";
import { type Move, MoveDays } from "./move-days";
import { useShortDate } from "./words";

/**
 * A dated workout's exercises, from Plan and from the calendar. One that is near can be moved, in
 * the same sheet: an iPhone can't open a second one while the first closes.
 */
export function EntryPreview({
  entry,
  today,
  entries,
  move,
  onClose,
}: {
  entry: ScheduledEntry;
  today: string;
  /** What else is on the calendar. */
  entries: readonly ScheduledEntry[];
  move: Move;
  onClose: () => void;
}) {
  const t = useTranslations("Schedule");
  const tPlan = useTranslations("PlanPage");
  const shortDate = useShortDate();
  const statusText = useStatusText();
  const [moving, setMoving] = useState(false);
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
        meta: `${shortDate(localDate)} · ${statusText(status, entry.movedFrom)}`,
        scheduledId: entry.id,
      }}
      start={start}
      // A finished workout's day is gone once all its dates are done: it isn't "removed".
      gone={doneDate ? t("doneHistory", { date: shortDate(doneDate) }) : undefined}
      move={
        canClientMove(entry, today) && {
          onOpen: () => setMoving(true),
          onBack: () => setMoving(false),
          days: moving && (
            <>
              <Text accessibilityRole="header" className="px-1 text-xl font-bold text-foreground">
                {t("moveTitle", { title })}
              </Text>
              <MoveDays
                entry={entry}
                today={today}
                entries={entries}
                move={move}
                onDone={onClose}
              />
            </>
          ),
        }
      }
      onClose={onClose}
    />
  );
}
