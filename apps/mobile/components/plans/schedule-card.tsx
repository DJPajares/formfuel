import {
  MAX_WEEKLY_TARGET,
  MIN_WEEKLY_TARGET,
  type PlanDraft,
  trainingWeekdaysOf,
  withTrainingWeekdays,
  withWeeklyTarget,
} from "@formfuel/shared";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { IconButton } from "../button";
import { WeekdayPicker } from "../calendar/weekday-picker";
import { Section } from "../section";

/** How often the plan is done and the days it suggests (PRD §8.3). */
export function ScheduleCard({
  draft,
  change,
}: {
  draft: PlanDraft;
  change: (updater: (draft: PlanDraft) => PlanDraft) => void;
}) {
  const t = useTranslations("Plan");
  const format = useFormatter();
  const { weeklyTarget: times } = draft;
  const setTimes = (next: number) =>
    change((plan) => withWeeklyTarget(plan, next < MIN_WEEKLY_TARGET ? null : next));
  return (
    <Section title={t("schedule")}>
      <View className="flex-row items-center gap-3">
        <Text className="flex-1 text-base text-card-foreground">{t("times")}</Text>
        <IconButton
          icon={Minus}
          variant="outline"
          label={t("fewer")}
          disabled={times === null}
          onPress={() => setTimes((times ?? MIN_WEEKLY_TARGET) - 1)}
        />
        <Text
          accessibilityLiveRegion="polite"
          className="min-w-10 text-center text-base font-semibold text-card-foreground"
        >
          {times === null ? t("timesOff") : format.number(times)}
        </Text>
        <IconButton
          icon={Plus}
          variant="outline"
          label={t("more")}
          disabled={times !== null && times >= MAX_WEEKLY_TARGET}
          onPress={() => setTimes((times ?? MIN_WEEKLY_TARGET - 1) + 1)}
        />
      </View>
      {times !== null && (
        <WeekdayPicker
          label={t("days")}
          value={trainingWeekdaysOf(draft)}
          onChange={(weekdays) => change((plan) => withTrainingWeekdays(plan, weekdays))}
        />
      )}
      <Text className="text-sm text-muted-foreground">
        {t(times === null ? "scheduleOffHint" : "scheduleHint")}
      </Text>
    </Section>
  );
}
