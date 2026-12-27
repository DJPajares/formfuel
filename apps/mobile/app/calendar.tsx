import { monthOf } from "@formfuel/shared";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../components/text";
import { useTranslations } from "use-intl";
import { DayPanel } from "../components/calendar/day-panel";
import { EntryPreview } from "../components/calendar/entry-preview";
import { LoadState } from "../components/calendar/load-state";
import { MonthGrid } from "../components/calendar/month-grid";
import { type CalendarView, ViewChoice, WeekList } from "../components/calendar/week-list";
import { useClientMove } from "../components/calendar/move-days";
import { type Notice, NoticeBar } from "../components/notice-bar";
import { SubPageTitle } from "../components/page-title";
import { Screen } from "../components/screen";
import { useAccount } from "../lib/account";
import { useCalendar } from "../lib/calendar";
import { useToday } from "../lib/use-today";

/** The client's own training calendar, to look at, start from and move a near workout on (PRD §8.3). */
export default function MyCalendarScreen() {
  const t = useTranslations("Schedule");
  const tCalendar = useTranslations("Calendar");
  const tStates = useTranslations("States");
  const today = useToday();
  const { account, overview } = useAccount();
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(monthOf(today).first);
  const [view, setView] = useState<CalendarView>("month");
  const calendar = useCalendar(account.id, month);
  const { data, failed } = calendar;
  const [openedId, setOpenedId] = useState<string | null>(null);
  const opened = data?.entries.find((entry) => entry.id === openedId);
  const [notice, setNotice] = useState<Notice | null>(null);
  const move = useClientMove(setNotice, calendar.renew);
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
      <Screen
        refreshing={refreshing}
        onRefresh={() => void pull()}
        footer={notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
      >
        <SubPageTitle title={t("clientTitle")} backLabel={t("backToPlan")} to="/plan" />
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
                  onOpen={(entry) => setOpenedId(entry.id)}
                />
              )
            ) : (
              <View className="gap-4 xl:flex-row xl:items-start">
                <View className="rounded-4xl bg-card p-2 md:p-3 xl:flex-share">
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
                  onOpen={(entry) => setOpenedId(entry.id)}
                />
              </View>
            )}
          </>
        )}
      </Screen>
      {opened && (
        <EntryPreview
          entry={opened}
          today={today}
          entries={overview.data?.calendar?.entries ?? []}
          move={move}
          onClose={() => setOpenedId(null)}
        />
      )}
    </>
  );
}
