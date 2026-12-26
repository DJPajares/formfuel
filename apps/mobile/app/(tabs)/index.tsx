import { overviewOnDevice, type PlanOverview, weekOf } from "@formfuel/shared";
import { type ReactNode, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Text } from "../../components/text";
import { useFormatter, useTranslations } from "use-intl";
import { NamePrompt } from "../../components/display-name";
import { Grid } from "../../components/grid";
import { NextUpCard, ResumeCard } from "../../components/next-up-card";
import { type Notice, NoticeBar } from "../../components/notice-bar";
import { PlanGate } from "../../components/plan-gate";
import { SyncLine } from "../../components/nutrition/sync-line";
import { Screen } from "../../components/screen";
import { FuelCard, RecordCard } from "../../components/today-cards";
import { WeekCard } from "../../components/week-card";
import { WeekSchedule } from "../../components/week-schedule";
import { useAccount } from "../../lib/account";
import { calendarDate } from "../../lib/dates";
import { removeRecord, useFreshFood, useNutritionDay } from "../../lib/food";
import { useFinishedHere, useOpenWorkout } from "../../lib/live";
import { type ClientProgress, useProgress } from "../../lib/progress";
import { useToday } from "../../lib/use-today";

/** The client's next workout, this week, today's food and the latest record (PRD §8). */
export default function TodayScreen() {
  const t = useTranslations("Today");
  const tFood = useTranslations("Nutrition");
  const format = useFormatter();
  const today = useToday();
  const { account, me, overview, inbox } = useAccount();
  const day = useNutritionDay(account.id, today);
  const food = useFreshFood(account.id, today);
  const progress = useProgress({ accountId: account.id, clientId: account.id });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const firstName = me.data?.displayName.trim().split(/\s+/)[0];

  async function refresh() {
    setRefreshing(true);
    await Promise.all([me, overview, inbox, day, food, progress].map((answer) => answer.refresh()));
    setRefreshing(false);
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      footer={notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
    >
      <View className="flex-row flex-wrap items-center justify-between gap-3">
        <View className="shrink">
          <Text className="text-sm font-medium text-muted-foreground">
            {format.dateTime(calendarDate(today), {
              weekday: "long",
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            })}
          </Text>
          <Text
            accessibilityRole="header"
            className="text-2xl font-bold tracking-tight text-foreground"
          >
            {firstName ? t("greeting", { name: firstName }) : t("greetingFallback")}
          </Text>
        </View>
        <View className="h-10 justify-center rounded-full border border-border bg-card px-3">
          <SyncLine clientId={account.id} />
        </View>
      </View>
      <NamePrompt />
      <PlanGate retry={() => void refresh()} retrying={refreshing}>
        {(plan) => (
          <Plan overview={plan} today={today} progress={progress.data ?? null}>
            <FuelCard
              day={day}
              today={today}
              onLogged={(entry) => {
                const text = tFood("announceAdded", { name: entry.name ?? tFood("unnamedEntry") });
                AccessibilityInfo.announceForAccessibility(text);
                setNotice({
                  text,
                  undo: () => {
                    removeRecord(account.id, "foodEntry", entry);
                    setNotice(null);
                  },
                });
              }}
            />
          </Plan>
        )}
      </PlanGate>
    </Screen>
  );
}

function Plan({
  overview,
  today,
  progress,
  children,
}: {
  overview: PlanOverview;
  today: string;
  progress: ClientProgress | null;
  /** Today's food. */
  children: ReactNode;
}) {
  const { account } = useAccount();
  const open = useOpenWorkout(account.id);
  const finished = useFinishedHere(account.id);
  const seen = overviewOnDevice(overview, finished, today);
  // A copy saved in an earlier week can't tell this one.
  const week = progress?.weeks.at(-1);
  const current = progress && week?.weekStart === weekOf(today).start ? { progress, week } : null;
  return (
    <View className="gap-4">
      {open ? <ResumeCard workout={open} /> : <NextUpCard overview={seen} today={today} />}
      {seen.calendar && <WeekSchedule overview={seen} today={today} />}
      <Grid>
        <WeekCard
          overview={seen}
          today={today}
          streak={current?.progress.streak.current ?? 0}
          trained={
            current && [...current.week.dates, ...finished.map(({ localDate }) => localDate)]
          }
        />
        {children}
      </Grid>
      <RecordCard record={progress?.recentPr ?? null} today={today} />
    </View>
  );
}
