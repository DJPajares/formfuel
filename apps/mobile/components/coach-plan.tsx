import { canInvite, CLIENT_LIMITS } from "@formfuel/shared";
import { ActivityIndicator, View } from "react-native";
import { useTranslations } from "use-intl";
import { useCoachPlan } from "../lib/coach-plan";
import { Button } from "./button";
import { useColors } from "./colors";
import { GroupLabel } from "./page-title";
import { MeterBar } from "./summary";
import { Text } from "./text";

/** On coach Settings: which plan they're on (PRD §14.3). */
export function CoachPlanSection() {
  const t = useTranslations("CoachPlan");
  return (
    <View className="gap-2.5">
      <GroupLabel>{t("title")}</GroupLabel>
      <View className="rounded-4xl bg-card p-4 md:p-5">
        <CoachPlanUse />
      </View>
    </View>
  );
}

/** The coach's plan, and their clients against its limit. Read only: plans can't be bought yet. */
export function CoachPlanUse({
  brief = false,
}: {
  /** Only the plan and the bar, where the text beside it already explains the limit. */
  brief?: boolean;
}) {
  const t = useTranslations("CoachPlan");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { data, failed, refresh } = useCoachPlan();

  if (!data) {
    if (!failed) {
      return <ActivityIndicator accessibilityLabel={tStates("loading")} color={colors.primary} />;
    }
    if (brief) return null;
    return (
      <View className="gap-3">
        <Text className="text-base text-muted-foreground">{t("loadFailed")}</Text>
        <View className="flex-row">
          <Button
            small
            fit
            variant="secondary"
            label={tStates("retry")}
            onPress={() => void refresh()}
          />
        </View>
      </View>
    );
  }

  const { plan, clients } = data;
  const limit = CLIENT_LIMITS[plan];
  const full = !canInvite(plan, clients);
  return (
    <View className="gap-3.5">
      <Text className="text-2xl font-bold text-card-foreground">{t(`plan_${plan}`)}</Text>
      {/* A coach moved back to Free keeps their clients, but has no limit to show them against. */}
      {limit > 0 && (
        <MeterBar
          label={t("clients")}
          note={t("count", { clients, limit })}
          value={clients / limit}
          tone={full ? "warning" : "primary"}
        />
      )}
      {!brief && (
        <Text className="text-base text-muted-foreground md:text-sm">
          {t(full ? "full" : "hint")}
        </Text>
      )}
    </View>
  );
}
