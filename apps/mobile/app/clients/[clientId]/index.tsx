import { planStatus, weekOf } from "@formfuel/shared";
import { router, useLocalSearchParams } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Check from "lucide-react-native/icons/check";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import TrendingUp from "lucide-react-native/icons/trending-up";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { Enter } from "../../../components/motion";
import { Press } from "../../../components/press";
import { Button, IconButton } from "../../../components/button";
import { Avatar } from "../../../components/clients/avatar";
import { ClientWeek } from "../../../components/clients/client-week";
import { EndCoachingSheet } from "../../../components/clients/end-coaching";
import { PainFlags } from "../../../components/clients/pain-flags";
import { useColors } from "../../../components/colors";
import { useFoodWords } from "../../../components/nutrition/words";
import { Screen } from "../../../components/screen";
import { Section } from "../../../components/section";
import { useAccount } from "../../../lib/account";
import { type ClientPage, savedClient, useClient } from "../../../lib/clients";
import { calendarDate } from "../../../lib/dates";
import { useToday } from "../../../lib/use-today";

/** One client for their coach: what needs the coach first, then their week and plan (PRD §13). */
export default function ClientScreen() {
  const { clientId } = useLocalSearchParams<{ clientId: string }>();
  return <Client key={clientId} clientId={clientId} />;
}

function Client({ clientId }: { clientId: string }) {
  const t = useTranslations("ClientHub");
  const tClients = useTranslations("Clients");
  const tStates = useTranslations("States");
  const format = useFormatter();
  const colors = useColors();
  const today = useToday();
  const { account } = useAccount();
  const { data, failed, flags, acknowledge, refresh } = useClient(clientId);
  const [refreshing, setRefreshing] = useState(false);
  const [ending, setEnding] = useState(false);
  const self = clientId === account.id;
  // The list's copy names them while their page loads.
  const known = data === null ? null : (data ?? savedClient(account.id, clientId));
  const name = self ? tClients("you") : known?.name || (known ? tClients("unnamed") : "");

  // A page left open past midnight without a connection can't speak for today.
  const fresh = data?.date === today;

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
          label={tClients("back")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/clients"))}
        />
        {(known || self) && (
          <>
            <Avatar name={self ? name : (known?.name ?? "")} large />
            <View className="flex-1">
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                className="text-2xl font-bold text-foreground"
              >
                {name}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {self
                  ? tClients("youDetail")
                  : known?.since &&
                    tClients("since", {
                      date: format.dateTime(new Date(known.since), {
                        dateStyle: "medium",
                        timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
                      }),
                    })}
              </Text>
            </View>
          </>
        )}
      </View>
      {data && failed && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
          {tStates("earlierCopy")}
        </Text>
      )}
      {data === null ? (
        <Text className="text-base text-muted-foreground">{tClients("notFound")}</Text>
      ) : data ? (
        <Enter className="gap-4">
          {flags.length > 0 && <PainFlags flags={flags} acknowledge={acknowledge} />}
          {fresh && !self && flags.length === 0 && data.week.missed.length === 0 && (
            <View className="flex-row items-center gap-2 rounded-2xl border border-success/30 bg-success/10 p-4">
              <Check size={18} color={colors.success} />
              <Text className="flex-1 text-base text-foreground">{t("allClear")}</Text>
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
          <View className="gap-4 md:flex-row">
            <PageLink
              icon={CalendarDays}
              title={t("calendarTitle")}
              body={t("calendarBody")}
              onPress={() =>
                router.navigate({ pathname: "/clients/[clientId]/calendar", params: { clientId } })
              }
            />
            <PageLink
              icon={TrendingUp}
              title={t("progressTitle")}
              body={t(self ? "progressBodySelf" : "progressBody")}
              onPress={() =>
                router.navigate({ pathname: "/clients/[clientId]/progress", params: { clientId } })
              }
            />
          </View>
          <View className="gap-4 md:flex-row">
            <PlanCard client={data} today={today} fresh={fresh} />
            <TargetsCard client={data} clientId={clientId} fresh={fresh} />
          </View>
          {!self && (
            <View className="flex-row">
              <Button variant="danger" label={tClients("end")} onPress={() => setEnding(true)} />
            </View>
          )}
        </Enter>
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

function PageLink({
  icon: Icon,
  title,
  body,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="link"
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80 md:flex-1"
    >
      <Icon size={24} color={colors.primary} />
      <View className="flex-1 gap-0.5">
        <Text className="text-lg font-semibold text-card-foreground">{title}</Text>
        <Text className="text-sm text-muted-foreground">{body}</Text>
      </View>
      <ChevronRight size={20} color={colors["muted-foreground"]} />
    </Press>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-1 rounded-2xl border border-border bg-card p-4 md:flex-1">
      <Text accessibilityRole="header" className="text-sm font-semibold text-muted-foreground">
        {title}
      </Text>
      {children}
    </View>
  );
}

function PlanCard({
  client: { plan },
  today,
  fresh,
}: {
  client: ClientPage;
  today: string;
  fresh: boolean;
}) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  if (!plan) {
    return (
      <Card title={t("planHeading")}>
        <Text className="text-lg font-semibold text-card-foreground">{t("noPlan")}</Text>
      </Card>
    );
  }
  const status = planStatus({ ...plan, dayCount: plan.days.length }, today);
  let line = t("noDays");
  if (status.kind === "workout") {
    const { title, minutes } = status;
    line = t(status.scheduledToday ? "todayLine" : "nextUpLine", { title, minutes });
  } else if (status.kind === "off") {
    const lead = t(status.doneToday ? "doneToday" : "restToday");
    line = status.next
      ? t("thenNext", {
          lead,
          title: status.next.title,
          // With the date: the next workout can be weeks away.
          day: format.dateTime(calendarDate(status.next.localDate), {
            weekday: "short",
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          }),
        })
      : t("nothingNext", { lead });
  }
  return (
    <Card title={t("planHeading")}>
      <Text className="text-lg font-semibold text-card-foreground">{plan.planTitle}</Text>
      {fresh && <Text className="text-base text-muted-foreground">{line}</Text>}
    </Card>
  );
}

function TargetsCard({
  client: { targets },
  clientId,
  fresh,
}: {
  client: ClientPage;
  clientId: string;
  fresh: boolean;
}) {
  const t = useTranslations("ClientHub");
  const { kcal } = useFoodWords("full");
  const training = targets.dayType === "training";
  const active = training ? targets.training : targets.rest;
  const none = !targets.training && !targets.rest;
  return (
    <Card title={t("nutritionHeading")}>
      {fresh && (
        <>
          <Text className="text-lg font-semibold text-card-foreground">
            {none ? t("noTargets") : active ? kcal(active.kcal) : t("noTargetToday")}
          </Text>
          {!none && (
            <Text className="text-base text-muted-foreground">
              {t(training ? "trainingDay" : "restDay")}
            </Text>
          )}
          {active && (
            <Text className="text-base text-muted-foreground">
              {t("macros", { protein: active.proteinG, carbs: active.carbsG, fat: active.fatG })}
            </Text>
          )}
        </>
      )}
      <View className="mt-2 flex-row">
        <Button
          variant="secondary"
          label={t("editNutrition")}
          onPress={() =>
            router.navigate({ pathname: "/clients/[clientId]/nutrition", params: { clientId } })
          }
        />
      </View>
    </Card>
  );
}
