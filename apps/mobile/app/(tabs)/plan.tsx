import { type DeviceOverview, overviewOnDevice, type PlanOverview } from "@formfuel/shared";
import { router } from "expo-router";
import Clock from "lucide-react-native/icons/clock";
import ListChecks from "lucide-react-native/icons/list-checks";
import Play from "lucide-react-native/icons/play";
import { useState } from "react";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { Button } from "../../components/button";
import { useShortDate } from "../../components/calendar/words";
import { useColors } from "../../components/colors";
import { CoachSwitch } from "../../components/coach-switch";
import { MuscleTags } from "../../components/muscle-figure";
import { MuscleZoom } from "../../components/muscle-zoom";
import { NextUpCard, ResumeCard } from "../../components/next-up-card";
import { PlanGate } from "../../components/plan-gate";
import { Screen } from "../../components/screen";
import { TabHeading } from "../../components/tab-heading";
import { Ring } from "../../components/week-card";
import { WeekSchedule } from "../../components/week-schedule";
import { WorkoutPreview } from "../../components/workout-preview";
import { useAccount } from "../../lib/account";
import { workoutPath } from "../../lib/dates";
import { useFinishedHere, useOpenWorkout } from "../../lib/live";
import { useToday } from "../../lib/use-today";

/** The client's whole plan: what is next, this week, and every other workout (PRD §8). */
export default function PlanScreen() {
  const t = useTranslations("PlanPage");
  const { overview, inbox } = useAccount();
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    await Promise.all([overview.refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  return (
    <Screen inTabs refreshing={refreshing} onRefresh={() => void refresh()}>
      <TabHeading>
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {overview.data?.planTitle || t("title")}
        </Text>
        {overview.data && (
          <Text className="text-base text-muted-foreground">
            {t(overview.data.calendar ? "workoutsSummary" : "splitSummary", {
              count: overview.data.dayCount,
            })}
          </Text>
        )}
      </TabHeading>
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
    <>
      {open && <ResumeCard workout={open} />}
      <View className="gap-4 lg:flex-row lg:items-start">
        {overview.nextUp && (
          <View className="lg:flex-1">
            <NextUpCard overview={overview} today={today} />
          </View>
        )}
        <View className="lg:flex-1">
          {overview.calendar ? (
            <WeekSchedule overview={overview} today={today} />
          ) : (
            <Week week={overview.week} />
          )}
        </View>
      </View>
      <OtherWorkouts overview={overview} />
    </>
  );
}

function Week({ week: { completed, target } }: { week: DeviceOverview["week"] }) {
  const t = useTranslations("PlanPage");
  const tDay = useTranslations("PlanDay");
  const format = useFormatter();
  const met = target !== null && completed >= target;
  return (
    <View
      accessible
      className="flex-row items-center gap-4 rounded-2xl border border-border bg-card p-5"
    >
      <Text className="flex-1 text-base font-semibold text-card-foreground">
        {target === null
          ? tDay("weekNoTarget", { completed })
          : tDay("week", { completed, target })}
      </Text>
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
      <View>
        <Text accessibilityRole="header" className="text-sm font-semibold text-muted-foreground">
          {t(overview.calendar ? "allWorkoutsHeading" : "allDaysHeading")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("anyDay")}</Text>
      </View>
      <View className="gap-3 md:flex-row md:flex-wrap md:justify-between">
        {workouts.map((workout) => (
          <WorkoutCard
            key={workout.dayId}
            workout={workout}
            when={when(workout)}
            onPreview={() => setPreviewed(workout)}
          />
        ))}
      </View>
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
    <View className="justify-between gap-4 rounded-2xl border border-border bg-card p-4 md:w-[49%]">
      <View className="gap-2">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="text-sm font-semibold text-muted-foreground">{when}</Text>
          <View className="flex-row items-center gap-1.5">
            <Clock size={14} color={colors["muted-foreground"]} />
            <Text className="text-sm text-muted-foreground">
              {tDay("minutes", { minutes: estimatedMinutes })}
            </Text>
          </View>
        </View>
        <View className="flex-row items-start gap-3">
          <View className="flex-1 gap-2">
            <Text accessibilityRole="header" className="text-lg font-semibold text-card-foreground">
              {title}
            </Text>
            <MuscleTags tags={muscleTags} />
            {description && (
              <Text numberOfLines={2} className="text-base text-muted-foreground">
                {description}
              </Text>
            )}
          </View>
          <MuscleZoom name={title} primary={muscleTags} className="h-[72px] w-24" />
        </View>
      </View>
      <View className="flex-row gap-3">
        <Button
          variant="outline"
          icon={ListChecks}
          label={t("preview")}
          accessibilityLabel={t("previewDay", { title })}
          onPress={onPreview}
        />
        <Button
          variant="secondary"
          icon={Play}
          label={t("start")}
          accessibilityLabel={t("startDay", { title })}
          onPress={() => router.navigate(workoutPath(dayId, entry?.id))}
        />
      </View>
    </View>
  );
}
