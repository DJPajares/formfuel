import { type DeviceOverview, overviewOnDevice, type PlanOverview } from "@formfuel/shared";
import { router } from "expo-router";
import Clock from "lucide-react-native/icons/clock";
import ListChecks from "lucide-react-native/icons/list-checks";
import Play from "lucide-react-native/icons/play";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../../components/text";
import { useFormatter, useTranslations } from "use-intl";
import { Button } from "../../components/button";
import { useShortDate } from "../../components/calendar/words";
import { useColors } from "../../components/colors";
import { CoachSwitch } from "../../components/coach-switch";
import { Hero } from "../../components/glow";
import { Grid } from "../../components/grid";
import { MuscleTags } from "../../components/muscle-figure";
import { MuscleZoom } from "../../components/muscle-zoom";
import { NextUpCard, ResumeCard } from "../../components/next-up-card";
import { GroupLabel } from "../../components/page-title";
import { PlanGate } from "../../components/plan-gate";
import { Screen } from "../../components/screen";
import { Ring } from "../../components/week-card";
import { WeekSchedule } from "../../components/week-schedule";
import { WorkoutPreview } from "../../components/workout-preview";
import { useAccount } from "../../lib/account";
import { workoutPath } from "../../lib/dates";
import { useFinishedHere, useOpenWorkout } from "../../lib/live";
import { useToday } from "../../lib/use-today";

/** The client's whole plan: what is next, this week, and every other workout (PRD §8). */
export default function PlanScreen() {
  const { overview, inbox } = useAccount();
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    await Promise.all([overview.refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void refresh()}>
      <CoachSwitch />
      <PlanGate retry={() => void refresh()} retrying={refreshing}>
        {(plan) => <Plan plan={plan} />}
      </PlanGate>
    </Screen>
  );
}

function Plan({ plan }: { plan: PlanOverview }) {
  const { account } = useAccount();
  const today = useToday();
  const open = useOpenWorkout(account.id);
  const finished = useFinishedHere(account.id);
  const overview = overviewOnDevice(plan, finished, today);
  return (
    <View className="gap-5">
      {open && <ResumeCard workout={open} />}
      <PlanHero overview={overview} />
      {overview.calendar && <WeekSchedule overview={overview} today={today} />}
      {overview.nextUp && <NextUpCard marked overview={overview} today={today} />}
      <OtherWorkouts overview={overview} />
    </View>
  );
}

/** The plan's name, and this week's sessions as a ring. */
function PlanHero({ overview }: { overview: DeviceOverview }) {
  const t = useTranslations("PlanPage");
  const tDay = useTranslations("PlanDay");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const { calendar, dayCount, planTitle } = overview;
  const { completed, target } = overview.week;
  const met = target !== null && completed >= target;
  const week =
    target === null
      ? calendar
        ? tSchedule("weekNothing")
        : tDay("weekNoTarget", { completed })
      : calendar
        ? tSchedule("weekDone", { completed, target })
        : tDay("week", { completed, target });
  return (
    <Hero tone={met ? "celebrate" : "steady"}>
      <View className="flex-row items-center gap-4">
        <View className="flex-1 gap-1">
          <Text className="text-sm font-semibold tracking-wider text-primary uppercase">
            {t("activePlan")}
          </Text>
          <Text
            accessibilityRole="header"
            className="text-2xl font-bold tracking-tight text-card-foreground"
          >
            {planTitle || t("title")}
          </Text>
          <Text className="text-base text-muted-foreground md:text-sm">
            {t(calendar ? "workoutsSummary" : "splitSummary", { count: dayCount })}
          </Text>
        </View>
        <View accessible accessibilityLabel={week}>
          <Ring
            share={target ? Math.min(1, completed / target) : completed > 0 ? 1 : 0}
            full={met}
            label={
              target === null
                ? format.number(completed)
                : t("ringFraction", { done: completed, target })
            }
          />
        </View>
      </View>
    </Hero>
  );
}

