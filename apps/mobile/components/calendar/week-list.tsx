import { addDays, type ScheduledEntry, weekOf } from "@formfuel/shared";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate } from "../../lib/dates";
import { Button, IconButton } from "../button";
import { Choices } from "../choices";
import { SpokenText } from "../spoken-text";
import { EntryRow } from "./entry-row";
import { useShortDate } from "./words";

export type CalendarView = "month" | "week";

export function ViewChoice({
  value,
  onChange,
}: {
  value: CalendarView;
  onChange: (view: CalendarView) => void;
}) {
  const t = useTranslations("Schedule");
  return (
    <Choices
      label={t("viewLabel")}
      options={[
        { value: "month", label: t("viewMonth") },
        { value: "week", label: t("viewWeek") },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

/** One week as a list of days with their workouts (PRD §8.3). */
export function WeekList({
  selected,
  onSelect,
  today,
  entries,
  empty,
  onOpen,
  onAdd,
}: {
  /** The week shown is the one of this day. */
  selected: string;
  onSelect: (date: string) => void;
  today: string;
  entries: readonly ScheduledEntry[];
  /** What a day with nothing on it says. */
  empty: (date: string) => string;
  onOpen: (entry: ScheduledEntry) => void;
  /** Adds a session on a day from today on; left out when the calendar is only to look at. */
  onAdd?: (date: string) => void;
}) {
  const t = useTranslations("Schedule");
  const tCalendar = useTranslations("Calendar");
  const format = useFormatter();
  const shortDate = useShortDate();
  // The phone's JavaScript has no formatRange.
  const dayMonth = (date: string) =>
    format.dateTime(calendarDate(date), { day: "numeric", month: "short", timeZone: "UTC" });
  const { start } = weekOf(selected);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <IconButton
          icon={ChevronLeft}
          label={t("earlier")}
          onPress={() => onSelect(addDays(selected, -7))}
        />
        <SpokenText accessibilityRole="header" className="text-base font-semibold text-foreground">
          {t("weekRange", { from: dayMonth(start), to: dayMonth(days[6]!) })}
        </SpokenText>
        <IconButton
          icon={ChevronRight}
          label={t("later")}
          onPress={() => onSelect(addDays(selected, 7))}
        />
      </View>
      {days.map((date) => {
        const onDay = entries.filter((entry) => entry.localDate === date);
        return (
          <View
            key={date}
            className={`gap-2 rounded-2xl border bg-card p-3 ${date === today ? "border-primary/60" : "border-border"}`}
          >
            <View className="min-h-12 flex-row items-center gap-2">
              <View className="flex-1">
                <Text
                  accessibilityRole="header"
                  className={`text-base font-semibold ${date === today ? "text-primary" : "text-card-foreground"}`}
                >
                  {date === today
                    ? tCalendar("todayHeading", { date: shortDate(date) })
                    : shortDate(date)}
                </Text>
                {onDay.length === 0 && (
                  <Text className="text-sm text-muted-foreground">{empty(date)}</Text>
                )}
              </View>
              {/* Past days are history: sessions go on today or later. */}
              {onAdd && date >= today && (
                <Button
                  fit
                  variant="ghost"
                  icon={Plus}
                  label={t("add")}
                  accessibilityLabel={t("addOn", { date: shortDate(date) })}
                  onPress={() => onAdd(date)}
                />
              )}
            </View>
            {onDay.map((entry) => (
              <EntryRow key={entry.id} entry={entry} today={today} onPress={() => onOpen(entry)} />
            ))}
          </View>
        );
      })}
    </View>
  );
}
