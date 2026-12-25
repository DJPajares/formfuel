import { addDays, weekOf } from "@formfuel/shared";
import { useLocalSearchParams } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Check from "lucide-react-native/icons/check";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Heart from "lucide-react-native/icons/heart";
import Sparkles from "lucide-react-native/icons/sparkles";
import Trophy from "lucide-react-native/icons/trophy";
import Zap from "lucide-react-native/icons/zap";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "../../../components/text";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "../../../components/press";
import { Button, IconButton } from "../../../components/button";
import { Hero } from "../../../components/glow";
import { Pill } from "../../../components/pill";
import {
  CareSheet,
  PrsSheet,
  ReadinessSheet,
  usePrWords,
  WorkoutsSheet,
} from "../../../components/clients/week-details";
import { useColors } from "../../../components/colors";
import { ClientTitle } from "../../../components/clients/client-title";
import { Screen } from "../../../components/screen";
import { Section } from "../../../components/section";
import { SpokenText } from "../../../components/spoken-text";
import { Ring } from "../../../components/week-card";
import { useAccount } from "../../../lib/account";
import { type ClientDigest, savedClient, useClientWeek } from "../../../lib/clients";
import { calendarDate } from "../../../lib/dates";
import { useToday } from "../../../lib/use-today";

/** One week of a client: a calm overview, and each part in full one tap away (PRD §18). */
export default function ClientWeekScreen() {
  const t = useTranslations("Digest");
  const tClients = useTranslations("Clients");
  const tStates = useTranslations("States");
  const format = useFormatter();
  const colors = useColors();
  const { account } = useAccount();
  const { clientId } = useLocalSearchParams<{ clientId: string }>();
  const thisWeek = weekOf(useToday()).start;
  /** Null: this week, also after a new one starts. */
  const [chosen, setChosen] = useState<string | null>(null);
  const week = chosen ?? thisWeek;
  const { data, failed, refresh, acknowledge } = useClientWeek(clientId, week);
  const [refreshing, setRefreshing] = useState(false);
  const self = clientId === account.id;
  const name = self
    ? tClients("you")
    : savedClient(account.id, clientId)?.name || tClients("unnamed");
  const short = (date: string) =>
    format.dateTime(calendarDate(date), { month: "short", day: "numeric", timeZone: "UTC" });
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
      <ClientTitle clientId={clientId} name={name} title={t("heading")} />
      <View className="flex-row items-center justify-between gap-2 rounded-full border border-border bg-surface p-1 md:w-96">
        <IconButton icon={ChevronLeft} label={t("previousWeek")} onPress={() => go(-7)} />
        <View className="flex-1 items-center">
          <SpokenText className="text-base font-semibold text-foreground">
            {week === thisWeek ? t("thisWeek") : t("pastWeek", { start: short(week) })}
          </SpokenText>
          <Text className="text-sm text-muted-foreground">
            {t("range", { from: short(week), to: short(addDays(week, 6)) })}
          </Text>
        </View>
        <IconButton
          icon={ChevronRight}
          label={t("nextWeek")}
          disabled={week === thisWeek}
          onPress={() => go(7)}
        />
      </View>
      {data ? (
        <View className="gap-4">
          <Week key={week} digest={data} self={self} acknowledge={acknowledge} />
        </View>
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
    </Screen>
  );
}

function Week({
  digest,
  self,
  acknowledge,
}: {
  digest: ClientDigest;
  self: boolean;
  acknowledge: (noteId: string) => Promise<void>;
}) {
  const t = useTranslations("Digest");
  const tSessions = useTranslations("ClientSessions");
  const format = useFormatter();
  const prWords = usePrWords();
  const [open, setOpen] = useState<"workouts" | "prs" | "care" | "readiness" | null>(null);
  const close = () => setOpen(null);
  const { completed, target, workouts, missed, prs, flags, painFlags, readiness, foodLogDays } =
    digest;
  const hit = target !== null && completed >= target;
  const latest = workouts.at(-1);
  const top = prs[0];
  const toReview = flags.length;
  const tone = hit ? "celebrate" : toReview > 0 ? "care" : "steady";
  let mood = t(completed > 0 ? "moodInProgress" : "moodQuiet");
  let headline =
    target === null
      ? t("headlineNoTarget", { count: completed })
      : t("headlineInProgress", { done: completed, target });
  if (hit) {
    mood = t("moodTargetHit");
    headline = t("headlineTargetHit");
  } else if (toReview > 0) {
    mood = t("moodCare");
    headline = t("headlineCare", { count: toReview });
  }
  let care = t("careNoneSubline");
  if (toReview > 0) care = t("careOpenSubline", { count: toReview });
  else if (painFlags.total > 0 && !self) {
    care = t("careReviewedSubline", { count: painFlags.total });
  }
  const energyBefore = digest.previousReadiness.energy;
  const oneDigit = (value: number) => format.number(value, { maximumFractionDigits: 1 });

  return (
    <>
      <Hero tone={tone} className="gap-5 md:flex-row md:items-center">
        <Ring
          share={target ? Math.min(1, completed / target) : completed > 0 ? 1 : 0}
          full={hit}
          label={`${format.number(completed)}${target === null ? "" : t("ringTarget", { target })}`}
          unit={t("sessionsUnit")}
        />
        <View className="gap-2.5 md:flex-1">
          <Pill
            icon={Sparkles}
            tone={({ celebrate: "success", care: "warning", steady: "primary" } as const)[tone]}
            label={mood}
          />
          <View className="gap-1">
            <Text
              accessibilityRole="header"
              className="text-xl font-semibold tracking-tight text-card-foreground"
            >
              {headline}
            </Text>
            <Text className="text-base text-muted-foreground md:text-sm">
              {t("sublineSummary", { prs: prs.length, fuel: foodLogDays, openFlags: toReview })}
            </Text>
          </View>
          <Rhythm digest={digest} />
        </View>
      </Hero>
      <View className="gap-3.5 md:flex-row md:flex-wrap">
        <Tile
          icon={Dumbbell}
          title={t("workouts")}
          value={format.number(completed)}
          unit={target === null ? t("noTarget") : t("ofPlanned", { target })}
          line={
            latest
              ? t("latestWorkout", {
                  title: latest.title ?? tSessions("untitled"),
                  day: format.dateTime(calendarDate(latest.localDate), {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  }),
                })
              : t("noWorkoutsYet")
          }
          onPress={() => setOpen("workouts")}
        >
          {missed.length > 0 && (
            <Text className="text-sm font-medium text-warning">
              {t("missedCount", { count: missed.length })}
            </Text>
          )}
          <View className="flex-row gap-1.5" accessible={false} aria-hidden>
            {Array.from({ length: Math.min(target ?? Math.max(completed, 4), 7) }, (_, i) => (
              <View
                key={i}
                className={`h-2 flex-1 rounded-full ${i < completed ? "bg-primary" : "bg-surface-raised"}`}
              />
            ))}
          </View>
        </Tile>
        <Tile
          icon={Trophy}
          tone="pr"
          title={t("prs")}
          value={t("prCountHeadline", { count: prs.length })}
          colored={prs.length > 0}
          line={
            top
              ? t("prHighlight", { exercise: top.exerciseName, value: prWords.value(top) })
              : t("prNoneSubline")
          }
          onPress={() => setOpen("prs")}
        >
          <View className="flex-row flex-wrap gap-1.5">
            {prs.length === 0 && <Pill small tone="quiet" label={t("prViewHistory")} />}
            {prs.slice(0, 2).map((pr) => (
              <Pill
                key={`${pr.sessionId}:${pr.exerciseId}:${pr.kind}:${pr.loadKg}`}
                small
                tone="pr"
                label={pr.exerciseName}
              />
            ))}
          </View>
        </Tile>
        <Tile
          icon={Heart}
          tone={toReview > 0 ? "danger" : "success"}
          title={t("careFlags")}
          value={toReview > 0 ? t("careToReview", { count: toReview }) : t("careAllClear")}
          colored
          line={care}
          onPress={() => setOpen("care")}
        >
          <Pill
            small
            tone={toReview > 0 ? "danger" : "success"}
            label={t(toReview > 0 ? "careActionPill" : "careClearPill")}
          />
        </Tile>
        <Tile
          icon={Zap}
          tone="coach"
          title={t("readinessFuel")}
          onPress={() => setOpen("readiness")}
        >
          <View className="flex-row items-center gap-4">
            <View>
              <Figure
                value={readiness.energy === null ? t("noValueDash") : oneDigit(readiness.energy)}
                unit={readiness.energy === null ? undefined : t("outOfFive")}
              />
              <Text className="text-sm text-muted-foreground">
                {readiness.energy === null
                  ? t("noCheckInsShort")
                  : energyBefore === null
                    ? t("energyShortLabel")
                    : t("energyDeltaLabel", {
                        delta: format.number(readiness.energy - energyBefore, {
                          signDisplay: "exceptZero",
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        }),
                      })}
              </Text>
            </View>
            <View className="h-8 w-px bg-border" />
            <View>
              <Figure value={t("fuelShortValue", { days: foodLogDays })} />
              <Text className="text-sm text-muted-foreground">{t("fuelShortLabel")}</Text>
            </View>
          </View>
          <View className="flex-row items-center gap-1.5" accessible={false} aria-hidden>
            {Array.from({ length: 7 }, (_, i) => (
              <View
                key={i}
                className={`size-2.5 rounded-full ${i < foodLogDays ? "bg-success" : "bg-surface-raised"}`}
              />
            ))}
            <Text className="ml-1.5 text-sm text-muted-foreground">{t("fuelSevenDay")}</Text>
          </View>
        </Tile>
      </View>
      <View className="flex-row flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4">
        <View className="min-w-48 flex-1 gap-0.5">
          <Text className="text-base font-medium text-card-foreground md:text-sm">
            {toReview > 0 ? t("footerCareTitle", { count: toReview }) : t("footerClearTitle")}
          </Text>
          <Text className="text-base text-muted-foreground md:text-sm">
            {t(toReview > 0 ? "footerCareBody" : "footerClearBody")}
          </Text>
        </View>
        {toReview > 0 && (
          <Button fit small round label={t("footerCareAction")} onPress={() => setOpen("care")} />
        )}
      </View>
      {open === "workouts" && <WorkoutsSheet digest={digest} onClose={close} />}
      {open === "prs" && <PrsSheet digest={digest} onClose={close} />}
      {open === "care" && <CareSheet digest={digest} acknowledge={acknowledge} onClose={close} />}
      {open === "readiness" && <ReadinessSheet digest={digest} onClose={close} />}
    </>
  );
}

/** Each day with what was logged on it: a workout, a record, a pain flag. */
function Rhythm({ digest: { weekStart, workouts } }: { digest: ClientDigest }) {
  const t = useTranslations("Digest");
  const tSessions = useTranslations("ClientSessions");
  const format = useFormatter();
  const colors = useColors();
  return (
    <View className="max-w-md flex-row gap-1">
      {Array.from({ length: 7 }, (_, i) => {
        const date = addDays(weekStart, i);
        const onDay = workouts.filter((workout) => workout.localDate === date);
        const done = onDay.some((workout) => workout.completed);
        const begun = !done && onDay.length > 0;
        const pr = onDay.some((workout) => workout.prCount > 0);
        const flag = onDay.some((workout) => workout.painFlags > 0);
        const weekday = (style: "narrow" | "long") =>
          format.dateTime(calendarDate(date), { weekday: style, timeZone: "UTC" });
        const day = weekday("long");
        const title = onDay[0]?.title ?? tSessions("untitled");
        return (
          <View
            key={date}
            accessible
            accessibilityLabel={[
              done
                ? t("dayWorkout", { day, title })
                : begun
                  ? t("dayWorkoutInProgress", { day, title })
                  : t("dayRest", { day }),
              pr && t("dayPrNote"),
              flag && t("dayCareNote"),
            ]
              .filter(Boolean)
              .join(", ")}
            className={`flex-1 items-center gap-1 rounded-xl border py-1.5 ${
              done || begun ? "border-border bg-surface-raised" : "border-transparent"
            }`}
          >
            <Text className="text-sm font-medium text-muted-foreground">{weekday("narrow")}</Text>
            <View
              className={`size-6 items-center justify-center rounded-full ${
                done
                  ? "bg-primary"
                  : begun
                    ? "border-2 border-primary bg-primary/15"
                    : "bg-surface-raised"
              }`}
            >
              {done ? (
                <Check size={14} strokeWidth={3} color={colors["primary-foreground"]} />
              ) : (
                !begun && <View className="size-1.5 rounded-full bg-muted-foreground/45" />
              )}
            </View>
            <View className="h-3.5 flex-row items-center gap-0.5">
              {pr && <Trophy size={12} color={colors.pr} />}
              {flag && <Heart size={12} color={colors.danger} />}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Figure({ value, unit, tone }: { value: string; unit?: string; tone?: string }) {
  return (
    <View className="flex-row flex-wrap items-baseline gap-1.5">
      <Text className={`text-2xl font-bold tracking-tight ${tone ?? "text-card-foreground"}`}>
        {value}
      </Text>
      {unit && <Text className="text-sm font-medium text-muted-foreground">{unit}</Text>}
    </View>
  );
}

const TILE = {
  primary: { box: "bg-primary/15", text: "text-primary" },
  pr: { box: "bg-pr/15", text: "text-pr" },
  danger: { box: "bg-danger/15", text: "text-danger" },
  success: { box: "bg-success/15", text: "text-success" },
  coach: { box: "bg-coach/15", text: "text-coach" },
} as const;

/** One part of the week, opened in full by a tap. */
function Tile({
  icon: Icon,
  tone = "primary",
  title,
  value,
  unit,
  colored = false,
  line,
  onPress,
  children,
}: {
  icon: LucideIcon;
  tone?: keyof typeof TILE;
  title: string;
  value?: string;
  unit?: string;
  /** The value takes the tone's color. */
  colored?: boolean;
  line?: string;
  onPress: () => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      className="gap-4 rounded-2xl border border-border bg-card p-5 active:opacity-80 md:grow md:basis-[45%]"
    >
      <View className="flex-row items-center gap-2">
        <View className={`size-7 items-center justify-center rounded-lg ${TILE[tone].box}`}>
          <Icon size={16} color={colors[tone]} />
        </View>
        <Text className="flex-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
          {title}
        </Text>
        <ArrowRight size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
      </View>
      {value !== undefined && (
        <View className="gap-1">
          <Figure value={value} unit={unit} tone={colored ? TILE[tone].text : undefined} />
          <Text numberOfLines={1} className="text-sm text-muted-foreground">
            {line}
          </Text>
        </View>
      )}
      {children}
    </Press>
  );
}
