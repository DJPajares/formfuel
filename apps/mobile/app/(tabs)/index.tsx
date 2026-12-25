import { overviewOnDevice, type PlanOverview } from "@formfuel/shared";
import { useState } from "react";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { NextUpCard, ResumeCard } from "../../components/next-up-card";
import { PlanGate } from "../../components/plan-gate";
import { TabHeading } from "../../components/tab-heading";
import { Screen } from "../../components/screen";
import { WeekCard } from "../../components/week-card";
import { WeekSchedule } from "../../components/week-schedule";
import { useAccount } from "../../lib/account";
import { calendarDate } from "../../lib/dates";
import { useFinishedHere, useOpenWorkout } from "../../lib/live";
import { useToday } from "../../lib/use-today";

/** The client's next workout and this week's progress (PRD §8). */
export default function TodayScreen() {
  const t = useTranslations("Today");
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
      <PlanGate retry={() => void refresh()} retrying={refreshing}>
        {(plan) => <Plan overview={plan} today={today} />}
      </PlanGate>
    </Screen>
  );
}

function Plan({ overview, today }: { overview: PlanOverview; today: string }) {
  const { account } = useAccount();
  const open = useOpenWorkout(account.id);
  const finished = useFinishedHere(account.id);
  const seen = overviewOnDevice(overview, finished, today);
  return (
    <View className="gap-4 lg:flex-row lg:items-start">
      <View className="gap-4 lg:flex-1">
        {open && <ResumeCard workout={open} />}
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
