import {
  addDays,
  MAX_WEEKLY_TARGET,
  MIN_WEEKLY_TARGET,
  type PlanDraft,
  trainingWeekdaysOf,
  withTrainingWeekdays,
  withWeeklyTarget,
} from "@formfuel/shared";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate } from "../../lib/dates";
import { IconButton } from "../button";
import { WeekdayPicker } from "../calendar/weekday-picker";
import { useColors } from "../colors";
import { Popover } from "../popover";
import { Press } from "../press";
import { SpokenText } from "../spoken-text";

const A_MONDAY = "2024-01-01";

type Props = {
  draft: PlanDraft;
  change: (updater: (draft: PlanDraft) => PlanDraft) => void;
};

/** How often the plan is done and the days it suggests, in one line that opens (PRD §8.3). */
export function ScheduleCard({ draft, change }: Props) {
  const t = useTranslations("Plan");
  const format = useFormatter();
  const colors = useColors();
  const { weeklyTarget: times } = draft;
  // Hermes has no Intl.ListFormat.
  const days = trainingWeekdaysOf(draft)
    .map((day) =>
      format.dateTime(calendarDate(addDays(A_MONDAY, day - 1)), {
        weekday: "short",
        timeZone: "UTC",
      }),
    )
    .join(", ");
  return (
    <Popover
      width={364}
      renderButton={(show, open) => (
        <Press
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={show}
          className="min-h-14 flex-row items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-2 active:opacity-80"
        >
          <CalendarDays size={20} color={colors.primary} style={{ flexShrink: 0 }} />
          <View className="flex-1">
            <Text className="text-xs font-semibold text-muted-foreground">{t("schedule")}</Text>
            <Text
              numberOfLines={1}
              className="text-base font-semibold text-card-foreground md:text-sm"
            >
              {times === null ? t("scheduleNotSet") : t("scheduleSummary", { count: times, days })}
            </Text>
          </View>
          <ChevronDown size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
        </Press>
      )}
    >
      {() => <Schedule draft={draft} change={change} />}
    </Popover>
  );
}

function Schedule({ draft, change }: Props) {
  const t = useTranslations("Plan");
  const format = useFormatter();
  const { weeklyTarget: times } = draft;
  const setTimes = (next: number) =>
    change((plan) => withWeeklyTarget(plan, next < MIN_WEEKLY_TARGET ? null : next));
  return (
    <View className="gap-4 p-4">
      <View className="flex-row items-center gap-1">
        <Text className="flex-1 text-base font-semibold text-card-foreground">{t("times")}</Text>
        <IconButton
          icon={Minus}
          variant="secondary"
          label={t("fewer")}
          disabled={times === null}
          onPress={() => setTimes((times ?? MIN_WEEKLY_TARGET) - 1)}
        />
        <SpokenText className="min-w-10 text-center text-base font-semibold text-card-foreground">
          {times === null ? t("timesOff") : format.number(times)}
        </SpokenText>
        <IconButton
          icon={Plus}
          variant="secondary"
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
    </View>
  );
}
