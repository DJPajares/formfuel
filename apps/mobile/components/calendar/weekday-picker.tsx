import { addDays, type IsoWeekday } from "@formfuel/shared";
import { View } from "react-native";
import { Text } from "../text";
import { useFormatter } from "use-intl";
import { Press } from "../press";
import { calendarDate } from "../../lib/dates";

/** A Monday, to name the weekdays in the phone's language. */
const A_MONDAY = "2024-01-01";
const WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];

/** The days of the week to train on. */
export function WeekdayPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: readonly IsoWeekday[];
  onChange: (weekdays: IsoWeekday[]) => void;
}) {
  const format = useFormatter();
  const name = (weekday: IsoWeekday, style: "long" | "narrow") =>
    format.dateTime(calendarDate(addDays(A_MONDAY, weekday - 1)), {
      weekday: style,
      timeZone: "UTC",
    });
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <View className="flex-row gap-1">
        {WEEKDAYS.map((weekday) => {
          const on = value.includes(weekday);
          return (
            <Press
              key={weekday}
              accessibilityRole="checkbox"
              accessibilityLabel={name(weekday, "long")}
              accessibilityState={{ checked: on }}
              onPress={() =>
                onChange(WEEKDAYS.filter((day) => (day === weekday ? !on : value.includes(day))))
              }
              className={`h-12 flex-1 items-center justify-center rounded-xl border active:opacity-80 ${
                on ? "border-primary bg-primary" : "border-border"
              }`}
            >
              <Text
                className={`text-base font-semibold ${
                  on ? "text-primary-foreground" : "text-foreground"
                }`}
              >
                {name(weekday, "narrow")}
              </Text>
            </Press>
          );
        })}
      </View>
    </View>
  );
}
