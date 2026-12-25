import { addDays, type ScheduledEntry, weekOf } from "@formfuel/shared";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import { View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate } from "../../lib/dates";
import { IconButton } from "../button";
import { useColors } from "../colors";
import { Press } from "../press";
import { SpokenText } from "../spoken-text";
import { EntryRow } from "./entry-row";
import { useShortDate } from "./words";

export type CalendarView = "month" | "week";

/** A month or a week, with the way back to today when another day is shown. */
export function ViewChoice({
  value,
  onChange,
  onToday,
}: {
  value: CalendarView;
  onChange: (view: CalendarView) => void;
  /** Left out when today is shown. */
  onToday?: () => void;
}) {
  const t = useTranslations("Schedule");
  const tCalendar = useTranslations("Calendar");
  return (
    <View className="flex-row items-center justify-between gap-2">
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t("viewLabel")}
        className="flex-row gap-1.5"
      >
        {(["month", "week"] as const).map((view) => (
          <Press
            key={view}
            accessibilityRole="radio"
            accessibilityState={{ checked: view === value }}
            onPress={() => onChange(view)}
            className={`h-11 justify-center rounded-lg border border-input px-4 active:opacity-80 ${
              view === value ? "bg-surface-raised" : ""
            }`}
          >
            <Text className="text-sm font-medium text-foreground">
              {t(view === "month" ? "viewMonth" : "viewWeek")}
            </Text>
          </Press>
        ))}
      </View>
      {onToday && (
        <Press
          accessibilityRole="button"
          onPress={onToday}
          className="h-11 justify-center px-3 active:opacity-80"
        >
          <Text className="text-sm font-semibold text-primary">{tCalendar("today")}</Text>
        </Press>
      )}
    </View>
  );
}

/** One week as a list of days with their workouts (PRD §8.3). */
export function WeekList({
  selected,
  onSelect,
  today,
  entries,
  onOpen,
  onAdd,
}: {
  /** The week shown is the one of this day. */
  selected: string;
  onSelect: (date: string) => void;
  today: string;
  entries: readonly ScheduledEntry[];
  onOpen: (entry: ScheduledEntry) => void;
  /** Adds a session on a day from today on; left out when the calendar is only to look at. */
  onAdd?: (date: string) => void;
}) {
  const t = useTranslations("Schedule");
  const tCalendar = useTranslations("Calendar");
  const format = useFormatter();
  const colors = useColors();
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
      <View className="gap-1.5 md:flex-row">
        {days.map((date) => {
          const onDay = entries.filter((entry) => entry.localDate === date);
          const isToday = date === today;
          return (
            <View
              key={date}
              className={`min-h-12 flex-row items-start gap-2 rounded-xl border bg-card p-2 md:min-h-72 md:flex-1 md:flex-col ${
                isToday ? "border-primary/60" : "border-border"
              }`}
            >
              <Text
                accessibilityRole="header"
                accessibilityLabel={
                  isToday ? tCalendar("todayHeading", { date: shortDate(date) }) : undefined
                }
                className={`w-24 pt-2 text-sm font-semibold md:w-auto md:pt-0 ${
                  isToday ? "text-primary" : "text-muted-foreground"
                }`}
              >
                {shortDate(date)}
              </Text>
              <View className="flex-1 gap-1 md:w-full">
                {onDay.map((entry) => (
                  <EntryRow
                    key={entry.id}
                    entry={entry}
                    today={today}
                    onPress={() => onOpen(entry)}
                  />
                ))}
                {/* Past days are history: sessions go on today or later. */}
                {onAdd && date >= today && (
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={t("addOn", { date: shortDate(date) })}
                    onPress={() => onAdd(date)}
                    className="h-11 flex-row items-center gap-1.5 self-start rounded-lg px-2 active:opacity-80"
                  >
                    <Plus size={16} color={colors["muted-foreground"]} />
                    <Text className="text-sm font-medium text-muted-foreground">{t("add")}</Text>
                  </Press>
                )}
                {!onAdd && onDay.length === 0 && (
                  <Text className="pt-2 text-sm text-muted-foreground md:pt-0">
                    {t(date < today ? "nothingShort" : "restShort")}
                  </Text>
                )}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