type Workout = PlanOverview["days"][number] & {
  /** The date it is planned for, on a calendar. */
  entry: { id: string; localDate: string } | null;
};

/** The other days of a rotation, or the calendar's other workouts of this and next week. */
function otherWorkouts({ days, nextUp, calendar }: DeviceOverview): Workout[] {
  const others = days.filter((day) => day.dayId !== nextUp?.dayId);
  if (!calendar) return others.map((day) => ({ ...day, entry: null }));
  return others.flatMap((day) => {
    const entry = calendar.entries.find((one) => one.dayId === day.dayId && one.doneDate === null);
    return entry ? [{ ...day, entry }] : [];
  });
}

function OtherWorkouts({ overview }: { overview: DeviceOverview }) {
  const t = useTranslations("PlanPage");
  const tDay = useTranslations("PlanDay");
  const shortDate = useShortDate();
  const [previewed, setPreviewed] = useState<Workout | null>(null);
  const workouts = otherWorkouts(overview);
  if (workouts.length === 0) return null;
  const when = ({ entry, position }: Workout) =>
    entry
      ? shortDate(entry.localDate)
      : t("dayOf", { position: position + 1, count: overview.dayCount });
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-baseline justify-between gap-2">
        <GroupLabel>{t(overview.calendar ? "allWorkoutsHeading" : "allDaysHeading")}</GroupLabel>
        <Text className="text-sm text-muted-foreground">{t("anyDay")}</Text>
      </View>
      <Grid desktop={3}>
        {workouts.map((workout) => (
          <WorkoutCard
            key={workout.dayId}
            workout={workout}
            when={when(workout)}
            onPreview={() => setPreviewed(workout)}
          />
        ))}
      </Grid>
      {previewed && (
        <WorkoutPreview
          workout={{
            dayId: previewed.dayId,
            title: previewed.title,
            meta: `${when(previewed)} · ${tDay("minutes", { minutes: previewed.estimatedMinutes })}`,
            scheduledId: previewed.entry?.id,
          }}
          start={{ label: t("startWorkout") }}
          onClose={() => setPreviewed(null)}
        />
      )}
    </View>
  );
}

function WorkoutCard({
  workout: { dayId, title, description, muscleTags, estimatedMinutes, entry },
  when,
  onPreview,
}: {
  workout: Workout;
  when: string;
  onPreview: () => void;
}) {
  const t = useTranslations("PlanPage");
  const tDay = useTranslations("PlanDay");
  const colors = useColors();
  return (
    <View className="grow justify-between gap-4 rounded-2xl border border-border bg-card p-5">
      <View className="gap-2.5">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="text-sm font-semibold tracking-wider text-muted-foreground uppercase">
            {when}
          </Text>
          <View className="flex-row items-center gap-1">
            <Clock size={14} color={colors["muted-foreground"]} />
            <Text className="text-sm text-muted-foreground">
              {tDay("minutes", { minutes: estimatedMinutes })}
            </Text>
          </View>
        </View>
        <View className="flex-row items-start gap-3">
          <View className="flex-1 gap-1">
            <Text
              accessibilityRole="header"
              className="text-lg font-semibold tracking-tight text-card-foreground"
            >
              {title}
            </Text>
            {description && (
              <Text numberOfLines={2} className="text-base text-muted-foreground md:text-sm">
                {description}
              </Text>
            )}
          </View>
          <MuscleZoom name={title} primary={muscleTags} className="h-[60px] w-20" />
        </View>
        <MuscleTags tags={muscleTags} />
      </View>
      <View className="flex-row gap-2 border-t border-border pt-3">
        <Button
          small
          round
          variant="secondary"
          icon={ListChecks}
          label={t("preview")}
          accessibilityLabel={t("previewDay", { title })}
          onPress={onPreview}
        />
        <Button
          small
          round
          fit
          variant="soft"
          icon={Play}
          label={t("start")}
          accessibilityLabel={t("startDay", { title })}
          onPress={() => router.navigate(workoutPath(dayId, entry?.id))}
        />
      </View>
    </View>
  );
}
