import {
  addDays,
  type DeviceOverview,
  entryStatus,
  overviewOnDevice,
  type PlanOverview,
  weekOf,
} from "@formfuel/shared";
import { useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import { AccessibilityInfo, useWindowDimensions, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { SIDEBAR_WIDTH } from "../../components/breakpoints";
import { type Move, useClientMove } from "../../components/calendar/move-days";
import { CoachReplyCard } from "../../components/coach-reply-card";
import { NamePrompt } from "../../components/display-name";
import { ResumeCard } from "../../components/resume-card";
import { type Notice, NoticeBar } from "../../components/notice-bar";
import { SyncLine } from "../../components/nutrition/sync-line";
import { PageTitle } from "../../components/page-title";
import { PlanGate } from "../../components/plan-gate";
import { Screen } from "../../components/screen";
import { SUMMARY_CARD } from "../../components/summary";
import { FuelCard, RecordCard } from "../../components/today-cards";
import { TodayHero } from "../../components/today-hero";
import { WeekCard } from "../../components/week-card";
import { type StripDay, WeekStrip } from "../../components/week-strip";
import { useAccount } from "../../lib/account";
import { calendarDate } from "../../lib/dates";
import { removeRecord, useFreshFood, useNutritionDay } from "../../lib/food";
import { useFinishedHere, useOpenWorkout } from "../../lib/live";
import { type ClientProgress, useProgress } from "../../lib/progress";
import { useUnseenReplies } from "../../lib/replies";
import { useToday } from "../../lib/use-today";

/** This week's days, the workout of the picked one, then the week, today's food and a record (PRD §8). */
export default function TodayScreen() {
  const t = useTranslations("Today");
  const tFood = useTranslations("Nutrition");
  const today = useToday();
  const { account, me, overview, inbox } = useAccount();
  const day = useNutritionDay(account.id, today);
  const food = useFreshFood(account.id, today);
  const progress = useProgress({ accountId: account.id, clientId: account.id });
  const unseen = useUnseenReplies(account.id);
  // Also on coming back from the workout, where they were read.
  const { refresh: refreshReplies } = unseen;
  useFocusEffect(
    useCallback(() => {
      void refreshReplies();
    }, [refreshReplies]),
  );
  const [notice, setNotice] = useState<Notice | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Whether today is a training day, and so its food targets, follows the calendar.
  const move = useClientMove(setNotice, day.renew);
  const firstName = me.data?.displayName.trim().split(/\s+/)[0];

  async function refresh() {
    setRefreshing(true);
    await Promise.all(
      [me, overview, inbox, day, food, progress, unseen].map((answer) => answer.refresh()),
    );
    setRefreshing(false);
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      footer={notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
    >
      <PageTitle
        main
        title={firstName ? t("greeting", { name: firstName }) : t("greetingFallback")}
      >
        <SyncLine short clientId={account.id} />
      </PageTitle>
      <NamePrompt />
      <CoachReplyCard unseen={unseen} />
      <PlanGate retry={() => void refresh()} retrying={refreshing}>
        {(plan) => (
          <Plan overview={plan} today={today} progress={progress.data ?? null} move={move}>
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

/** Which status speaks for a day with several workouts: what is still to do comes first. */
const DAY_STATUS_ORDER = ["inProgress", "today", "missed", "upcoming", "done"] as const;

/** This week's days, each with what it holds, also in words. */
function useWeekDays(
  overview: DeviceOverview,
  today: string,
  /** The dates with a finished workout, or null when that isn't known. */
  trained: readonly string[] | null,
): StripDay[] {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const { start } = weekOf(today);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const planned = (overview.calendar?.entries ?? [])
      .filter((entry) => entry.localDate === date)
      .map((entry) => ({ title: entry.title, status: entryStatus(entry, today) }));
    const status = overview.calendar
      ? (DAY_STATUS_ORDER.find((one) => planned.some((entry) => entry.status === one)) ?? null)
      : trained?.includes(date)
        ? "done"
        : null;
    const summary = overview.calendar
      ? planned.map((entry) => `${entry.title} (${t(`status_${entry.status}`)})`).join(", ") ||
        t("dayNothing")
      : status && t("status_done");
    const day = {
      date: format.dateTime(calendarDate(date), {
        weekday: "long",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      }),
      today: date === today ? "yes" : "no",
    };
    return {
      date,
      status,
      // A rotation has no dates, so only what was done is said.
      label: summary ? t("dayLabel", { ...day, summary }) : t("dayLabelPlain", day),
    };
  });
}

function Plan({
  overview,
  today,
  progress,
  move,
  children,
}: {
  overview: PlanOverview;
  today: string;
  progress: ClientProgress | null;
  move: Move;
  /** Today's food. */
  children: ReactNode;
}) {
  const t = useTranslations("Today");
  const { account } = useAccount();
  const wide = useWindowDimensions().width >= SIDEBAR_WIDTH;
  const open = useOpenWorkout(account.id);
  const resume = open?.session.planDayId ? open : null;
  const finished = useFinishedHere(account.id);
  const seen = overviewOnDevice(overview, finished, today);
  // A copy saved in an earlier week can't tell this one.
  const week = progress?.weeks.at(-1);
  const current = week?.weekStart === weekOf(today).start ? week : null;
  const days = useWeekDays(
    seen,
    today,
    current && [...current.dates, ...finished.map(({ localDate }) => localDate)],
  );

  // Kept for this visit and until the date changes: coming back always opens on today.
  const [pick, setPick] = useState<{ date: string; madeOn: string } | null>(null);
  useFocusEffect(useCallback(() => () => setPick(null), []));
  const pickable = seen.calendar !== null && !resume;
  const picked = pickable && pick?.madeOn === today ? pick.date : today;

  const strip = (
    <WeekStrip
      days={days}
      selected={picked}
      today={today}
      label={t("thisWeekHeading")}
      onSelect={pickable ? (date) => setPick({ date, madeOn: today }) : undefined}
    />
  );
  return (
    <View className="gap-3 md:gap-4">
      {!wide && strip}
      <View className="gap-3 md:gap-4 lg:flex-row">
        <View className="lg:w-[56%] lg:shrink lg:self-start xl:w-[60%] xl:self-stretch">
          {resume ? (
            <ResumeCard workout={resume} />
          ) : (
            <TodayHero overview={seen} today={today} picked={picked} move={move} />
          )}
        </View>
        <View className="gap-3 md:gap-4 lg:w-[44%] lg:shrink xl:w-[40%]">
          {wide && <View className={SUMMARY_CARD}>{strip}</View>}
          <View className="gap-3 md:flex-row md:gap-4 lg:flex-col">
            <View className="md:flex-share lg:shrink-0">
              <WeekCard overview={seen} today={today} progress={current && progress} />
            </View>
            <View className="md:flex-share lg:shrink-0">{children}</View>
          </View>
          <RecordCard progress={progress} today={today} />
        </View>
      </View>
    </View>
  );
}
