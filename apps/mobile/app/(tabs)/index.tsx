import { overviewOnDevice, type PlanOverview } from "@formfuel/shared";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { Button } from "../../components/button";
import { useColors } from "../../components/colors";
import { NextUpCard, ResumeCard } from "../../components/next-up-card";
import { TabHeading } from "../../components/tab-heading";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { WebButton } from "../../components/web-button";
import { WeekCard } from "../../components/week-card";
import { WeekSchedule } from "../../components/week-schedule";
import { isSolo, useAccount, useOpenView } from "../../lib/account";
import { calendarDate } from "../../lib/dates";
import { useFinishedHere, useOpenWorkout } from "../../lib/live";
import { useToday } from "../../lib/use-today";

/** The client's next workout and this week's progress (PRD §8). */
export default function TodayScreen() {
  const t = useTranslations("Today");
  const tStates = useTranslations("States");
  const format = useFormatter();
  const today = useToday();
  const { me, overview, inbox } = useAccount();
  const [refreshing, setRefreshing] = useState(false);
  const firstName = me.data?.displayName.trim().split(/\s+/)[0];

  async function refresh() {
    setRefreshing(true);
    await Promise.all([me.refresh(), overview.refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  return (
    <Screen inTabs refreshing={refreshing} onRefresh={() => void refresh()}>
      <TabHeading>
        <Text className="text-sm font-medium text-muted-foreground">
          {format.dateTime(calendarDate(today), {
            weekday: "long",
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          })}
        </Text>
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {firstName ? t("greeting", { name: firstName }) : t("greetingFallback")}
        </Text>
      </TabHeading>
      {overview.failed && overview.data !== undefined && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
          {tStates("savedCopy")}
        </Text>
      )}
      <Plan
        overview={overview.data}
        failed={overview.failed}
        solo={me.data !== undefined && isSolo(me.data)}
        today={today}
        retry={() => void refresh()}
        retrying={refreshing}
      />
    </Screen>
  );
}

function Plan({
  overview,
  failed,
  solo,
  today,
  retry,
  retrying,
}: {
  overview: PlanOverview | null | undefined;
  failed: boolean;
  solo: boolean;
  today: string;
  retry: () => void;
  retrying: boolean;
}) {
  const t = useTranslations("Today");
  const tSolo = useTranslations("Solo");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { account } = useAccount();
  const openView = useOpenView();
  const open = useOpenWorkout(account.id);
  const finished = useFinishedHere(account.id);
  // Also without a plan: the coach may end it in the middle of a workout.
  const resume = open && <ResumeCard workout={open} />;

  if (overview === undefined) {
    if (!failed) {
      return (
        <ActivityIndicator
          accessibilityLabel={tStates("loading")}
          className="py-16"
          size="large"
          color={colors.primary}
        />
      );
    }
    return (
      <>
        {resume}
        <Section title={t("loadFailedTitle")} body={t("loadFailedBody")}>
          <View className="flex-row">
            <Button label={tStates("retry")} disabled={retrying} onPress={retry} />
          </View>
        </Section>
      </>
    );
  }
  if (overview === null) {
    return (
      <>
        {resume}
        <Section title={t("emptyTitle")} body={t(solo ? "emptyBodySolo" : "emptyBody")}>
          {solo && <WebButton path="/coach/clients" label={tSolo("setUp")} />}
        </Section>
      </>
    );
  }
  // An empty calendar is a rest day, not an unfinished plan (PRD §8.3).
  if (!overview.calendar && overview.days.length === 0) {
    return (
      <>
        {resume}
        <Section title={t("noDaysTitle")} body={t(solo ? "noDaysBodySolo" : "noDaysBody")}>
          {solo && (
            <View className="flex-row">
              <Button label={tSolo("openPlans")} onPress={() => openView("coach", "/plans")} />
            </View>
          )}
        </Section>
      </>
    );
  }

  const seen = overviewOnDevice(overview, finished, today);
  return (
    <View className="gap-4 lg:flex-row lg:items-start">
      <View className="gap-4 lg:flex-1">
        {resume}
        {(!open || open.session.planDayId !== seen.nextUp?.dayId) && (
          <NextUpCard overview={seen} today={today} />
        )}
        <WeekCard overview={seen} today={today} />
      </View>
      {seen.calendar && (
        <View className="lg:flex-1">
          <WeekSchedule overview={seen} today={today} />
        </View>
      )}
    </View>
  );
}
