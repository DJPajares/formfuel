import { DAY_TYPES } from "@formfuel/shared";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Moon from "lucide-react-native/icons/moon";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import type { NutritionDay } from "../../lib/food";
import { Button } from "../button";
import { Choices } from "../choices";
import { Section } from "../section";
import { WebButton } from "../web-button";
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
  const tSolo = useTranslations("Solo");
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
        {target && otherTarget && day.level !== "portions" && (
          <Text className="text-sm text-muted-foreground">
            {t("otherTargetSummary", {
              dayType: t(`dayType_${other}`),
              kcal: words.kcal(otherTarget.kcal),
            })}
          </Text>
        )}
      </Section>
      {day.loaded && !target && (
        <Section
          title={t(otherTarget ? `missingTargetTitle_${dayType}` : "noTargetsTitle")}
          body={
            otherTarget
              ? t(solo ? "missingDayTargetBodySolo" : "missingDayTargetBody")
              : t(solo ? "noTargetsBodySolo" : "noTargetsBody")
          }
        >
          {solo && <WebButton path="/coach/clients" label={tSolo("setUp")} />}
        </Section>
      )}
    </>
  );
}
