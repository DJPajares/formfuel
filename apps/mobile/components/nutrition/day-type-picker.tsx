import { DAY_TYPES } from "@formfuel/shared";
import ArrowLeftRight from "lucide-react-native/icons/arrow-left-right";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Moon from "lucide-react-native/icons/moon";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import { useWindowDimensions, View } from "react-native";
import { useTranslations } from "use-intl";
import type { NutritionDay } from "../../lib/food";
import { NARROW_WIDTH } from "../breakpoints";
import { Button } from "../button";
import { Choices } from "../choices";
import { Popover } from "../popover";
import { SpokenText } from "../spoken-text";
import { Text } from "../text";
import { useFoodWords } from "./words";

const SOURCES = {
  override: "sourceOverride",
  workout: "sourceWorkout",
  scheduled: "sourceScheduled",
  default: "sourceRest",
} as const;
const ICONS = { training: Dumbbell, rest: Moon };

/**
 * Which target today counts against (PRD §12.1), beside the page's title: the day type, and in a
 * popover why it is that, both targets to pick from, and the way back to automatic.
 */
export function DayTypePicker({ day }: { day: NutritionDay }) {
  const t = useTranslations("Nutrition");
  const words = useFoodWords(day.level);
  const { width, fontScale } = useWindowDimensions();
  // The page's title and the account button share the line.
  const narrow = width < NARROW_WIDTH || fontScale > 1.15;
  const { dayType, source, target, otherTarget } = day;
  return (
    <Popover
      width={320}
      align="end"
      renderButton={(show) => (
        <Button
          small
          fit
          variant="secondary"
          icon={narrow ? undefined : ArrowLeftRight}
          label={t(narrow ? `dayTypeShort_${dayType}` : `dayType_${dayType}`)}
          accessibilityLabel={t("changeDayType", { dayType: t(`dayType_${dayType}`) })}
          onPress={show}
        />
      )}
    >
      {() => (
        <View className="gap-3 p-4">
          <View className="gap-0.5">
            <Text
              accessibilityRole="header"
              className="text-lg font-semibold tracking-tight text-card-foreground"
            >
              {t("todayDayType")}
            </Text>
            <SpokenText className="text-sm text-muted-foreground">{t(SOURCES[source])}</SpokenText>
          </View>
          <Choices
            filled
            label={t("todayDayType")}
            options={DAY_TYPES.map((type) => {
              const its = type === dayType ? target : otherTarget;
              return {
                value: type,
                label: t(`dayType_${type}`),
                icon: ICONS[type],
                // Hand portions never show calories (PRD §12.3).
                detail: !its
                  ? t("noTargetShort")
                  : day.level === "portions"
                    ? undefined
                    : words.kcal(its.kcal),
              };
            })}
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
        </View>
      )}
    </Popover>
  );
}
