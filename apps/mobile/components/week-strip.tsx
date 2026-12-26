import type { ScheduledStatus } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import X from "lucide-react-native/icons/x";
import { View } from "react-native";
import { useFormatter } from "use-intl";
import { calendarDate } from "../lib/dates";
import { useColors } from "./colors";
import { Press } from "./press";
import { Text } from "./text";

export interface StripDay {
  date: string;
  /** What the day holds, or null for nothing. */
  status: ScheduledStatus | null;
  /** The whole day in words, for screen readers. */
  label: string;
}

/** A day's mark: a shape for each status, so color is never the only signal. */
function Mark({ status, selected }: { status: ScheduledStatus | null; selected: boolean }) {
  const colors = useColors();
  if (status === "done" || status === "missed") {
    const Icon = status === "done" ? Check : X;
    const color = selected ? "background" : status === "done" ? "success" : "warning";
    return <Icon size={14} strokeWidth={3} color={colors[color]} />;
  }
  if (status === null) return null;
  return (
    <View
      className={`size-1.5 rounded-full ${
        selected ? "bg-background" : status === "upcoming" ? "bg-muted-foreground" : "bg-primary"
      }`}
    />
  );
}

/**
 * This week, Monday to Sunday, one column a day. With `onSelect` each day is a button that shows
 * its workout; without it (a rotation has no dates to open) the week is only read.
 */
export function WeekStrip({
  days,
  selected,
  today,
  label,
  onSelect,
}: {
  days: readonly StripDay[];
  selected: string;
  today: string;
  label: string;
  onSelect?: (date: string) => void;
}) {
  const format = useFormatter();
  return (
    <View accessibilityLabel={label} className="flex-row gap-1">
      {days.map((day) => {
        const current = day.date === selected;
        const box = `h-[72px] items-center justify-center gap-0.5 rounded-[18px] ${
          current ? "bg-foreground" : ""
        }`;
        const name = current
          ? "text-background"
          : day.date === today
            ? "font-semibold text-primary"
            : "text-muted-foreground";
        const face = (
          <>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.1} className={`text-sm ${name}`}>
              {format.dateTime(calendarDate(day.date), { weekday: "short", timeZone: "UTC" })}
            </Text>
            <Text
              maxFontSizeMultiplier={1.1}
              style={{ fontVariant: ["tabular-nums"] }}
              className={`text-lg leading-6 font-semibold ${
                current ? "text-background" : "text-foreground"
              }`}
            >
              {format.dateTime(calendarDate(day.date), { day: "numeric", timeZone: "UTC" })}
            </Text>
            <View className="h-3.5 items-center justify-center">
              <Mark status={day.status} selected={current} />
            </View>
          </>
        );
        return (
          <View key={day.date} className="flex-1">
            {onSelect ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel={day.label}
                accessibilityState={{ selected: current }}
                onPress={() => onSelect(day.date)}
                className={`${box} active:opacity-80`}
              >
                {face}
              </Press>
            ) : (
              <View accessible accessibilityLabel={day.label} className={box}>
                {face}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}
