import {
  addDays,
  entryStatus,
  isScheduledLocked,
  monthOf,
  type ScheduledEntry,
} from "@formfuel/shared";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Pencil from "lucide-react-native/icons/pencil";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import type { Outcome } from "../../lib/calendar";
import { Button } from "../button";
import { Chips } from "../chips";
import { FieldError } from "../field";
import { useStatusText } from "../schedule-status";
import { Sheet, SheetBody } from "../sheet";
import { MonthGrid } from "./month-grid";
import { useShortDate } from "./words";

/** One workout on a client's calendar: edit it, move it or remove it, until they start it. */
export function EntrySheet({
  entry,
  today,
  onEdit,
  onMove,
  onRemove,
  onClose,
}: {
  entry: ScheduledEntry;
  today: string;
  onEdit: () => void;
  onMove: (date: string) => Promise<Outcome>;
  onRemove: () => Promise<Outcome>;
  onClose: () => void;
}) {
  const t = useTranslations("Calendar");
  const tSchedule = useTranslations("Schedule");
  const shortDate = useShortDate();
  const statusText = useStatusText();
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [month, setMonth] = useState(
    monthOf(entry.localDate > today ? entry.localDate : today).first,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tomorrow = addDays(today, 1);
  const soon = [
    { value: today, label: t("today") },
    { value: tomorrow, label: tSchedule("moveTomorrow") },
    {
      value: addDays(entry.localDate > today ? entry.localDate : today, 7),
      label: tSchedule("moveNextWeek"),
    },
  ].filter(({ value }) => value !== entry.localDate);

  async function run(action: () => Promise<Outcome>, failedText: string) {
    setBusy(true);
    setError(null);
    const outcome = await action();
    setBusy(false);
    if (outcome === "locked" || outcome === "refused") setError(t(outcome));
    else if (outcome !== "ok") setError(failedText);
  }

  return (
    <Sheet
      title={entry.title}
      description={t("entryLine", {
        date: shortDate(entry.localDate),
        status: statusText(entryStatus(entry, today), entry.movedFrom),
      })}
      closeLabel={t("close")}
      onClose={() => {
        // Closing now would hide a change that fails.
        if (!busy) onClose();
      }}
    >
      {isScheduledLocked(entry) ? (
        <Text className="text-base text-foreground">
          {entry.doneDate
            ? t("doneOn", { date: shortDate(entry.doneDate) })
            : t("startedOn", { date: shortDate(entry.startedDate ?? entry.localDate) })}
        </Text>
      ) : moving ? (
        <>
          <SheetBody>
            <Chips
              label={t("pickDate")}
              options={soon}
              value={date ?? undefined}
              onChange={(next) => {
                setDate(next);
                setMonth(monthOf(next).first);
              }}
            />
            <MonthGrid
              month={month}
              onMonth={setMonth}
              selected={date}
              onSelect={setDate}
              today={today}
              min={today}
            />
            {error && <FieldError>{error}</FieldError>}
          </SheetBody>
          <View className="flex-row gap-3">
            <Button
              variant="outline"
              label={t("cancel")}
              disabled={busy}
              onPress={() => {
                setMoving(false);
                setError(null);
              }}
            />
            <Button
              label={
                busy ? t("moving") : date ? t("moveTo", { date: shortDate(date) }) : t("pickDate")
              }
              disabled={
                busy ||
                date === null ||
                date < today ||
                // After an error it may be there already: trying again says so.
                (date === entry.localDate && !error)
              }
              onPress={() => date && void run(() => onMove(date), t("moveFailed"))}
            />
          </View>
        </>
      ) : (
        <View className="gap-3">
          {entry.dayId && (
            <View className="flex-row">
              <Button icon={Pencil} label={t("edit")} disabled={busy} onPress={onEdit} />
            </View>
          )}
          {error && <FieldError>{error}</FieldError>}
          <View className="flex-row gap-3">
            <Button
              variant="danger"
              icon={Trash2}
              label={t(busy ? "removing" : "remove")}
              disabled={busy}
              onPress={() => void run(onRemove, t("removeFailed"))}
            />
            <Button
              variant="outline"
              icon={CalendarDays}
              label={t("move")}
              disabled={busy}
              onPress={() => {
                setMoving(true);
                setError(null);
              }}
            />
          </View>
        </View>
      )}
    </Sheet>
  );
}
