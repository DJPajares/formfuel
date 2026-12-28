import type { PlanOverview } from "@formfuel/shared";
import { useFocusEffect } from "expo-router";
import { type ReactNode, useCallback } from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { isSolo, useAccount } from "../lib/account";
import { useOpenWorkout } from "../lib/live";
import { Button } from "./button";
import { useColors } from "./colors";
import { ResumeCard } from "./resume-card";
import { Section } from "./section";
import { SoloSetUp } from "./solo-section";

/** The client's plan, or what to say while there is none to show. */
export function PlanGate({
  retry,
  retrying,
  children,
}: {
  retry: () => void;
  retrying: boolean;
  children: (overview: PlanOverview) => ReactNode;
}) {
  const t = useTranslations("Today");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { account, me, overview: answer } = useAccount();
  const { data: overview, failed } = answer;
  const solo = me.data !== undefined && isSolo(me.data);
  const { refresh } = answer;
  // Someone who plans their own training may come back from changing it.
  useFocusEffect(
    useCallback(() => {
      if (solo) void refresh();
    }, [solo, refresh]),
  );
  const open = useOpenWorkout(account.id);
  // Also without a plan: the coach may end it in the middle of a workout.
  const resume = open && <ResumeCard workout={open} />;

  if (overview === undefined && !failed) {
    return (
      <ActivityIndicator
        accessibilityLabel={tStates("loading")}
        className="py-16"
        size="large"
        color={colors.primary}
      />
    );
  }
  if (overview === undefined) {
    return (
      <>
        {resume}
        <Section title={t("loadFailedTitle")} body={t("loadFailedBody")}>
          <View className="flex-row">
            <Button label={tStates("retry")} disabled={retrying} onPress={retry} />
          </View>
        </Section>
      </>
    );
  }
  const stale = failed && (
    <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
      {tStates("savedCopy")}
    </Text>
  );
  if (overview === null) {
    return (
      <>
        {stale}
        {resume}
        <Section title={t("emptyTitle")} body={t(solo ? "emptyBodySolo" : "emptyBody")}>
          {solo && <SoloSetUp />}
        </Section>
      </>
    );
  }
  return (
    <View className="gap-4">
      {stale}
      {children(overview)}
    </View>
  );
}
