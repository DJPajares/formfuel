import { weekOf } from "@formfuel/shared";
import { router } from "expo-router";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Button } from "../button";
import { ClientTitle } from "../clients/client-title";
import { useNoteReply } from "../clients/note-reply";
import { useColors } from "../colors";
import { Consistency } from "./consistency";
import { EmptyState } from "../empty-state";
import { History } from "./history";
import { MuscleFocus } from "./muscle-focus";
import { type Notice, NoticeBar } from "../notice-bar";
import { SubPageTitle } from "../page-title";
import { PrWall } from "./pr-wall";
import { Screen } from "../screen";
import { Section } from "../section";
import { isSolo, useAccount } from "../../lib/account";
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
  const noCoach = me.data !== undefined && !me.data.hasActiveCoach && !isSolo(me.data);
  const whose = { accountId: account.id, clientId: client?.clientId ?? account.id };
  const progress = useProgress(whose);
  const history = useHistory(whose);
  const finishedHere = useFinishedHere(account.id).length;
  const waiting = client ? 0 : finishedHere;
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const reply = useNoteReply({ clientId: whose.clientId, setNotice });
  const review = client && reply.review;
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
    <Screen
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      footer={notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
    >
      {inCoachView ? (
        <ClientTitle
          clientId={whose.clientId}
          name={client?.name ?? tClients("you")}
          title={t("pageTitle")}
        />
      ) : (
        <SubPageTitle title={t("pageTitle")} backLabel={t("backToProfile")} to="/profile" />
      )}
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
            {history.workouts && <History history={history} unit={unit} review={review} />}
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
          <EmptyState
            icon={Dumbbell}
            title={t("emptyTitleClient")}
            body={t("emptyBodyClient", { name: client.name })}
          />
        ) : (
          <EmptyState
            icon={Dumbbell}
            title={t("emptyTitle")}
            body={t(!fromClients && noCoach ? "emptyBodyNoCoach" : "emptyBody")}
          >
            {!fromClients && (
              <View className="flex-row">
                {noCoach ? (
                  <Button
                    link
                    fit
                    label={t("enterCoachCode")}
                    onPress={() => router.navigate("/invite")}
                  />
                ) : (
                  <Button fit label={t("startTraining")} onPress={() => router.dismissTo("/")} />
                )}
              </View>
            )}
          </EmptyState>
        )
      ) : (
        <View className="gap-4 md:gap-6">
          <View className="gap-3 md:gap-4 lg:flex-row">
            <View className="lg:flex-share">
              <Consistency progress={data} current={thisWeek} />
            </View>
            {thisWeek && (
              <View className="lg:flex-share">
                <MuscleFocus muscles={data.muscleSetsThisWeek} />
              </View>
            )}
          </View>
          {(!client || data.exercises.length > 0) && (
            <PrWall exercises={data.exercises} unit={unit} />
          )}
          <History history={history} unit={unit} review={review} />
        </View>
      )}
      {reply.sheet}
    </Screen>
  );
}
