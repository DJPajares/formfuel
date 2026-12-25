import { type DeviceOverview, entryStatus, type ScheduledEntry } from "@formfuel/shared";
import { useRouter } from "expo-router";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "./press";
import { calendarDate, workoutPath } from "../lib/dates";
import { Button } from "./button";
import { STATUS_COLOR } from "./schedule-status";

/** This week's scheduled workouts with their status (PRD §8.3). A missed one can be done late. */
export function WeekSchedule({ overview, today }: { overview: DeviceOverview; today: string }) {
  const t = useTranslations("Schedule");
  const router = useRouter();
  const { weekStart, weekEnd } = overview.week;
  const entries = (overview.calendar?.entries ?? []).filter(
    (entry) => entry.localDate >= weekStart && entry.localDate <= weekEnd,
  );
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-2">
        <Text
          accessibilityRole="header"
          className="shrink text-sm font-semibold text-muted-foreground"
        >
          {t("clientHeading")}
        </Text>
        <Button
          fit
          variant="ghost"
          icon={CalendarDays}
          label={t("openCalendar")}
          accessibilityLabel={t("openCalendarLabel")}
          onPress={() => router.navigate("/calendar")}
        />
      </View>
      <View className="rounded-2xl border border-border bg-card p-1.5">
        {entries.length === 0 ? (
          <Text className="p-3 text-base text-muted-foreground">{t("clientEmpty")}</Text>
        ) : (
          entries.map((entry) => <Entry key={entry.id} entry={entry} today={today} />)
        )}
      </View>
    </View>
  );
}

function Entry({ entry, today }: { entry: ScheduledEntry; today: string }) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const router = useRouter();
  const status = entryStatus(entry, today);
  const now = status === "today" || status === "inProgress";
  const { title, dayId } = entry;
  const start = {
    done: null,
    inProgress: { label: t("resume"), spoken: t("resumeLabelFor", { title }) },
    today: { label: t("start"), spoken: t("startLabelFor", { title }) },
    upcoming: { label: t("start"), spoken: t("startLabelFor", { title }) },
    missed: { label: t("doLate"), spoken: t("doLateLabel", { title }) },
  }[status];
  return (
    <View
      // Android would drop the round corners when the color comes later.
      collapsable={false}
      className={`min-h-16 flex-row items-center gap-3 rounded-xl px-3 py-2 ${now ? "bg-primary/10" : ""}`}
    >
      <Text className="w-14 text-sm font-semibold text-muted-foreground">
        {format.dateTime(calendarDate(entry.localDate), {
          weekday: "short",
          day: "numeric",
          timeZone: "UTC",
        })}
      </Text>
      <View className="flex-1">
        <Text numberOfLines={2} className="text-base font-semibold text-card-foreground">
          {title}
        </Text>
        <Text className={`text-sm font-medium ${STATUS_COLOR[status]}`}>
          {t(`status_${status}`)}
        </Text>
      </View>
      {start && dayId && (
        <Press
          accessibilityRole="button"
          accessibilityLabel={start.spoken}
          onPress={() => router.navigate(workoutPath(dayId, entry.id))}
          className={`min-h-12 justify-center rounded-full px-4 active:opacity-80 ${
            now ? "bg-primary" : "bg-secondary"
          }`}
        >
          <Text
            className={`text-sm font-semibold ${
              now ? "text-primary-foreground" : "text-secondary-foreground"
            }`}
          >
            {start.label}
          </Text>
        </Press>
      )}
    </View>
  );
}
