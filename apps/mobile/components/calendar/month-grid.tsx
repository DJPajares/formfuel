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
import { View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "../press";
import { calendarDate } from "../../lib/dates";
import { useBeside } from "../breakpoints";
import { IconButton } from "../button";
import { SpokenText } from "../spoken-text";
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
  roomy = false,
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
  /** From a tablet on, the days are tall and name their workouts. */
  roomy?: boolean;
}) {
  const t = useTranslations("Calendar");
  const format = useFormatter();
  const shortDate = useShortDate();
  const tall = useBeside() && roomy;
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
        <SpokenText accessibilityRole="header" className="text-base font-semibold text-foreground">
          {format.dateTime(calendarDate(month), {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </SpokenText>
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
            {format.dateTime(calendarDate(date), { weekday: "short", timeZone: "UTC" })}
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
              <Press
                key={date}
                accessibilityRole="button"
                accessibilityLabel={label(date, onDate)}
                accessibilityState={{ selected: on, disabled }}
                disabled={disabled}
                onPress={() => onSelect(date)}
                className={`flex-1 active:opacity-80 ${tall ? "h-24 lg:h-28" : "h-12"}`}
              >
                {/* Android leaves out a view with nothing to draw. Once it is drawn, it gets only
                    what changed: a color, without the round corners. */}
                {tall ? (
                  <TallDay date={date} on={on} today={today} outside={outside} entries={onDate} />
                ) : (
                  <View
                    collapsable={false}
                    className={`mx-0.5 flex-1 items-center justify-center gap-0.5 rounded-xl ${
                      on ? "bg-primary" : ""
                    } ${disabled ? "opacity-40" : ""}`}
                  >
                    <Text
                      maxFontSizeMultiplier={1.4}
                      className={`text-base md:text-sm ${
                        on
                          ? "font-bold text-primary-foreground"
                          : date === today
                            ? "font-bold text-primary"
                            : outside
                              ? "text-muted-foreground"
                              : "font-medium text-foreground"
                      }`}
                    >
                      {Number(date.slice(8))}
                    </Text>
                    <View className="absolute bottom-1 h-1.5 flex-row gap-0.5">
                      {onDate.slice(0, 3).map((entry) => (
                        <View
                          key={entry.id}
                          className={`size-1.5 rounded-full ${on ? "bg-primary-foreground" : DOT[entryStatus(entry, today)]}`}
                        />
                      ))}
                    </View>
                  </View>
                )}
              </Press>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** A day with room for the names of its workouts. The day itself says them to a screen reader. */
function TallDay({
  date,
  on,
  today,
  outside,
  entries,
}: {
  date: string;
  on: boolean;
  today: string;
  outside: boolean;
  entries: readonly ScheduledEntry[];
}) {
  const t = useTranslations("Calendar");
  return (
    <View
      collapsable={false}
      className={`m-0.5 flex-1 gap-1 rounded-xl border-2 p-1 ${
        on ? "border-primary bg-surface-raised" : "border-transparent"
      } ${outside ? "opacity-60" : ""}`}
    >
      <View
        collapsable={false}
        className={`size-6 items-center justify-center rounded-full ${date === today ? "bg-primary" : ""}`}
      >
        <Text
          maxFontSizeMultiplier={1.2}
          className={`text-sm font-medium ${date === today ? "text-primary-foreground" : "text-foreground"}`}
        >
          {Number(date.slice(8))}
        </Text>
      </View>
      {entries.slice(0, 2).map((entry) => (
        <View
          key={entry.id}
          className="flex-row items-center gap-1.5 rounded-md bg-surface-raised px-1.5 py-1"
        >
          <View className={`size-1.5 rounded-full ${DOT[entryStatus(entry, today)]}`} />
          <Text numberOfLines={1} className="flex-1 text-xs font-semibold text-foreground">
            {entry.title}
          </Text>
        </View>
      ))}
      {entries.length > 2 && (
        <Text className="px-1 text-xs text-muted-foreground">
          {t("moreCount", { count: entries.length - 2 })}
        </Text>
      )}
    </View>
  );
}
