import { router } from "expo-router";
import Apple from "lucide-react-native/icons/apple";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import type { NutritionDay } from "../../lib/food";
import { Button } from "../button";
import { EmptyState } from "../empty-state";
import { SoloSetUp } from "../solo-section";

/** No target for today's day type, or none at all: who sets it, and the other day's to look at. */
export function MissingTarget({
  day,
  solo,
  noCoach,
}: {
  day: NutritionDay;
  solo: boolean;
  noCoach: boolean;
}) {
  const t = useTranslations("Nutrition");
  const { dayType, otherTarget } = day;
  const other = dayType === "training" ? "rest" : "training";
  return (
    <EmptyState
      icon={Apple}
      title={t(otherTarget ? `missingTargetTitle_${dayType}` : "noTargetsTitle")}
      body={
        otherTarget
          ? t(solo ? "missingDayTargetBodySolo" : "missingDayTargetBody")
          : t(solo ? "noTargetsBodySolo" : noCoach ? "noTargetsBodyNoCoach" : "noTargetsBody")
      }
    >
      {solo && <SoloSetUp />}
      {!otherTarget && noCoach && (
        <View className="flex-row">
          <Button link fit label={t("enterCoachCode")} onPress={() => router.navigate("/invite")} />
        </View>
      )}
      {otherTarget && (
        <View className="flex-row">
          <Button
            fit
            variant="secondary"
            label={t("switchToOtherDay", { dayType: t(`dayType_${other}`) })}
            onPress={() => day.choose(other)}
          />
        </View>
      )}
    </EmptyState>
  );
}
