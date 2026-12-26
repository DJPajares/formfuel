import { addDays, daysBetween, weekMarks, weekOf } from "@formfuel/shared";
import { useLocalSearchParams } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import HeartPulse from "lucide-react-native/icons/heart-pulse";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { Button, IconButton } from "../../../components/button";
import {
  CareSheet,
  PrsSheet,
  ReadinessSheet,
  usePrWords,
  WorkoutsSheet,
} from "../../../components/clients/week-details";
import { useColors } from "../../../components/colors";
import { SubPageTitle } from "../../../components/page-title";
import { Press } from "../../../components/press";
import { Screen } from "../../../components/screen";
import { Section } from "../../../components/section";
import { CardHeading, Ring, SUMMARY_CARD, TrendLine } from "../../../components/summary";
import { Text } from "../../../components/text";
import { type StripDay, WeekStrip } from "../../../components/week-strip";
import { useAccount } from "../../../lib/account";
import { type ClientDigest, savedClient, useClientWeek } from "../../../lib/clients";
import { calendarDate } from "../../../lib/dates";
import { useDayWord } from "../../../lib/day-word";
import { useProgress } from "../../../lib/progress";
import { useToday } from "../../../lib/use-today";

/**
 * One week of a client (PRD §18): the workouts as one big ring, a pain flag to review if there is
 * one, then a card each for workouts, new bests, energy and food, opened in full by a tap.
 */
export default function ClientWeekScreen() {
  const t = useTranslations("Digest");
  const tClients = useTranslations("Clients");
  const tStates = useTranslations("States");
  const format = useFormatter();
  const colors = useColors();
  const { account } = useAccount();
  const { clientId } = useLocalSearchParams<{ clientId: string }>();
  const today = useToday();
  const thisWeek = weekOf(today).start;
  /** Null: this week, also after a new one starts. */
  const [chosen, setChosen] = useState<string | null>(null);
  const week = chosen ?? thisWeek;
  const { data, failed, refresh, acknowledge, setReviewed } = useClientWeek(clientId, week);
  const [refreshing, setRefreshing] = useState(false);
  const self = clientId === account.id;
  const name = savedClient(account.id, clientId)?.name?.trim();
  const short = (date: string) =>
    format.dateTime(calendarDate(date), { month: "short", day: "numeric", timeZone: "UTC" });
  const end = addDays(week, 6);
  // "Dec 21 – 27", and both months where the week has two.
  const to =
    end.slice(0, 7) === week.slice(0, 7)
      ? format.dateTime(calendarDate(end), { day: "numeric", timeZone: "UTC" })
      : short(end);
  const go = (days: number) => {
    const next = addDays(week, days);
    setChosen(next >= thisWeek ? null : next);
  };

  async function pull() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void pull()}>
      <View className="gap-3">
        <SubPageTitle
          title={
            self
              ? t("titleSelf")
              : name
                ? t("title", { name: name.split(/\s+/)[0] ?? name })
                : t("titleUnnamed")
          }
          description={t("range", { from: short(week), to })}
          backLabel={tClients("backTo", {
            name: self ? tClients("you") : name || tClients("unnamed"),
          })}
          to={{ pathname: "/clients/[clientId]", params: { clientId } }}
        >
          <IconButton
            icon={ChevronLeft}
            variant="secondary"
            label={t("previousWeek")}
            onPress={() => go(-7)}
          />
          <IconButton
            icon={ChevronRight}
            variant="secondary"
            label={t("nextWeek")}
            disabled={week === thisWeek}
            onPress={() => go(7)}
          />
        </SubPageTitle>
        {data && failed && (
          <Text accessibilityLiveRegion="polite" className="px-1 text-sm text-muted-foreground">
            {tStates("earlierCopy")}
          </Text>
        )}
        {data ? (
          <Week
            key={week}
            clientId={clientId}
            today={today}
            digest={data}
            acknowledge={acknowledge}
            setReviewed={setReviewed}
          />
        ) : data === null ? (
          <Text className="text-base text-muted-foreground">{tClients("notFound")}</Text>
        ) : failed ? (
          <Section title={t("loadFailedTitle")} body={t("loadFailedBody")}>
            <View className="flex-row">
              <Button label={tStates("retry")} disabled={refreshing} onPress={() => void pull()} />
            </View>
          </Section>
        ) : (
          <ActivityIndicator
            accessibilityLabel={tStates("loading")}
            className="py-16"
            size="large"
            color={colors.primary}
          />
        )}
      </View>
    </Screen>
  );
}

const CARD = `gap-3 active:opacity-80 ${SUMMARY_CARD}`;
/** As many bars as still can be told apart. */
const MAX_BARS = 14;

