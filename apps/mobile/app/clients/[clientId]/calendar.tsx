import { monthOf, type ScheduledEntry } from "@formfuel/shared";
import { router, useLocalSearchParams } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useState } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "../../../components/button";
import { AddPlanSheet } from "../../../components/calendar/add-plan-sheet";
import { AddSessionSheet } from "../../../components/calendar/add-session-sheet";
import { EntryRow } from "../../../components/calendar/entry-row";
import { EntrySheet } from "../../../components/calendar/entry-sheet";
import { LoadState } from "../../../components/calendar/load-state";
import { MonthGrid } from "../../../components/calendar/month-grid";
import { type CalendarView, ViewChoice, WeekList } from "../../../components/calendar/week-list";
import { useShortDate } from "../../../components/calendar/words";
import { type Notice, NoticeBar } from "../../../components/notice-bar";
import { Screen } from "../../../components/screen";
import { useAccount } from "../../../lib/account";
import { useCalendar } from "../../../lib/calendar";
import { savedClient } from "../../../lib/clients";
import { useToday } from "../../../lib/use-today";
import { SpokenText } from "../../../components/spoken-text";

/** A client's training calendar for the coach who plans it, or their own in solo mode (PRD §8.3). */
export default function CalendarScreen() {
  const { clientId, planId } = useLocalSearchParams<{ clientId: string; planId?: string }>();
  return <ClientCalendar key={clientId} clientId={clientId} planId={planId ?? null} />;
}

type Open =
  | { sheet: "entry"; entry: ScheduledEntry }
  | { sheet: "session" }
  | { sheet: "plan"; planId: string | null };

function ClientCalendar({
  clientId,
  planId,
}: {
  clientId: string;
  /** A plan to add, picked on its own page. */
  planId: string | null;
}) {
  const t = useTranslations("Calendar");
  const tClients = useTranslations("Clients");
  const tStates = useTranslations("States");
  const shortDate = useShortDate();
  const today = useToday();
  const { account } = useAccount();
  const self = clientId === account.id;
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(monthOf(today).first);
  const [view, setView] = useState<CalendarView>("month");
  const calendar = useCalendar(clientId, month);
  const { data, failed } = calendar;
  const [open, setOpen] = useState<Open | null>(planId === null ? null : { sheet: "plan", planId });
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
        <View className="flex-row items-center gap-2">
          <IconButton
            icon={ChevronLeft}
            label={self || !name ? tClients("back") : tClients("backTo", { name })}
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace({ pathname: "/clients/[clientId]", params: { clientId } })
            }
          />
          <View className="flex-1">
            <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
              {t("title")}
            </Text>
            {data !== null && (
              <Text numberOfLines={1} className="text-sm text-muted-foreground">
                {self ? tClients("youDetail") : name}
              </Text>
            )}
          </View>
          {data !== null && selected !== today && (
            <Button fit variant="ghost" label={t("today")} onPress={() => show(today)} />
          )}
        </View>
        {data === null ? (
          <Text className="text-base text-muted-foreground">{tClients("notFound")}</Text>
        ) : (
          <>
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
            <ViewChoice value={view} onChange={setView} />
            {view === "week" ? (
              !data ? (
                <LoadState answer={calendar} error={t("loadFailed")} />
              ) : (
                <>
                  <WeekList
                    selected={selected}
                    onSelect={(date) => {
                      setNotice(null);
                      show(date);
                    }}
                    today={today}
                    entries={entries}
                    empty={(date) => t(date < today ? "nothingPast" : "nothing")}
                    onOpen={(entry) => openSheet({ sheet: "entry", entry })}
                    onAdd={(date) => {
                      show(date);
                      openSheet({ sheet: "session" });
                    }}
                  />
                  <View className="flex-row">
                    <Button
                      variant="secondary"
                      label={t("addPlan")}
                      onPress={() => openSheet({ sheet: "plan", planId: null })}
                    />
                  </View>
                </>
              )
            ) : (
              <View className="gap-4 md:flex-row md:items-start">
                <View className="rounded-2xl border border-border bg-card p-2 md:flex-1">
                  <MonthGrid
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
                <View className="gap-3 rounded-2xl border border-border bg-card p-4 md:flex-1">
                  <SpokenText
                    accessibilityRole="header"
                    className="text-lg font-semibold text-card-foreground"
                  >
                    {selected === today
                      ? t("todayHeading", { date: shortDate(selected) })
                      : shortDate(selected)}
                  </SpokenText>
                  {!data ? (
                    <LoadState answer={calendar} error={t("loadFailed")} />
                  ) : (
                    <>
                      {onDay.length === 0 && (
                        <Text className="text-base text-muted-foreground">
                          {t(selected < today ? "nothingPast" : "nothing")}
                        </Text>
                      )}
                      {onDay.map((entry) => (
                        <EntryRow
                          key={entry.id}
                          entry={entry}
                          today={today}
                          onPress={() => openSheet({ sheet: "entry", entry })}
                        />
                      ))}
                      <View className="flex-row gap-3">
                        {/* Past days are history: sessions go on today or later. */}
                        {selected >= today && (
                          <Button
                            label={t("addSession")}
                            onPress={() => openSheet({ sheet: "session" })}
                          />
                        )}
                        <Button
                          variant="secondary"
                          label={t("addPlan")}
                          onPress={() => openSheet({ sheet: "plan", planId: null })}
                        />
                      </View>
                    </>
                  )}
                </View>
              </View>
            )}
            {!self && <Text className="text-sm text-muted-foreground">{t("intro")}</Text>}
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
