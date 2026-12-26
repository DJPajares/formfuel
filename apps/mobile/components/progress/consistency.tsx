import Check from "lucide-react-native/icons/check";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate } from "../../lib/dates";
import type { ClientProgress } from "../../lib/progress";
import { useDesktop } from "../breakpoints";
import { useColors } from "../colors";
import { Stat } from "../stat";
import { CardHeading, SUMMARY_CARD, WeekColumns } from "../summary";
import { Text } from "../text";

/** Streaks and the last 12 weeks as columns. */
export function Consistency({
  progress: { streak, weeks, totalWorkouts },
  current,
}: {
  progress: ClientProgress;
  /** False for a copy saved in an earlier week: it can't tell the current streak. */
  current: boolean;
}) {
  const t = useTranslations("Progress");
  const format = useFormatter();
  const colors = useColors();
  const desktop = useDesktop();
  // Without a weekly target no week is over or under it.
  const hasTarget = weeks.some((week) => week.target !== null);
  const dayOf = (localDate: string) =>
    format.dateTime(calendarDate(localDate), { month: "short", day: "numeric", timeZone: "UTC" });
  const spoken = weeks.map(({ weekStart, completed, target }) =>
    target
      ? t("weekCellTargetLabel", { date: dayOf(weekStart), completed, target })
      : t("weekCellLabel", { date: dayOf(weekStart), completed }),
  );
  return (
    <View className={`gap-4 md:p-6 lg:grow ${SUMMARY_CARD}`}>
      <CardHeading
        title={t("consistencyHeading")}
        note={
          current
            ? t("consistencySubtitle")
            : t("consistencyUntil", { date: dayOf(weeks.at(-1)?.weekEnd ?? "") })
        }
      />
      <View className="flex-row gap-2">
        {current && (
          <Stat
            value={format.number(streak.current)}
            label={t("currentStreakLabel", { count: streak.current })}
          />
        )}
        <Stat
          value={format.number(streak.best)}
          label={t("bestStreakLabel", { count: streak.best })}
        />
        <Stat
          value={format.number(totalWorkouts)}
          label={t("totalWorkoutsLabel", { count: totalWorkouts })}
        />
      </View>
      <View className="gap-3 lg:grow lg:justify-end">
        <View accessible accessibilityRole="image" accessibilityLabel={spoken.join(", ")}>
          <WeekColumns weeks={weeks} height={desktop ? 176 : 128} />
        </View>
        {hasTarget && (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="flex-row flex-wrap items-center gap-x-4 gap-y-1"
          >
            <Legend color="bg-primary" label={t("weekLegendMet")}>
              <Check size={12} strokeWidth={3} color={colors["primary-foreground"]} />
            </Legend>
            <Legend color="bg-primary/50" label={t("weekLegendUnder")} />
          </View>
        )}
      </View>
    </View>
  );
}

function Legend({
  color,
  label,
  children,
}: {
  color: string;
  label: string;
  children?: ReactNode;
}) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className={`size-4 items-center justify-center rounded-sm ${color}`}>{children}</View>
      <Text className="text-sm text-muted-foreground">{label}</Text>
    </View>
  );
}
