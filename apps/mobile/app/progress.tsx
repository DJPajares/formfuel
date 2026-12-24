import { weekOf } from "@formfuel/shared";
import { router } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "../components/button";
import { useColors } from "../components/colors";
import { Consistency } from "../components/progress/consistency";
import { History } from "../components/progress/history";
import { MuscleFocus } from "../components/progress/muscle-focus";
import { PrWall } from "../components/progress/pr-wall";
import { Screen } from "../components/screen";
import { Section } from "../components/section";
import { useAccount } from "../lib/account";
import { useFinishedHere } from "../lib/live";
import { useHistory, useProgress } from "../lib/progress";
import { useToday } from "../lib/use-today";

/** Streaks, muscles, personal records and past workouts (PRD §11). */
export default function ProgressScreen() {
  const t = useTranslations("Progress");
  const tStates = useTranslations("States");
  const colors = useColors();
  const today = useToday();
  const { account, me } = useAccount();
  const unit = me.data?.unitPreference ?? "kg";
  const progress = useProgress(account.id);
  const history = useHistory(account.id);
  const waiting = useFinishedHere(account.id).length;
  const [refreshing, setRefreshing] = useState(false);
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
          label={t("backToProfile")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
        />
        <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
          {t("pageTitle")}
        </Text>
      </View>
      {((data && failed) || (history.workouts && history.failed)) && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
          {tStates("savedCopy")}
        </Text>
      )}
      {waiting > 0 && (
        <Text className="text-sm text-muted-foreground">{t("notCounted", { count: waiting })}</Text>
      )}
      {!data ? (
        failed ? (
          <>
            <Section title={t("loadFailedTitle")} body={t("loadFailedBody")}>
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
        <Section title={t("emptyTitle")} body={t("emptyBody")}>
          <View className="flex-row">
            <Button label={t("startTraining")} onPress={() => router.dismissTo("/")} />
          </View>
        </Section>
      ) : (
        <>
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
          <PrWall exercises={data.exercises} unit={unit} />
          <History history={history} unit={unit} />
        </>
      )}
    </Screen>
  );
}
