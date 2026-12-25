import { type DeviceOverview, nextScheduledAfter } from "@formfuel/shared";
import { useRouter } from "expo-router";
import Clock from "lucide-react-native/icons/clock";
import ListChecks from "lucide-react-native/icons/list-checks";
import Play from "lucide-react-native/icons/play";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { calendarDate, workoutPath } from "../lib/dates";
import { discardWorkout, restartWorkout } from "../lib/live";
import { Button } from "./button";
import type { Workout } from "../lib/workouts";
import { useColors } from "./colors";
import { WorkoutPreview } from "./workout-preview";
import { MuscleTags } from "./muscle-figure";
import { MuscleZoom } from "./muscle-zoom";
import { SpokenText } from "./spoken-text";

const CARD = "gap-4 rounded-2xl border border-border bg-card p-5";

/** The workout still open on this phone, to go on with it. */
export function ResumeCard({ workout }: { workout: Workout }) {
  const t = useTranslations("Live");
  const tSchedule = useTranslations("Schedule");
  const router = useRouter();
  const [asking, setAsking] = useState<"restart" | "cancel" | null>(null);
  const { account } = useAccount();
  const { id, planDayId, planDayTitle, scheduledWorkoutId } = workout.session;
  if (!planDayId) return null;
  const open = () => router.navigate(workoutPath(planDayId, scheduledWorkoutId));
  return (
    <View className="gap-4 rounded-2xl border-2 border-primary/50 bg-card p-5">
      <Badge label={tSchedule("status_inProgress")} />
      <Text accessibilityRole="header" className="text-2xl font-bold text-card-foreground">
        {planDayTitle ?? t("untitled")}
      </Text>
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
        <>
          <View className="flex-row">
            <Button large icon={Play} label={t("resume")} onPress={open} />
          </View>
          <View className="flex-row gap-2">
            <Button
              variant="ghost"
              icon={RotateCcw}
              label={t("restart")}
              accessibilityLabel={t("restartWorkout")}
              onPress={() => setAsking("restart")}
            />
            <Button
              variant="ghost"
              icon={Trash2}
              label={t("cancel")}
              accessibilityLabel={t("cancelWorkout")}
              onPress={() => setAsking("cancel")}
            />
          </View>
        </>
      )}
    </View>
  );
}

/** Next up: today's workout with what it trains and how long it takes, or a rest day. */
export function NextUpCard({ overview, today }: { overview: DeviceOverview; today: string }) {
  const t = useTranslations("Today");
  const tDay = useTranslations("PlanDay");
  const tSchedule = useTranslations("Schedule");
  const tPlan = useTranslations("PlanPage");
  const router = useRouter();
  const colors = useColors();
  const [previewing, setPreviewing] = useState(false);
  const { nextUp } = overview;
  if (!nextUp) return <RestDay overview={overview} today={today} />;
  const { completed, target } = overview.week;
  if (!overview.calendar && target !== null && completed >= target) {
    return (
      <View className={CARD}>
        <Badge label={t("targetHitBadge", { done: completed, target })} />
        <View className="gap-1">
          <Text accessibilityRole="header" className="text-2xl font-bold text-card-foreground">
            {t("targetHitHeadline")}
          </Text>
          <Text className="text-base text-muted-foreground">{t("targetHitBody", { target })}</Text>
        </View>
        <View className="flex-row">
          <Button
            large
            variant="outline"
            icon={Play}
            label={t("startNextRotation", { title: nextUp.title })}
            onPress={() => router.navigate(workoutPath(nextUp.dayId))}
          />
        </View>
      </View>
    );
  }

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
      <View className="flex-row items-start gap-3">
        <View className="flex-1 gap-2">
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
        <MuscleZoom
          name={nextUp.title}
          primary={nextUp.muscleTags}
          className="h-[84px] w-28 md:h-24 md:w-32"
        />
      </View>
      <View className="flex-row gap-3">
        <Button
          large
          icon={Play}
          label={t("start")}
          onPress={() => router.navigate(workoutPath(nextUp.dayId, overview.nextUpScheduledId))}
        />
        <Button
          large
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
    </View>
  );
}

function RestDay({ overview, today }: { overview: DeviceOverview; today: string }) {
  const t = useTranslations("Today");
  const tSchedule = useTranslations("Schedule");
  const router = useRouter();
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
      <View className="flex-row">
        <Button
          variant="secondary"
          label={t("openPlan")}
          onPress={() => router.navigate("/plan")}
        />
      </View>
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
