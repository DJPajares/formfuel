import { planStatus, weekOf } from "@formfuel/shared";
import { router, useLocalSearchParams } from "expo-router";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ListChecks from "lucide-react-native/icons/list-checks";
import Salad from "lucide-react-native/icons/salad";
import Settings2 from "lucide-react-native/icons/settings-2";
import Trophy from "lucide-react-native/icons/trophy";
import { useState } from "react";
import { ActivityIndicator, useWindowDimensions, View } from "react-native";
import { Text } from "../../../components/text";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "../../../components/press";
import { SIDEBAR_WIDTH, useBeside } from "../../../components/breakpoints";
import { Button } from "../../../components/button";
import { Avatar } from "../../../components/clients/avatar";
import { ClientWeek } from "../../../components/clients/client-week";
import { EndCoachingSheet } from "../../../components/clients/end-coaching";
import { HubCard } from "../../../components/clients/hub-card";
import { PainFlags } from "../../../components/clients/pain-flags";
import { useSince } from "../../../components/clients/since";
import { useColors } from "../../../components/colors";
import { Grid } from "../../../components/grid";
import { useFoodWords } from "../../../components/nutrition/words";
import { BackLink } from "../../../components/page-title";
import { Pill } from "../../../components/pill";
import { Screen } from "../../../components/screen";
import { Section } from "../../../components/section";
import { useAccount } from "../../../lib/account";
import { type ClientPage, savedClient, useClient } from "../../../lib/clients";
import { calendarDate } from "../../../lib/dates";
import { useHistory } from "../../../lib/progress";
import { useToday } from "../../../lib/use-today";

const SHORT_DAY = { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" } as const;

/** One client for their coach: what needs the coach first, then their week and plan (PRD §13). */
export default function ClientScreen() {
  const { clientId } = useLocalSearchParams<{ clientId: string }>();
  return <Client key={clientId} clientId={clientId} />;
}

function Client({ clientId }: { clientId: string }) {
  const t = useTranslations("ClientHub");
  const tClients = useTranslations("Clients");
  const tStates = useTranslations("States");
  const colors = useColors();
  const today = useToday();
  const since = useSince();
  const beside = useBeside();
  const wide = useWindowDimensions().width >= SIDEBAR_WIDTH;
  const { account, me } = useAccount();
  const { data, failed, flags, acknowledge, refresh } = useClient(clientId);
  const [refreshing, setRefreshing] = useState(false);
  const [ending, setEnding] = useState(false);
  const self = clientId === account.id;
  // The list's copy names them while their page loads.
  const known = data === null ? null : (data ?? savedClient(account.id, clientId));
  const name = self ? tClients("you") : known?.name || (known ? tClients("unnamed") : "");

  const mode =
    data?.plan && t(data.plan.scheduleMode === "calendar" ? "modeCalendar" : "modeRotation");

  // A page left open past midnight without a connection can't speak for today.
  const fresh = data?.date === today;

  async function pull() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void pull()}>
      <BackLink look="arrow" label={tClients("back")} to="/clients" />
      {(known || self) && (
        <View className="flex-row items-center gap-4">
          <Avatar
            name={self ? (me.data?.displayName ?? "") : (known?.name ?? "")}
            id={clientId}
            self={self}
            large
          />
          <View className="flex-1">
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              className="text-2xl font-extrabold tracking-tight text-foreground md:text-3xl"
            >
              {name}
            </Text>
            <Text className="text-base text-muted-foreground md:text-sm">
              {[self ? t("selfSubtitle") : since(known?.since), mode].filter(Boolean).join(" · ")}
            </Text>
          </View>
        </View>
      )}
      {data && failed && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
          {tStates("earlierCopy")}
        </Text>
      )}
      {data === null ? (
        <Text className="text-base text-muted-foreground">{tClients("notFound")}</Text>
      ) : data ? (
        <View className="gap-4">
          {flags.length > 0 && <PainFlags flags={flags} acknowledge={acknowledge} />}
          {fresh && !self && flags.length === 0 && data.week.missed.length === 0 && (
            <View className="flex-row items-center gap-2 rounded-xl border border-success/30 bg-success/10 px-4 py-3">
              <Check size={16} color={colors.success} />
              <Text className="flex-1 text-base text-success md:text-sm">{t("allClear")}</Text>
            </View>
          )}
          {data.week.weekStart === weekOf(today).start && (
            <ClientWeek
              client={data}
              today={today}
              onOpen={() =>
                router.navigate({ pathname: "/clients/[clientId]/week", params: { clientId } })
              }
            />
          )}
          <Grid desktop={3}>
            <PlanCard client={data} clientId={clientId} self={self} today={today} fresh={fresh} />
            <TargetsCard client={data} clientId={clientId} self={self} fresh={fresh} />
            {(!beside || wide) && <HistoryCard clientId={clientId} />}
          </Grid>
          {beside && !wide && <HistoryCard clientId={clientId} />}
          {!self && (
            <Press
              accessibilityRole="button"
              accessibilityHint={tClients("end")}
              onPress={() => setEnding(true)}
              className="min-h-14 flex-row items-center gap-3 rounded-2xl border border-border bg-card px-5 py-3 active:opacity-80"
            >
              <Settings2 size={20} color={colors["muted-foreground"]} />
              <View className="flex-1">
                <Text className="text-base font-semibold text-card-foreground">
                  {t("coachingHeading")}
                </Text>
                <Text className="text-sm text-muted-foreground">{since(data.since)}</Text>
              </View>
              <ChevronRight size={20} color={colors["muted-foreground"]} />
            </Press>
          )}
        </View>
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
      {ending && (
        <EndCoachingSheet clientId={clientId} name={name} onClose={() => setEnding(false)} />
      )}
    </Screen>
  );
}

