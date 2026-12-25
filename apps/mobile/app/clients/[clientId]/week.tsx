import { addDays, weekMarks, weekOf } from "@formfuel/shared";
import { router, useLocalSearchParams } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Heart from "lucide-react-native/icons/heart";
import Trophy from "lucide-react-native/icons/trophy";
import Zap from "lucide-react-native/icons/zap";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { Enter } from "../../../components/motion";
import { Press } from "../../../components/press";
import { Button, IconButton } from "../../../components/button";
import { WeekStrip } from "../../../components/clients/client-week";
import {
  CareSheet,
  PrsSheet,
  ReadinessSheet,
  usePrWords,
  WorkoutsSheet,
} from "../../../components/clients/week-details";
import { useColors } from "../../../components/colors";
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
      <View className="flex-row items-center gap-2">
        <IconButton
          icon={ChevronLeft}
          label={tClients("backTo", { name })}
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace({ pathname: "/clients/[clientId]", params: { clientId } })
          }
        />
        <View className="flex-1">
          <Text numberOfLines={1} className="text-sm font-medium text-muted-foreground">
            {name}
          </Text>
          <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
            {t("heading")}
          </Text>
        </View>
      </View>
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
        <Enter className="gap-4">
          <Week key={week} digest={data} self={self} acknowledge={acknowledge} />
        </Enter>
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
  const tHub = useTranslations("ClientHub");
  const tSessions = useTranslations("ClientSessions");
  const format = useFormatter();
  const today = useToday();
  const prWords = usePrWords();
  const [open, setOpen] = useState<"workouts" | "prs" | "care" | "readiness" | null>(null);
  const close = () => setOpen(null);
  const { completed, target, workouts, missed, prs, flags, readiness, foodLogDays } = digest;
  const hit = target !== null && completed >= target;
  const latest = workouts.at(-1);
  const top = prs[0];
  let headline = t("headlineNoTarget", { count: completed });
  if (hit) headline = t("headlineTargetHit");
  else if (flags.length > 0) headline = t("headlineCare", { count: flags.length });
  else if (target !== null) headline = t("headlineInProgress", { done: completed, target });
  let care = t("careNoneSubline");
  if (flags.length > 0) care = t("careOpenSubline", { count: flags.length });
  else if (digest.painFlags.total > 0 && !self) {
    care = t("careReviewedSubline", { count: digest.painFlags.total });
  }

  return (
    <>
      <Section title={headline}>
        <View className="flex-row items-center justify-between gap-4">
          <Text className="shrink text-base text-muted-foreground">
            {t("sublineSummary", {
              prs: prs.length,
              fuel: foodLogDays,
              openFlags: flags.length,
            })}
          </Text>
          <View accessible={false} aria-hidden>
            <Ring
              share={target ? Math.min(1, completed / target) : completed > 0 ? 1 : 0}
              full={hit}
              label={
                target === null
                  ? format.number(completed)
                  : tHub("ring", { done: completed, target })
              }
            />
          </View>
        </View>
        <WeekStrip
          marks={weekMarks({ weekStart: digest.weekStart, today, workouts, missed, entries: [] })}
        />
      </Section>
      <View className="gap-4 md:flex-row md:flex-wrap">
        <Tile
          icon={Dumbbell}
          color="primary"
          title={t("workouts")}
          value={`${format.number(completed)} ${
            target === null ? "" : t("ofPlanned", { target })
          }`.trim()}
          line={
            latest
              ? t("latestWorkout", {
                  title: latest.title ?? tSessions("untitled"),
                  day: format.dateTime(calendarDate(latest.localDate), {
                    weekday: "short",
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
        </Tile>
        <Tile
          icon={Trophy}
          color="pr"
          title={t("prs")}
          value={t("prCountHeadline", { count: prs.length })}
          line={
            top
              ? t("prHighlight", { exercise: top.exerciseName, value: prWords.value(top) })
              : t("prNoneSubline")
          }
          onPress={() => setOpen("prs")}
        />
        <Tile
          icon={Heart}
          color={flags.length > 0 ? "danger" : "success"}
          title={t("careFlags")}
          value={flags.length > 0 ? t("careToReview", { count: flags.length }) : t("careAllClear")}
          line={care}
          onPress={() => setOpen("care")}
        />
        <Tile
          icon={Zap}
          color="primary"
          title={t("readinessFuel")}
          value={
            readiness.energy === null
              ? t("noCheckInsShort")
              : t("energyValue", {
                  value: format.number(readiness.energy, { maximumFractionDigits: 1 }),
                })
          }
          line={t("fuelLine", { days: foodLogDays })}
          onPress={() => setOpen("readiness")}
        />
      </View>
      {open === "workouts" && <WorkoutsSheet digest={digest} onClose={close} />}
      {open === "prs" && <PrsSheet digest={digest} onClose={close} />}
      {open === "care" && <CareSheet digest={digest} acknowledge={acknowledge} onClose={close} />}
      {open === "readiness" && <ReadinessSheet digest={digest} onClose={close} />}
    </>
  );
}

function Tile({
  icon: Icon,
  color,
  title,
  value,
  line,
  onPress,
  children,
}: {
  icon: LucideIcon;
  color: "primary" | "pr" | "danger" | "success";
  title: string;
  value: string;
  line: string;
  onPress: () => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80 md:grow md:basis-[45%]"
    >
      <Icon size={24} color={colors[color]} style={{ flexShrink: 0 }} />
      <View className="flex-1 gap-0.5">
        <Text className="text-sm font-semibold text-muted-foreground">{title}</Text>
        <Text className="text-lg font-semibold text-card-foreground">{value}</Text>
        <Text className="text-sm text-muted-foreground">{line}</Text>
        {children}
      </View>
      <ChevronRight size={20} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
    </Press>
  );
}
