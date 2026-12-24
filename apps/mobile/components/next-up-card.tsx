import { type DeviceOverview, isMuscle, nextScheduledAfter } from "@formfuel/shared";
import { useRouter } from "expo-router";
import Clock from "lucide-react-native/icons/clock";
import Play from "lucide-react-native/icons/play";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate, workoutPath } from "../lib/dates";
import { Button } from "./button";
import type { Workout } from "../lib/workouts";
import { useColors } from "./colors";
import { WebButton } from "./web-button";

const CARD = "gap-4 rounded-2xl border border-border bg-card p-5";

/** The workout still open on this phone, to go on with it. */
export function ResumeCard({ workout }: { workout: Workout }) {
  const t = useTranslations("Live");
  const tSchedule = useTranslations("Schedule");
  const router = useRouter();
  const { planDayId, planDayTitle, scheduledWorkoutId } = workout.session;
  if (!planDayId) return null;
  return (
    <View className="gap-4 rounded-2xl border-2 border-primary/50 bg-card p-5">
      <Badge label={tSchedule("status_inProgress")} />
      <Text accessibilityRole="header" className="text-2xl font-bold text-card-foreground">
        {planDayTitle ?? t("untitled")}
      </Text>
      <View className="flex-row">
        <Button
          large
          icon={Play}
          label={t("resume")}
          onPress={() => router.navigate(workoutPath(planDayId, scheduledWorkoutId))}
        />
      </View>
    </View>
  );
}

/** Next up: today's workout with what it trains and how long it takes, or a rest day. */
export function NextUpCard({ overview, today }: { overview: DeviceOverview; today: string }) {
  const t = useTranslations("Today");
  const tDay = useTranslations("PlanDay");
  const tSchedule = useTranslations("Schedule");
  const router = useRouter();
  const colors = useColors();
  const { nextUp } = overview;
  if (!nextUp) return <RestDay overview={overview} today={today} />;

  return (
    <View className={CARD}>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Badge
          label={
            overview.calendar
              ? tSchedule("scheduledToday")
              : tDay("nextUpDay", { position: nextUp.position + 1, count: overview.dayCount })
          }
        />
        <View className="flex-row items-center gap-1.5">
          <Clock size={16} color={colors["muted-foreground"]} />
          <Text className="text-sm font-medium text-muted-foreground">
            {tDay("minutes", { minutes: nextUp.estimatedMinutes })}
          </Text>
        </View>
      </View>
      <View className="gap-2">
        <Text accessibilityRole="header" className="text-2xl font-bold text-card-foreground">
          {nextUp.title}
        </Text>
        <MuscleTags tags={nextUp.muscleTags} />
        {nextUp.description && (
          <Text numberOfLines={3} className="text-base text-muted-foreground">
            {nextUp.description}
          </Text>
        )}
      </View>
      <View className="flex-row">
        <Button
          large
          icon={Play}
          label={t("start")}
          onPress={() => router.navigate(workoutPath(nextUp.dayId, overview.nextUpScheduledId))}
        />
      </View>
    </View>
  );
}

function RestDay({ overview, today }: { overview: DeviceOverview; today: string }) {
  const t = useTranslations("Today");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const next = nextScheduledAfter(overview, today);
  const done = (overview.calendar?.entries ?? []).some(
    (entry) => entry.localDate === today && entry.doneDate !== null,
  );
  return (
    <View className={CARD}>
      <Badge label={tSchedule(done ? "doneTodayBadge" : "restBadge")} />
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-2xl font-bold text-card-foreground">
          {tSchedule(done ? "doneToday" : "restHeadline")}
        </Text>
        <Text className="text-base text-muted-foreground">
          {next
            ? tSchedule("restNext", {
                title: next.title,
                date: format.dateTime(calendarDate(next.localDate), {
                  weekday: "long",
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                }),
              })
            : tSchedule("restNothingNext")}
        </Text>
      </View>
      <WebButton path="/plan" label={t("openPlan")} />
    </View>
  );
}

function Badge({ label }: { label: string }) {
  return (
    <View className="self-start rounded-full bg-primary/15 px-3 py-1">
      <Text className="text-sm font-semibold text-primary">{label}</Text>
    </View>
  );
}

function MuscleTags({ tags }: { tags: readonly string[] }) {
  const t = useTranslations("Muscles");
  const tDay = useTranslations("PlanDay");
  if (tags.length === 0) return null;
  const names = tags.map((tag) => (isMuscle(tag) ? t(tag) : tag));
  return (
    <View
      accessible
      accessibilityLabel={`${tDay("muscles")}: ${names.join(", ")}`}
      className="flex-row flex-wrap gap-1.5"
    >
      {names.map((name) => (
        <View
          key={name}
          className="flex-row items-center gap-1.5 rounded-full bg-surface-raised px-2.5 py-0.5"
        >
          <View className="size-2 rounded-full bg-muscle-primary" />
          <Text className="text-sm font-medium text-foreground">{name}</Text>
        </View>
      ))}
    </View>
  );
}
