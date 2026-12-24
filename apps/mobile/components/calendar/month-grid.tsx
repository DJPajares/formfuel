import {
  addDays,
  addMonths,
  entryStatus,
  monthOf,
  type ScheduledEntry,
  type ScheduledStatus,
} from "@formfuel/shared";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Pressable, Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate } from "../../lib/dates";
import { IconButton } from "../button";
import { useShortDate } from "./words";

// Missed is a hollow ring, not only another color: it reads without color too.
const DOT: Record<ScheduledStatus, string> = {
  done: "bg-success",
  inProgress: "bg-primary",
  missed: "border-[1.5px] border-warning",
  today: "bg-primary",
  upcoming: "bg-primary",
};

/** A month of days to pick from, with a dot for each workout (PRD §8.3). */
export function MonthGrid({
  month,
  onMonth,
  selected,
  onSelect,
  today,
  min,
  entries,
}: {
  /** Its first day. */
  month: string;
  onMonth: (month: string) => void;
  selected: string | null;
  onSelect: (date: string) => void;
  today: string;
  /** The first day that can be picked. */
  min?: string;
  /** Left out while what the days hold isn't known. */
  entries?: readonly ScheduledEntry[];
}) {
  const t = useTranslations("Calendar");
  const format = useFormatter();
  const shortDate = useShortDate();
  const { from, to } = monthOf(month);
  const weeks: string[][] = [];
  for (let start = from; start <= to; start = addDays(start, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  }

  function label(date: string, onDate: readonly ScheduledEntry[]) {
    const day = { date: shortDate(date), today: date === today ? "yes" : "no" };
    if (!entries) return t("dayOnly", day);
    const statuses = onDate.map((entry) => entryStatus(entry, today));
    const count = (...of: ScheduledStatus[]) => statuses.filter((s) => of.includes(s)).length;
    const parts = [
      [count("inProgress"), "dayInProgress"],
      [count("today", "upcoming"), "dayPlanned"],
      [count("done"), "dayDone"],
      [count("missed"), "dayMissed"],
    ] as const;
    const summary = parts.flatMap(([n, key]) => (n > 0 ? [t(key, { count: n })] : [])).join(", ");
    return t("dayLabel", {
      ...day,
      summary: summary || t("dayNothing"),
    });
  }

  return (
    <View className="gap-1">
      <View className="flex-row items-center justify-between">
        <IconButton
          icon={ChevronLeft}
          label={t("previousMonth")}
          disabled={min !== undefined && month <= min}
          onPress={() => onMonth(addMonths(month, -1))}
        />
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          className="text-base font-semibold text-foreground"
        >
          {format.dateTime(calendarDate(month), {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </Text>
        <IconButton
          icon={ChevronRight}
          label={t("nextMonth")}
          onPress={() => onMonth(addMonths(month, 1))}
        />
      </View>
      {/* Each day says its weekday. */}
      <View
        className="flex-row"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {weeks[0]!.map((date) => (
          <Text key={date} className="flex-1 text-center text-xs text-muted-foreground">
            {format.dateTime(calendarDate(date), { weekday: "narrow", timeZone: "UTC" })}
          </Text>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]} className="flex-row">
          {week.map((date) => {
            const onDate = (entries ?? []).filter((entry) => entry.localDate === date);
            const on = date === selected;
            const disabled = min !== undefined && date < min;
            const outside = date.slice(0, 7) !== month.slice(0, 7);
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityLabel={label(date, onDate)}
                accessibilityState={{ selected: on, disabled }}
                disabled={disabled}
                onPress={() => onSelect(date)}
                className={`h-12 flex-1 items-center justify-center gap-1 rounded-xl active:opacity-80 ${
                  on ? "bg-primary/20" : ""
                } ${disabled ? "opacity-40" : ""}`}
              >
                {/* Android leaves out a view with nothing to draw. Once it is drawn, it gets only
                    what changed: a color, without the round corners. */}
                <View
                  collapsable={false}
                  className={`size-7 items-center justify-center rounded-full ${
                    on ? "bg-primary" : date === today ? "border border-primary" : ""
                  }`}
                >
                  <Text
                    maxFontSizeMultiplier={1.4}
                    className={`text-base ${
                      on
                        ? "font-bold text-primary-foreground"
                        : date === today
                          ? "font-bold text-primary"
                          : outside
                            ? "text-muted-foreground"
                            : "text-foreground"
                    }`}
                  >
                    {Number(date.slice(8))}
                  </Text>
                </View>
                <View className="h-1.5 flex-row gap-0.5">
                  {onDate.slice(0, 3).map((entry) => (
                    <View
                      key={entry.id}
                      className={`size-1.5 rounded-full ${DOT[entryStatus(entry, today)]}`}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
