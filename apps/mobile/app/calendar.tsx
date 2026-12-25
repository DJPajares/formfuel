import { entryStatus, monthOf, type ScheduledEntry } from "@formfuel/shared";
import { router } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "../components/button";
import { EntryRow } from "../components/calendar/entry-row";
import { LoadState } from "../components/calendar/load-state";
import { MonthGrid } from "../components/calendar/month-grid";
import { type CalendarView, ViewChoice, WeekList } from "../components/calendar/week-list";
import { useShortDate } from "../components/calendar/words";
import { Screen } from "../components/screen";
import { SpokenText } from "../components/spoken-text";
import { WorkoutPreview } from "../components/workout-preview";
import { useAccount } from "../lib/account";
import { useCalendar } from "../lib/calendar";
import { useToday } from "../lib/use-today";

/** The client's own training calendar, to look at and start from (PRD §8.3). */
export default function MyCalendarScreen() {
  const t = useTranslations("Schedule");
  const tCalendar = useTranslations("Calendar");
  const tStates = useTranslations("States");
  const shortDate = useShortDate();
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
        <View className="flex-row items-center gap-2">
          <IconButton
            icon={ChevronLeft}
            label={t("backToPlan")}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/plan"))}
          />
          <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
            {t("clientTitle")}
          </Text>
          {selected !== today && (
            <Button fit variant="ghost" label={tCalendar("today")} onPress={() => show(today)} />
          )}
        </View>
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
            <ViewChoice value={view} onChange={setView} />
            {view === "week" ? (
              !data ? (
                <LoadState answer={calendar} error={tCalendar("loadFailed")} />
              ) : (
                <WeekList
                  selected={selected}
                  onSelect={show}
                  today={today}
                  entries={data.entries}
                  empty={() => t("clientDayRest")}
                  onOpen={setOpened}
                />
              )
            ) : (
              <View className="gap-4 md:flex-row md:items-start">
                <View className="rounded-2xl border border-border bg-card p-2 md:flex-1">
                  <MonthGrid
                    month={month}
                    // The chosen day follows the month, so the list never shows a day out of view.
                    onMonth={(next) => show(monthOf(today).first === next ? today : next)}
                    selected={selected}
                    onSelect={show}
                    today={today}
                    entries={data?.entries}
                  />
                </View>
                <View className="gap-3 rounded-2xl border border-border bg-card p-4 md:flex-1">
                  <SpokenText
                    accessibilityRole="header"
                    className="text-lg font-semibold text-card-foreground"
                  >
                    {selected === today
                      ? tCalendar("todayHeading", { date: shortDate(selected) })
                      : shortDate(selected)}
                  </SpokenText>
                  {!data ? (
                    <LoadState answer={calendar} error={tCalendar("loadFailed")} />
                  ) : (
                    <>
                      {onDay.length === 0 && (
                        <Text className="text-base text-muted-foreground">
                          {t("clientDayRest")}
                        </Text>
                      )}
                      {onDay.map((entry) => (
                        <EntryRow
                          key={entry.id}
                          entry={entry}
                          today={today}
                          onPress={() => setOpened(entry)}
                        />
                      ))}
                    </>
                  )}
                </View>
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
