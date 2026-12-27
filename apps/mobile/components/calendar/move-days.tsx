import { clientMoveWeeks, type ScheduledEntry } from "@formfuel/shared";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { type Outcome, sendMove } from "../../lib/calendar";
import { calendarDate } from "../../lib/dates";
import { FieldError } from "../field";
import type { Notice } from "../notice-bar";
import { Press } from "../press";
import { Sheet, SheetBody } from "../sheet";
import { Text } from "../text";
import { useShortDate } from "./words";

export type Move = (entry: ScheduledEntry, to: string) => Promise<Outcome>;

/**
 * The client moving one of their own workouts (PRD §8.3), and the notice that can undo it, for the
 * screen's footer.
 */
export function useClientMove(
  setNotice: (notice: Notice | null) => void,
  /** Reads again what the screen shows of the calendar, next to the person's own overview. */
  onMoved: () => Promise<unknown>,
): Move {
  const t = useTranslations("Calendar");
  const tSchedule = useTranslations("Schedule");
  const { account, overview } = useAccount();
  const shortDate = useShortDate();

  async function send(entry: ScheduledEntry, from: string, to: string) {
    const outcome = await sendMove(account.id, account.id, entry.id, to, from);
    // Also when it was refused: the calendar changed since it was shown.
    await Promise.all([overview.renew(), onMoved()]);
    return outcome;
  }

  return async (entry, to) => {
    setNotice(null);
    const outcome = await send(entry, entry.localDate, to);
    if (outcome === "refused") setNotice({ text: tSchedule("moveChanged") });
    if (outcome !== "ok") return outcome;
    const text = t("moved", { title: entry.title, date: shortDate(to) });
    AccessibilityInfo.announceForAccessibility(text);
    setNotice({
      text,
      undo: () => {
        setNotice(null);
        void send(entry, to, entry.localDate).then((back) => {
          if (back === "ok") return;
          setNotice({
            text:
              back === "refused"
                ? tSchedule("moveChanged")
                : back === "locked"
                  ? t("locked")
                  : t("undoFailed"),
          });
        });
      },
    });
    return outcome;
  };
}

/** This week and next week, a button for each day the workout can go to. */
export function MoveDays({
  entry,
  today,
  entries,
  move,
  onDone,
}: {
  entry: ScheduledEntry;
  today: string;
  /** What else is on the calendar, to mark the days that have a workout. */
  entries: readonly ScheduledEntry[];
  move: Move;
  onDone: () => void;
}) {
  const t = useTranslations("Schedule");
  const tCalendar = useTranslations("Calendar");
  const format = useFormatter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(to: string) {
    if (busy) return;
    setBusy(to);
    setError(null);
    const outcome = await move(entry, to);
    setBusy(null);
    // After `refused` the days on show are out of date: the notice says so.
    if (outcome === "ok" || outcome === "refused") onDone();
    else if (outcome === "locked") setError(t("moveStarted"));
    else setError(tCalendar("moveFailed"));
  }

  return (
    <SheetBody>
      {clientMoveWeeks(today).map((days, week) => (
        <View key={days[0]} className="gap-1">
          <Text accessibilityRole="header" className="px-1 text-base font-semibold text-foreground">
            {t(week === 0 ? "moveThisWeek" : "moveNextWeekTitle")}
          </Text>
          <View className="flex-row gap-1">
            {days.map((date) => {
              const others = entries.filter((e) => e.localDate === date && e.id !== entry.id);
              const off = date < today || date === entry.localDate;
              const going = busy === date;
              const label = format.dateTime(calendarDate(date), {
                weekday: "long",
                month: "long",
                day: "numeric",
                timeZone: "UTC",
              });
              return (
                <View key={date} className="flex-1">
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={t("moveDay", {
                      date: label,
                      mark: date === entry.localDate ? "here" : date === today ? "today" : "no",
                      count: others.length,
                      titles: format.list(others.map((e) => e.title)),
                    })}
                    accessibilityState={{ disabled: off || busy !== null, busy: going }}
                    disabled={off || busy !== null}
                    onPress={() => void pick(date)}
                    className={`h-[72px] items-center justify-center gap-0.5 rounded-[18px] active:opacity-80 ${
                      going ? "bg-foreground" : off ? "opacity-40" : "bg-card"
                    }`}
                  >
                    <Text
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.1}
                      className={`text-sm ${going ? "text-background" : date === today ? "font-semibold text-foreground" : "text-muted-foreground"}`}
                    >
                      {format.dateTime(calendarDate(date), { weekday: "short", timeZone: "UTC" })}
                    </Text>
                    <Text
                      maxFontSizeMultiplier={1.1}
                      style={{ fontVariant: ["tabular-nums"] }}
                      className={`text-lg leading-6 font-semibold ${going ? "text-background" : "text-foreground"}`}
                    >
                      {format.dateTime(calendarDate(date), { day: "numeric", timeZone: "UTC" })}
                    </Text>
                    <View className="h-2.5 items-center justify-center">
                      {others.length > 0 && (
                        <View
                          className={`size-1.5 rounded-full ${going ? "bg-background" : "bg-muted-foreground"}`}
                        />
                      )}
                    </View>
                  </Press>
                </View>
              );
            })}
          </View>
        </View>
      ))}
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        <Text className="px-1 text-sm text-muted-foreground">{t("moveHint")}</Text>
      )}
    </SheetBody>
  );
}

/** The days a workout can move to, in a sheet of their own. */
export function MoveSheet({
  onClose,
  ...days
}: Omit<Parameters<typeof MoveDays>[0], "onDone"> & { onClose: () => void }) {
  const t = useTranslations("Schedule");
  const tCalendar = useTranslations("Calendar");
  const shortDate = useShortDate();
  const { entry } = days;
  return (
    <Sheet
      title={t("moveTitle", { title: entry.title })}
      description={t("moveFrom", { date: shortDate(entry.localDate) })}
      closeLabel={tCalendar("close")}
      onClose={onClose}
    >
      <MoveDays {...days} onDone={onClose} />
    </Sheet>
  );
}