function PlanCard({
  client: { plan },
  clientId,
  self,
  today,
  fresh,
}: {
  client: ClientPage;
  clientId: string;
  self: boolean;
  today: string;
  fresh: boolean;
}) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  const status = plan && planStatus({ ...plan, dayCount: plan.days.length }, today);
  let line = t("noDays");
  if (status?.kind === "workout") {
    const { title, minutes } = status;
    line = t(status.scheduledToday ? "todayLine" : "nextUpLine", { title, minutes });
  } else if (status?.kind === "off") {
    const lead = t(status.doneToday ? "doneToday" : "restToday");
    line = status.next
      ? t("thenNext", {
          lead,
          title: status.next.title,
          // With the date: the next workout can be weeks away.
          day: format.dateTime(calendarDate(status.next.localDate), SHORT_DAY),
        })
      : t("nothingNext", { lead });
  }
  return (
    <HubCard
      icon={ListChecks}
      title={t("planHeading")}
      onPress={() =>
        router.navigate({ pathname: "/clients/[clientId]/calendar", params: { clientId } })
      }
    >
      {plan ? (
        <>
          <View className="flex-row flex-wrap items-center gap-2">
            <Text className="shrink text-lg font-bold text-card-foreground">{plan.planTitle}</Text>
            <Pill
              small
              label={t(plan.scheduleMode === "calendar" ? "modeCalendar" : "modeRotation")}
            />
          </View>
          {fresh && (
            <View className="rounded-xl bg-surface-raised px-3.5 py-2.5">
              <Text className="text-base text-foreground md:text-sm">{line}</Text>
            </View>
          )}
        </>
      ) : (
        <Text className="text-base font-semibold text-card-foreground">
          {t(self ? "noPlanSelf" : "noPlan")}
        </Text>
      )}
    </HubCard>
  );
}

function TargetsCard({
  client: { targets, week },
  clientId,
  self,
  fresh,
}: {
  client: ClientPage;
  clientId: string;
  self: boolean;
  fresh: boolean;
}) {
  const t = useTranslations("ClientHub");
  const { kcal } = useFoodWords("full");
  const training = targets.dayType === "training";
  const active = training ? targets.training : targets.rest;
  const none = !targets.training && !targets.rest;
  return (
    <HubCard
      icon={Salad}
      title={t("nutritionHeading")}
      onPress={() =>
        router.navigate({ pathname: "/clients/[clientId]/nutrition", params: { clientId } })
      }
    >
      {none ? (
        <Text className="text-base font-semibold text-card-foreground">
          {t(self ? "noTargetsSelf" : "noTargets")}
        </Text>
      ) : (
        fresh && (
          <>
            <View className="flex-row flex-wrap items-baseline gap-x-2">
              <Text className="text-2xl font-extrabold text-card-foreground">
                {active ? kcal(active.kcal) : t("noTargetToday")}
              </Text>
              <Text className="text-sm font-semibold text-muted-foreground">
                {t(training ? "trainingDay" : "restDay")}
              </Text>
            </View>
            {active && (
              <Text className="text-base text-muted-foreground md:text-sm">
                {t("macros", { protein: active.proteinG, carbs: active.carbsG, fat: active.fatG })}
              </Text>
            )}
            <Text className="text-base text-muted-foreground md:text-sm">
              {t("foodDays", { days: week.foodLogDays })}
            </Text>
          </>
        )
      )}
    </HubCard>
  );
}

function HistoryCard({ clientId }: { clientId: string }) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  const colors = useColors();
  const { account } = useAccount();
  const { workouts, failed } = useHistory({ accountId: account.id, clientId });
  const last = workouts?.[0];
  return (
    <HubCard
      icon={Trophy}
      title={t("historyHeading")}
      onPress={() =>
        router.navigate({ pathname: "/clients/[clientId]/progress", params: { clientId } })
      }
    >
      {last ? (
        <>
          <Text className="text-lg font-bold text-card-foreground">
            {t("lastWorkout", {
              title: last.title ?? t("untitled"),
              day: format.dateTime(calendarDate(last.localDate), SHORT_DAY),
            })}
          </Text>
          {last.prs.length > 0 && (
            <View className="flex-row items-center gap-1.5">
              <Trophy size={16} color={colors.pr} />
              <Text className="text-base font-semibold text-pr md:text-sm">
                {t("prs", { count: last.prs.length })}
              </Text>
            </View>
          )}
        </>
      ) : (
        (workouts || failed) && (
          <Text className="text-base font-semibold text-card-foreground">
            {t(workouts ? "noWorkouts" : "cardFailed")}
          </Text>
        )
      )}
    </HubCard>
  );
}
