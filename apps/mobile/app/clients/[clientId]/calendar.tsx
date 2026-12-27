import { monthOf, type ScheduledEntry } from "@formfuel/shared";
import { router, useLocalSearchParams } from "expo-router";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Plus from "lucide-react-native/icons/plus";
import Repeat from "lucide-react-native/icons/repeat";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Text } from "../../../components/text";
import { useTranslations } from "use-intl";
import { Button } from "../../../components/button";
import { AddPlanSheet } from "../../../components/calendar/add-plan-sheet";
import { AddSessionSheet } from "../../../components/calendar/add-session-sheet";
import { DayPanel } from "../../../components/calendar/day-panel";
import { EntrySheet } from "../../../components/calendar/entry-sheet";
import { LoadState } from "../../../components/calendar/load-state";
import { MonthGrid } from "../../../components/calendar/month-grid";
import { type CalendarView, ViewChoice, WeekList } from "../../../components/calendar/week-list";
import { RepeatWeeksSheet } from "../../../components/calendar/repeat-weeks-sheet";
import { useShortDate } from "../../../components/calendar/words";
import { type Notice, NoticeBar } from "../../../components/notice-bar";
import { ClientTitle } from "../../../components/clients/client-title";
import { useColors } from "../../../components/colors";
import { Screen } from "../../../components/screen";
import { useAccount } from "../../../lib/account";
import { useCalendar } from "../../../lib/calendar";
import { savedClient } from "../../../lib/clients";
import { useToday } from "../../../lib/use-today";

/** A client's training calendar for the coach who plans it, or their own in solo mode (PRD §8.3). */
export default function CalendarScreen() {
  const { clientId, planId, repeat } = useLocalSearchParams<{
    clientId: string;
    planId?: string;
    repeat?: string;
  }>();
  return (
    <ClientCalendar
      key={clientId}
      clientId={clientId}
      planId={planId ?? null}
      repeat={repeat === "1"}
    />
  );
}

type Open =
  | { sheet: "entry"; entry: ScheduledEntry }
  | { sheet: "session" }
  | { sheet: "plan"; planId: string | null }
  | { sheet: "repeat" };

