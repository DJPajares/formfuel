import { weekOf } from "@formfuel/shared";
import { router } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Enter } from "../motion";
import { Button, IconButton } from "../button";
import { useColors } from "../colors";
import { Consistency } from "./consistency";
import { History } from "./history";
import { MuscleFocus } from "./muscle-focus";
import { PrWall } from "./pr-wall";
import { Screen } from "../screen";
import { Section } from "../section";
import { useAccount } from "../../lib/account";
import { useFinishedHere } from "../../lib/live";
import { useHistory, useProgress } from "../../lib/progress";
import { useToday } from "../../lib/use-today";

/** Streaks, muscles, personal records and past workouts (PRD §11): their own, or a client's (§13). */
export function ProgressView({
  client,
  fromClients = false,
}: {
  client?: { clientId: string; name: string };
  /** Opened from their own entry among their clients. */
  fromClients?: boolean;
}) {
  const t = useTranslations("Progress");
  const tClients = useTranslations("Clients");
  const tStates = useTranslations("States");
  const colors = useColors();
  const today = useToday();
  const { account, me } = useAccount();
  const unit = me.data?.unitPreference ?? "kg";
  const whose = { accountId: account.id, clientId: client?.clientId ?? account.id };
  const progress = useProgress(whose);
  const history = useHistory(whose);
  const finishedHere = useFinishedHere(account.id).length;
  const waiting = client ? 0 : finishedHere;
  const [refreshing, setRefreshing] = useState(false);
  const inCoachView = fromClients || client !== undefined;
  const gone = progress.data === null || history.data === null;
  const { data, failed, refresh: refreshProgress } = progress;
  // The weeks and streaks depend on the date.
  useEffect(() => {
    if (today) void refreshProgress();
  }, [today, refreshProgress]);
  // "This week" of a copy saved in an earlier week is over.
  const thisWeek = data?.weeks.at(-1)?.weekStart === weekOf(today).start;

  async function refresh() {
    setRefreshing(true);
    await Promise.all([progress.refresh(), history.refresh()]);
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void refresh()}>
      <View className="flex-row items-center gap-1">
        <IconButton
          icon={ChevronLeft}
          label={
            inCoachView
              ? tClients("backTo", { name: client?.name ?? tClients("you") })
              : t("backToProfile")
          }
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace(inCoachView ? "/clients" : "/profile")
          }
        />
        <View className="flex-1">
          {client && (
            <Text numberOfLines={1} className="text-sm font-medium text-muted-foreground">
              {client.name}
            </Text>
          )}
          <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
            {t("pageTitle")}
          </Text>
        </View>
      </View>
      {!gone && ((data && failed) || (history.workouts && history.failed)) && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
          {tStates(client ? "earlierCopy" : "savedCopy")}
        </Text>
      )}
      {waiting > 0 && (
        <Text className="text-sm text-muted-foreground">{t("notCounted", { count: waiting })}</Text>
      )}
      {gone ? (
        <Text className="text-base text-muted-foreground">{tClients("notFound")}</Text>
      ) : !data ? (
        failed ? (
          <>
            <Section
              title={t(client ? "loadFailedTitleClient" : "loadFailedTitle")}
              body={t("loadFailedBody")}
            >
              <View className="flex-row">
                <Button
                  label={tStates("retry")}
                  disabled={refreshing}
                  onPress={() => void refresh()}
                />
              </View>
            </Section>
            {history.workouts && <History history={history} unit={unit} />}
          </>
        ) : (
          <ActivityIndicator
            accessibilityLabel={tStates("loading")}
            className="py-16"
            size="large"
            color={colors.primary}
          />
        )
      ) : data.totalWorkouts === 0 ? (
        client ? (
          <Section
            title={t("emptyTitleClient")}
            body={t("emptyBodyClient", { name: client.name })}
          />
        ) : (
          <Section title={t("emptyTitle")} body={t("emptyBody")}>
            {!fromClients && (
              <View className="flex-row">
                <Button label={t("startTraining")} onPress={() => router.dismissTo("/")} />
              </View>
            )}
          </Section>
        )
      ) : (
        <Enter className="gap-4">
          <View className="gap-4 lg:flex-row lg:items-start">
            <View className="lg:flex-1">
              <Consistency progress={data} current={thisWeek} />
            </View>
            {thisWeek && (
              <View className="lg:flex-1">
                <MuscleFocus muscles={data.muscleSetsThisWeek} />
              </View>
            )}
          </View>
          {(!client || data.exercises.length > 0) && (
            <PrWall exercises={data.exercises} unit={unit} />
          )}
          <History history={history} unit={unit} />
        </Enter>
      )}
    </Screen>
  );
}
