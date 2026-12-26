import { entryStatus, monthOf, type ScheduledEntry } from "@formfuel/shared";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../components/text";
import { useTranslations } from "use-intl";
import { DayPanel } from "../components/calendar/day-panel";
import { LoadState } from "../components/calendar/load-state";
import { MonthGrid } from "../components/calendar/month-grid";
import { type CalendarView, ViewChoice, WeekList } from "../components/calendar/week-list";
import { useShortDate } from "../components/calendar/words";
import { BackLink, PageTitle } from "../components/page-title";
import { Screen } from "../components/screen";
import { WorkoutPreview } from "../components/workout-preview";
import { useAccount } from "../lib/account";
import { useCalendar } from "../lib/calendar";
import { useToday } from "../lib/use-today";

/** The client's own training calendar, to look at and start from (PRD §8.3). */
export default function MyCalendarScreen() {
  const t = useTranslations("Schedule");
  const tCalendar = useTranslations("Calendar");
  const tStates = useTranslations("States");
  const today = useToday();
  const { account } = useAccount();
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(monthOf(today).first);
  const [view, setView] = useState<CalendarView>("month");
  const calendar = useCalendar(account.id, month);
  const { data, failed } = calendar;
  const [opened, setOpened] = useState<ScheduledEntry | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const onDay = data?.entries.filter((entry) => entry.localDate === selected) ?? [];

  function show(date: string) {
    setSelected(date);
    setMonth(monthOf(date).first);
  }

  async function pull() {
    setRefreshing(true);
    await calendar.refresh();
    setRefreshing(false);
  }

  return (
    <>
      <Screen refreshing={refreshing} onRefresh={() => void pull()}>
        <BackLink look="button" label={t("backToPlan")} to="/plan" />
        <PageTitle
          icon={CalendarDays}
          title={t("clientTitle")}
          description={data?.rotation ? undefined : t("clientIntro")}
        />
        {data && failed && (
          <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
            {tStates("earlierCopy")}
          </Text>
        )}
        {data?.rotation ? (
          // It has no dates: every day would read as rest.
          <Text className="rounded-2xl bg-secondary p-4 text-base text-secondary-foreground">
            {t("clientRotation")}
          </Text>
        ) : (
          <>
            <ViewChoice
              value={view}
              onChange={setView}
              onToday={selected === today ? undefined : () => show(today)}
            />
            {view === "week" ? (
              !data ? (
                <LoadState answer={calendar} error={tCalendar("loadFailed")} />
              ) : (
                <WeekList
                  selected={selected}
                  onSelect={show}
                  today={today}
                  entries={data.entries}
                  onOpen={setOpened}
                />
              )
            ) : (
              <View className="gap-4 xl:flex-row xl:items-start">
                <View className="rounded-2xl border border-border bg-card p-2 md:p-3 xl:flex-share">
                  <MonthGrid
                    roomy
                    month={month}
                    // The chosen day follows the month, so the list never shows a day out of view.
                    onMonth={(next) => show(monthOf(today).first === next ? today : next)}
                    selected={selected}
                    onSelect={show}
                    today={today}
                    entries={data?.entries}
                  />
                </View>
                <DayPanel
                  date={selected}
                  today={today}
                  entries={data ? onDay : undefined}
                  answer={calendar}
                  empty={t("clientDayRest")}
                  onOpen={setOpened}
                />
              </View>
            )}
          </>
        )}
      </Screen>
      {opened && <EntryPreview entry={opened} today={today} onClose={() => setOpened(null)} />}
    </>
  );
}

function EntryPreview({
  entry,
  today,
  onClose,
}: {
  entry: ScheduledEntry;
  today: string;
  onClose: () => void;
}) {
  const t = useTranslations("Schedule");
  const tPlan = useTranslations("PlanPage");
  const shortDate = useShortDate();
  const { dayId, title, localDate, doneDate } = entry;
  const status = entryStatus(entry, today);
  const start = {
    done: null,
    inProgress: { label: t("resume"), accessibilityLabel: t("resumeLabelFor", { title }) },
    today: { label: tPlan("startWorkout") },
    upcoming: { label: tPlan("startWorkout") },
    missed: { label: t("doLate"), accessibilityLabel: t("doLateLabel", { title }) },
  }[status];
  return (
    <WorkoutPreview
      workout={{
        dayId,
        title,
        meta: `${shortDate(localDate)} · ${t(`status_${status}`)}`,
        scheduledId: entry.id,
      }}
      start={start}
      // A finished workout's day is gone once all its dates are done: it isn't "removed".
      gone={doneDate ? t("doneHistory", { date: shortDate(doneDate) }) : undefined}
      onClose={onClose}
    />
  );
}