function ClientCalendar({
  clientId,
  planId,
  repeat,
}: {
  clientId: string;
  /** A plan to add, picked on its own page. */
  planId: string | null;
  /** Opened from a client whose plan runs out: straight to repeating their last weeks. */
  repeat: boolean;
}) {
  const t = useTranslations("Calendar");
  const tClients = useTranslations("Clients");
  const tStates = useTranslations("States");
  const colors = useColors();
  const shortDate = useShortDate();
  const today = useToday();
  const { account } = useAccount();
  const self = clientId === account.id;
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(monthOf(today).first);
  const [view, setView] = useState<CalendarView>("month");
  const calendar = useCalendar(clientId, month);
  const { data, failed } = calendar;
  const [open, setOpen] = useState<Open | null>(
    planId !== null ? { sheet: "plan", planId } : repeat ? { sheet: "repeat" } : null,
  );
  const [notice, setNotice] = useState<Notice | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const name =
    calendar.name || savedClient(account.id, clientId)?.name || (self ? "" : tClients("unnamed"));
  const entries = data?.entries ?? [];
  // As the calendar has it now: the client may have started it, or it moved.
  const opened =
    open?.sheet === "entry"
      ? (entries.find((entry) => entry.id === open.entry.id) ?? open.entry)
      : null;
  const onDay = entries.filter((entry) => entry.localDate === selected);
  const calendarTitle = self ? t("calendarTitleSelf") : t("calendarTitle", { name });

  function show(date: string) {
    setSelected(date);
    setMonth(monthOf(date).first);
  }

  function openSheet(next: Open) {
    setNotice(null);
    setOpen(next);
  }

  function say(next: Notice) {
    setNotice(next);
    AccessibilityInfo.announceForAccessibility(next.text);
  }

  /** Closes the sheet and says what changed. */
  function done(next: Notice) {
    setOpen(null);
    say(next);
  }

  function edit(scheduledId: string) {
    setOpen(null);
    router.push({
      pathname: "/clients/[clientId]/session/[scheduledId]",
      params: { clientId, scheduledId },
    });
  }

  /** Puts a removed workout back. A sheet opened meanwhile stays, and a failed try can be repeated. */
  async function putBack(entry: ScheduledEntry, dayId: string) {
    setNotice(null);
    const outcome = await calendar.putBack(entry, dayId);
    say(
      outcome === "ok"
        ? { text: t("putBack", { title: entry.title }) }
        : outcome === "refused"
          ? { text: t("refused") }
          : { text: t("undoFailed"), undo: () => void putBack(entry, dayId) },
    );
  }

  async function remove(entry: ScheduledEntry) {
    const { dayId, title, localDate } = entry;
    const outcome = await calendar.remove(entry);
    if (outcome === "ok") {
      done({
        text: t("removed", { title, date: shortDate(localDate) }),
        ...(dayId && { undo: () => void putBack(entry, dayId) }),
      });
    }
    return outcome;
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
        <ClientTitle
          clientId={clientId}
          name={self ? tClients("you") : name}
          title={t("pageTitle")}
        />
        {data === null ? (
          <Text className="text-base text-muted-foreground">{tClients("notFound")}</Text>
        ) : (
          <>
            <View className="flex-row flex-wrap items-start justify-between gap-3">
              <View className="min-w-48 flex-1 gap-1">
                <View className="flex-row items-center gap-2">
                  <CalendarDays size={20} color={colors.primary} style={{ flexShrink: 0 }} />
                  <Text
                    accessibilityRole="header"
                    className="shrink text-xl font-bold text-foreground"
                  >
                    {t("title")}
                  </Text>
                </View>
                <Text className="text-base text-muted-foreground md:text-sm">
                  {t(self ? "introSelf" : "intro")}
                </Text>
              </View>
              <View className="flex-row flex-wrap gap-2">
                {data && !data.rotation && (
                  <Button
                    fit
                    small
                    variant="secondary"
                    icon={Repeat}
                    label={t("repeatWeeks")}
                    onPress={() => openSheet({ sheet: "repeat" })}
                  />
                )}
                <Button
                  fit
                  small
                  icon={Plus}
                  label={t("addPlan")}
                  disabled={!data}
                  onPress={() => openSheet({ sheet: "plan", planId: null })}
                />
              </View>
            </View>
            {data && failed && (
              <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
                {tStates("earlierCopy")}
              </Text>
            )}
            {data?.rotation && (
              <Text className="rounded-2xl bg-secondary p-4 text-base text-secondary-foreground">
                {t(self ? "rotationSelf" : "rotation")}
              </Text>
            )}
            <ViewChoice
              value={view}
              onChange={setView}
              onToday={selected === today ? undefined : () => show(today)}
            />
            {view === "week" ? (
              !data ? (
                <LoadState answer={calendar} error={t("loadFailed")} />
              ) : (
                <WeekList
                  selected={selected}
                  onSelect={(date) => {
                    setNotice(null);
                    show(date);
                  }}
                  today={today}
                  entries={entries}
                  onOpen={(entry) => openSheet({ sheet: "entry", entry })}
                  onAdd={(date) => {
                    show(date);
                    openSheet({ sheet: "session" });
                  }}
                />
              )
            ) : (
              <View className="gap-4 xl:flex-row xl:items-start">
                <View className="rounded-4xl bg-card p-2 md:p-3 xl:flex-share">
                  <MonthGrid
                    roomy
                    month={month}
                    // The chosen day follows the month, so the list never shows a day out of view.
                    onMonth={(next) => {
                      setNotice(null);
                      show(monthOf(today).first === next ? today : next);
                    }}
                    selected={selected}
                    onSelect={show}
                    today={today}
                    entries={data?.entries}
                  />
                </View>
                <DayPanel
                  date={selected}
                  today={today}
                  entries={data && onDay}
                  answer={calendar}
                  empty={t(selected < today ? "nothingPast" : "nothing")}
                  onOpen={(entry) => openSheet({ sheet: "entry", entry })}
                  onAdd={() => openSheet({ sheet: "session" })}
                />
              </View>
            )}
          </>
        )}
      </Screen>
      {data && opened && (
        <EntrySheet
          key={opened.id}
          entry={opened}
          today={today}
          onEdit={() => edit(opened.id)}
          onMove={async (date) => {
            const outcome = await calendar.move(opened, date);
            if (outcome === "ok") {
              show(date);
              done({ text: t("moved", { title: opened.title, date: shortDate(date) }) });
            }
            return outcome;
          }}
          onRemove={() => remove(opened)}
          onClose={() => setOpen(null)}
        />
      )}
      {data && open?.sheet === "session" && selected >= today && (
        <AddSessionSheet
          clientId={clientId}
          date={selected}
          onAdd={async (entry) => {
            const outcome = await calendar.add({ entries: [entry], calendarTitle });
            if (outcome === "ok") {
              done({ text: t("added", { date: shortDate(entry.localDate) }) });
              // A new one is empty: its exercises come next.
              if (entry.title) edit(entry.id);
            }
            return outcome;
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {data && open?.sheet === "repeat" && (
        <RepeatWeeksSheet
          clientId={clientId}
          today={today}
          onAdd={async (repeated) => {
            const outcome = await calendar.add({ entries: repeated, calendarTitle });
            if (outcome === "ok") {
              show(repeated[0]!.localDate);
              done({ text: t("filled", { count: repeated.length }) });
            }
            return outcome;
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {data && open?.sheet === "plan" && (
        <AddPlanSheet
          clientId={clientId}
          start={selected > today ? selected : today}
          today={today}
          initialPlanId={open.planId}
          onAdd={async (spread) => {
            const outcome = await calendar.add({ ...spread, calendarTitle });
            if (outcome === "ok") {
              show(spread.entries[0]!.localDate);
              done({ text: t("filled", { count: spread.entries.length }) });
            }
            return outcome;
          }}
          onRetry={() => void calendar.refresh()}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