function Week({
  clientId,
  today,
  digest,
  acknowledge,
  setReviewed,
}: {
  clientId: string;
  today: string;
  digest: ClientDigest;
  acknowledge: (noteId: string) => Promise<void>;
  setReviewed: (noteId: string, reviewed: boolean) => void;
}) {
  const t = useTranslations("Digest");
  const tHub = useTranslations("ClientHub");
  const tSchedule = useTranslations("Schedule");
  const tSessions = useTranslations("ClientSessions");
  const format = useFormatter();
  const dayWord = useDayWord();
  const colors = useColors();
  const [open, setOpen] = useState<"workouts" | "prs" | "care" | "readiness" | null>(null);
  const close = () => setOpen(null);
  const { completed, target, workouts, prs, flags, painFlags, readiness, foodLogDays } = digest;
  const missed = digest.missed.length;
  const hit = target !== null && completed >= target;
  const toReview = flags.length;
  const isThisWeek = digest.weekStart === weekOf(today).start;
  const weekday = (date: string) =>
    format.dateTime(calendarDate(date), { weekday: "long", timeZone: "UTC" });

  const days: StripDay[] = weekMarks({
    weekStart: digest.weekStart,
    today,
    workouts,
    missed: digest.missed,
    entries: [],
  }).map(({ date, mark }) => {
    const started = workouts.some((w) => w.localDate === date && !w.completed);
    const status = mark === "done" || mark === "missed" ? mark : started ? "inProgress" : null;
    const day = weekday(date);
    return {
      date,
      status,
      label: status
        ? tHub("dayMark", { day, status: tSchedule(`status_${status}`) })
        : t("dayRest", { day }),
    };
  });

  let headline = t("headlineNone");
  if (hit) headline = t("headlineTargetHit");
  else if (completed > 0) {
    headline =
      target === null
        ? t("headlineDone", { count: completed })
        : t(isThisWeek ? "headlineLeft" : "headlineShort", { count: target - completed });
  }

  const latest = workouts.at(-1);
  // One bar a planned workout: done, then missed, then still open.
  const bars = Math.min(MAX_BARS, Math.max(target ?? 0, completed + missed));
  const energyBefore = digest.previousReadiness.energy;
  let energyNote = t("noCheckInsShort");
  if (readiness.energy !== null) {
    const change =
      energyBefore === null ? null : Math.round((readiness.energy - energyBefore) * 10) / 10;
    energyNote =
      change === null
        ? t("energyAverage")
        : change === 0
          ? t("energySame")
          : t(change > 0 ? "energyUp" : "energyDown", {
              delta: format.number(Math.abs(change), { maximumFractionDigits: 1 }),
            });
  }

  return (
    <>
      <View className="gap-3 lg:flex-row lg:gap-4">
        <View className={`items-center justify-center gap-4 pt-6 lg:flex-share ${SUMMARY_CARD}`}>
          <View accessible>
            <Ring
              size={176}
              value={target ? completed / target : completed > 0 ? 1 : 0}
              tone={hit ? "success" : "primary"}
              label={format.number(completed)}
              under={
                target === null
                  ? t("workoutsUnit", { count: completed })
                  : t("ofWorkouts", { target })
              }
            />
          </View>
          <Text
            accessibilityRole="header"
            className="text-center text-xl font-semibold tracking-tight text-card-foreground"
          >
            {headline}
          </Text>
          <View className="w-full">
            <WeekStrip days={days} selected={today} today={today} label={t("rhythmStripLabel")} />
          </View>
        </View>

        <View className="gap-3 lg:flex-share lg:gap-4">
          {painFlags.total > 0 && (
            <Press
              accessibilityRole="button"
              onPress={() => setOpen("care")}
              className={`flex-row items-center gap-3 rounded-4xl p-[18px] active:opacity-80 ${
                toReview > 0 ? "bg-danger/12" : "bg-card"
              }`}
            >
              <HeartPulse
                size={24}
                color={colors[toReview > 0 ? "danger" : "muted-foreground"]}
                style={{ flexShrink: 0 }}
              />
              <Text className="flex-1 text-lg font-semibold text-foreground">
                {toReview > 0
                  ? t("painOpen", { count: toReview })
                  : t("painReviewed", { count: painFlags.total })}
              </Text>
              <ChevronRight
                size={18}
                color={colors["muted-foreground"]}
                style={{ flexShrink: 0 }}
              />
            </Press>
          )}

          <Press accessibilityRole="button" onPress={() => setOpen("workouts")} className={CARD}>
            <CardHeading
              title={t("workouts")}
              note={
                latest &&
                t("latestWorkout", {
                  title: latest.title ?? tSessions("untitled"),
                  // Yesterday only helps in the week it is in.
                  day:
                    daysBetween(latest.localDate, today) < 7
                      ? dayWord(latest.localDate, today)
                      : weekday(latest.localDate),
                })
              }
              opens
            />
            {bars > 0 && (
              <View className="flex-row gap-1.5 pt-1">
                {Array.from({ length: bars }, (_, i) => (
                  <View
                    key={i}
                    className={`h-2.5 flex-1 rounded-full ${
                      i < completed
                        ? hit
                          ? "bg-success"
                          : "bg-primary"
                        : i < completed + missed
                          ? "bg-warning"
                          : "bg-surface-raised"
                    }`}
                  />
                ))}
              </View>
            )}
            <Text className="text-base text-muted-foreground">
              {missed > 0
                ? t("doneAndMissed", { done: completed, missed })
                : t("done", { count: completed })}
            </Text>
          </Press>

          <Press accessibilityRole="button" onPress={() => setOpen("prs")} className={CARD}>
            <CardHeading
              title={t("bests")}
              note={prs.length > 0 ? format.number(prs.length) : null}
              opens
            />
            {prs[0] ? (
              <Best best={prs[0]} clientId={clientId} weekEnd={digest.weekEnd} />
            ) : (
              <Text className="text-base text-muted-foreground">{t("bestsNone")}</Text>
            )}
          </Press>

          <View className="flex-row gap-3 lg:gap-4">
            <Press
              accessibilityRole="button"
              onPress={() => setOpen("readiness")}
              className={`flex-1 ${CARD}`}
            >
              <CardHeading title={t("energyShortLabel")} opens />
              <Ring
                size={92}
                value={(readiness.energy ?? 0) / 5}
                label={
                  readiness.energy === null
                    ? t("noValueDash")
                    : format.number(readiness.energy, { maximumFractionDigits: 1 })
                }
                under={t("ofMax", { max: 5 })}
              />
              <Text className="text-base text-muted-foreground">{energyNote}</Text>
            </Press>
            <Press
              accessibilityRole="button"
              onPress={() => setOpen("readiness")}
              className={`flex-1 ${CARD}`}
            >
              <CardHeading title={t("foodDaysHeading")} opens />
              <Ring
                size={92}
                tone="success"
                value={foodLogDays / 7}
                label={format.number(foodLogDays)}
                under={t("ofMax", { max: 7 })}
              />
              <Text className="text-base text-muted-foreground">{t("foodDaysNote")}</Text>
            </Press>
          </View>
        </View>
      </View>
      {open === "workouts" && <WorkoutsSheet digest={digest} onClose={close} />}
      {open === "prs" && <PrsSheet digest={digest} onClose={close} />}
      {open === "care" && (
        <CareSheet
          clientId={clientId}
          digest={digest}
          acknowledge={acknowledge}
          setReviewed={setReviewed}
          onClose={close}
        />
      )}
      {open === "readiness" && <ReadinessSheet digest={digest} onClose={close} />}
    </>
  );
}

