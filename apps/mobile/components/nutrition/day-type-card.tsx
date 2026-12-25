import { DAY_TYPES } from "@formfuel/shared";
import Apple from "lucide-react-native/icons/apple";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Moon from "lucide-react-native/icons/moon";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import type { NutritionDay } from "../../lib/food";
import { Button } from "../button";
import { Choices } from "../choices";
import { EmptyState } from "../empty-state";
import { Section } from "../section";
import { SoloSetUp } from "../solo-section";
import { useFoodWords } from "./words";

const SOURCES = {
  override: "sourceOverride",
  workout: "sourceWorkout",
  scheduled: "sourceScheduled",
  default: "sourceRest",
} as const;
const ICONS = { training: Dumbbell, rest: Moon };

/** Whether today is a training or a rest day, which picks the target (PRD §12.1). */
export function DayTypeCard({ day, solo }: { day: NutritionDay; solo: boolean }) {
  const t = useTranslations("Nutrition");
  const words = useFoodWords(day.level);
  const { dayType, source, target, otherTarget } = day;
  const other = dayType === "training" ? "rest" : "training";
  return (
    <>
      <Section title={t("todayDayType")} body={t(SOURCES[source])}>
        <Choices
          label={t("todayDayType")}
          options={DAY_TYPES.map((type) => ({
            value: type,
            label: t(`dayType_${type}`),
            icon: ICONS[type],
          }))}
          value={dayType}
          onChange={day.choose}
        />
        {source === "override" && (
          <View className="flex-row">
            <Button
              variant="ghost"
              icon={RotateCcw}
              label={t("resetAuto")}
              onPress={() => day.choose(day.automatic)}
            />
          </View>
        )}
      </Section>
      {day.loaded && !target && (
        <EmptyState
          icon={Apple}
          title={t(otherTarget ? `missingTargetTitle_${dayType}` : "noTargetsTitle")}
          body={
            otherTarget
              ? t(solo ? "missingDayTargetBodySolo" : "missingDayTargetBody")
              : t(solo ? "noTargetsBodySolo" : "noTargetsBody")
          }
        >
          {solo && <SoloSetUp />}
        </EmptyState>
      )}
      {target && otherTarget && day.level !== "portions" && (
        <Text className="text-sm text-muted-foreground">
          {t("otherTargetSummary", {
            dayType: t(`dayType_${other}`),
            kcal: words.kcal(otherTarget.kcal),
          })}
        </Text>
      )}
    </>
  );
}
