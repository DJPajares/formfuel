import { type DeviceOverview, nextScheduledAfter } from "@formfuel/shared";
import { useRouter } from "expo-router";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Check from "lucide-react-native/icons/check";
import Clock from "lucide-react-native/icons/clock";
import ListChecks from "lucide-react-native/icons/list-checks";
import Moon from "lucide-react-native/icons/moon";
import Play from "lucide-react-native/icons/play";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import Sparkles from "lucide-react-native/icons/sparkles";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { calendarDate, workoutPath } from "../lib/dates";
import { discardWorkout, restartWorkout } from "../lib/live";
import { useBeside } from "./breakpoints";
import { Button } from "./button";
import { Hero } from "./glow";
import { Pill } from "./pill";
import type { Workout } from "../lib/workouts";
import { useColors } from "./colors";
import { WorkoutPreview } from "./workout-preview";
import { MuscleTags } from "./muscle-figure";
import { MuscleZoom } from "./muscle-zoom";
import { SpokenText } from "./spoken-text";

/** The workout still open on this phone, to go on with it. */
export function ResumeCard({ workout }: { workout: Workout }) {
  const t = useTranslations("Live");
  const tToday = useTranslations("Today");
  const beside = useBeside();
  const router = useRouter();
  const [asking, setAsking] = useState<"restart" | "cancel" | null>(null);
  const { account, overview } = useAccount();
  const planTitle = overview.data?.planTitle;
  const { id, planDayId, planDayTitle, scheduledWorkoutId } = workout.session;
  if (!planDayId) return null;
  const open = () => router.navigate(workoutPath(planDayId, scheduledWorkoutId));
  return (
    <Hero tone="care" marked className="gap-4 md:p-6">
      <Pill tone="warning" label={tToday("inProgressBadge")} />
      <View className="gap-1">
        <Text
          accessibilityRole="header"
          className="text-2xl font-bold tracking-tight text-card-foreground"
        >
          {planDayTitle ?? t("untitled")}
        </Text>
        {planTitle && (
          <Text className="text-base text-muted-foreground md:text-sm">
            {tToday("planName", { title: planTitle })}
          </Text>
        )}
      </View>
      {asking ? (
        <>
          <SpokenText urgent className="text-base font-medium text-card-foreground">
            {t(asking === "restart" ? "restartConfirmToday" : "cancelConfirmToday")}
          </SpokenText>
          <View className="flex-row gap-2">
            <Button variant="outline" label={t("keepGoing")} onPress={() => setAsking(null)} />
            <Button
              variant="danger"
              label={t(asking === "restart" ? "restartWorkout" : "cancelWorkout")}
              onPress={() => {
                setAsking(null);
                if (asking === "cancel") return discardWorkout(account.id, id);
                restartWorkout(account.id, id);
                open();
              }}
            />
          </View>
        </>
      ) : (
        <View className="gap-2 md:flex-row">
          <View className="flex-row">
            <Button round fit={beside} icon={Play} label={t("resume")} onPress={open} />
          </View>
          <View className="flex-row gap-2">
            <Button
              round
              fit={beside}
              variant="outline"
              icon={RotateCcw}
              label={t("restart")}
              accessibilityLabel={t("restartWorkout")}
              onPress={() => setAsking("restart")}
            />
            <Button
              round
              fit={beside}
              variant="quietDanger"
              icon={Trash2}
              label={t("cancel")}
              accessibilityLabel={t("cancelWorkout")}
              onPress={() => setAsking("cancel")}
            />
          </View>
        </View>
      )}
    </Hero>
  );
}

/** Next up: today's workout with what it trains and how long it takes, or a rest day. */
export function NextUpCard({
  overview,
  today,
  marked = false,
}: {
  overview: DeviceOverview;
  today: string;
  /** Outlined, among a plan's other workouts. */
  marked?: boolean;
}) {
  const t = useTranslations("Today");
  const tDay = useTranslations("PlanDay");
  const tSchedule = useTranslations("Schedule");
  const tPlan = useTranslations("PlanPage");
  const router = useRouter();
  const colors = useColors();
  const beside = useBeside();
  const [previewing, setPreviewing] = useState(false);
  const { nextUp } = overview;
  if (!nextUp) return <RestDay overview={overview} today={today} />;
  const { completed, target } = overview.week;
  if (!overview.calendar && target !== null && completed >= target) {
    return (
      <Hero tone="celebrate" className="gap-4 md:p-6">
        <Pill
          tone="success"
          icon={Sparkles}
          label={t("targetHitBadge", { done: completed, target })}
        />
        <View className="gap-1">
          <Text accessibilityRole="header" className="text-2xl font-bold text-card-foreground">
            {t("targetHitHeadline")}
          </Text>
          <Text className="text-base text-muted-foreground">{t("targetHitBody", { target })}</Text>
        </View>
        <View className="flex-row">
          <Button
            round
            fit={beside}
            variant="outline"
            icon={Play}
            label={t("startNextRotation", { title: nextUp.title })}
            onPress={() => router.navigate(workoutPath(nextUp.dayId))}
          />
        </View>
      </Hero>
    );
  }

  return (
    <Hero marked={marked} className="gap-4 md:p-6">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Pill
          icon={overview.calendar ? CalendarDays : Sparkles}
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
      <View className="flex-row items-start gap-3">
        <View className="flex-1 gap-2">
          <Text
            accessibilityRole="header"
            className="text-2xl font-bold tracking-tight text-card-foreground md:text-3xl"
          >
            {nextUp.title}
          </Text>
          <MuscleTags tags={nextUp.muscleTags} />
          {nextUp.description && (
            <Text numberOfLines={3} className="text-base text-muted-foreground">
              {nextUp.description}
            </Text>
          )}
        </View>
        <MuscleZoom
          name={nextUp.title}
          primary={nextUp.muscleTags}
          className="h-[72px] w-24 md:h-24 md:w-32"
        />
      </View>
      <View className="flex-row gap-3">
        <Button
          round
          fit={beside}
          icon={Play}
          label={t("start")}
          onPress={() => router.navigate(workoutPath(nextUp.dayId, overview.nextUpScheduledId))}
        />
        <Button
          round
          fit
          variant="outline"
          icon={ListChecks}
          label={tPlan("preview")}
          accessibilityLabel={tPlan("previewDay", { title: nextUp.title })}
          onPress={() => setPreviewing(true)}
        />
      </View>
      {previewing && (
        <WorkoutPreview
          workout={{
            dayId: nextUp.dayId,
            title: nextUp.title,
            meta: tDay("minutes", { minutes: nextUp.estimatedMinutes }),
            scheduledId: overview.nextUpScheduledId,
          }}
          start={{ label: t("start") }}
          onClose={() => setPreviewing(false)}
        />
      )}
    </Hero>
  );
}

function RestDay({ overview, today }: { overview: DeviceOverview; today: string }) {
  const tSchedule = useTranslations("Schedule");
  const router = useRouter();
  const format = useFormatter();
  const beside = useBeside();
  const next = nextScheduledAfter(overview, today);
  const done = (overview.calendar?.entries ?? []).some(
    (entry) => entry.localDate === today && entry.doneDate !== null,
  );
  return (
    <Hero className="gap-4 md:p-6">
      <Pill
        tone="quiet"
        icon={done ? Check : Moon}
        label={tSchedule(done ? "doneTodayBadge" : "restBadge")}
      />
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
      <View className="flex-row">
        <Button
          fit={beside}
          variant="outline"
          icon={Play}
          label={tSchedule("trainAnyway")}
          onPress={() => router.navigate("/plan")}
        />
      </View>
    </Hero>
  );
}