const TREND_POINTS = 8;

/** The week's first best, big, and how that lift moved up to it. */
function Best({
  best,
  clientId,
  weekEnd,
}: {
  best: ClientDigest["prs"][number];
  clientId: string;
  weekEnd: string;
}) {
  const words = usePrWords();
  const { account } = useAccount();
  // The card is complete without it.
  const progress = useProgress({ accountId: account.id, clientId }).data;
  const measure = ({ reps: "bestReps", e1rm: "bestE1rmKg", load: "bestLoadKg" } as const)[
    best.kind
  ];
  // Reps at a load can't be compared with the most reps at any load, so only bodyweight draws them.
  const comparable = best.kind !== "reps" || best.loadKg === 0;
  const trend = comparable
    ? (progress?.exercises.find(({ exerciseId }) => exerciseId === best.exerciseId)?.points ?? [])
        .filter((point) => point.localDate <= weekEnd)
        .map((point) => point[measure])
        .filter((value) => value !== null)
        .slice(-TREND_POINTS)
    : [];
  return (
    <View className="flex-row items-center gap-5">
      <View className="flex-[1.2]">
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-3xl font-bold tracking-tight text-pr"
        >
          {words.value(best)}
        </Text>
        <Text className="text-base text-muted-foreground">{best.exerciseName}</Text>
      </View>
      {trend.length > 1 && (
        <View className="flex-1">
          <TrendLine values={trend} />
        </View>
      )}
    </View>
  );
}
