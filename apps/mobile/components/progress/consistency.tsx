import Check from "lucide-react-native/icons/check";
import Flame from "lucide-react-native/icons/flame";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate } from "../../lib/dates";
import type { ClientProgress } from "../../lib/progress";
import { useColors } from "../colors";

/** Streaks and the last 12 weeks as bars. */
export function Consistency({
  progress,
  current,
}: {
  progress: ClientProgress;
  /** False for a copy saved in an earlier week: it can't tell the current streak. */
  current: boolean;
}) {
  const t = useTranslations("Progress");
  const format = useFormatter();
  const colors = useColors();
  const { streak, weeks } = progress;
  const most = Math.max(1, ...weeks.map((week) => Math.max(week.completed, week.target ?? 0)));
  const dayOf = (localDate: string) =>
    format.dateTime(calendarDate(localDate), { month: "short", day: "numeric", timeZone: "UTC" });
  const weeksOf = (count: number) => (count > 0 ? t("weeksCount", { count }) : t("streakNone"));
  const check = <Check size={12} strokeWidth={3} color={colors.background} />;
  return (
    <View className="gap-4 rounded-2xl border border-border bg-card p-5">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text accessibilityRole="header" className="text-lg font-semibold text-card-foreground">
          {t("consistencyHeading")}
        </Text>
        <Text className="text-sm text-muted-foreground">
          {current
            ? t("consistencySubtitle")
            : t("consistencyUntil", { date: dayOf(weeks.at(-1)?.weekEnd ?? "") })}
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-2.5">
        {current && (
          <Stat
            marked
            label={t("currentStreakLabel")}
            value={weeksOf(streak.current)}
            icon={<Flame size={16} color={colors.primary} />}
          />
        )}
        <Stat label={t("bestStreakLabel")} value={weeksOf(streak.best)} />
        <View className={`w-full flex-row ${current ? "md:w-[32%]" : "md:w-[49%]"}`}>
          <Stat label={t("totalWorkoutsLabel")} value={format.number(progress.totalWorkouts)} />
        </View>
      </View>
      <View className="h-28 flex-row gap-1.5">
        {weeks.map((week) => {
          const date = dayOf(week.weekStart);
          const { completed, target } = week;
          return (
            <View
              key={week.weekStart}
              accessible
              accessibilityLabel={
                target
                  ? t("weekCellTargetLabel", { date, completed, target })
                  : t("weekCellLabel", { date, completed })
              }
              className="flex-1 items-center gap-1"
            >
              <Text className="text-sm font-medium text-muted-foreground">
                {completed > 0 ? format.number(completed) : ""}
              </Text>
              <View className="w-full flex-1 justify-end">
                <View
                  className={`w-full items-center rounded-md pt-1 ${barColor(week)}`}
                  style={{
                    height: `${completed === 0 ? 10 : Math.max(24, (completed / most) * 100)}%`,
                  }}
                >
                  {week.met && check}
                </View>
              </View>
            </View>
          );
        })}
      </View>
      <View className="flex-row flex-wrap gap-x-4 gap-y-1">
        <Legend color="bg-success" label={t("weekLegendMet")}>
          {check}
        </Legend>
        <Legend color="bg-primary/65" label={t("weekLegendActive")} />
        <Legend color="bg-surface-raised" label={t("weekLegendEmpty")} />
      </View>
    </View>
  );
}

const barColor = ({ met, completed }: ClientProgress["weeks"][number]) =>
  met ? "bg-success" : completed > 0 ? "bg-primary/65" : "bg-surface-raised";

export function Stat({
  label,
  value,
  icon,
  marked = false,
}: {
  label: string;
  value: string;
  icon?: ReactNode;
  /** The one to look at first. */
  marked?: boolean;
}) {
  return (
    <View accessible className="flex-1 justify-between gap-0.5 rounded-xl bg-surface-raised p-3">
      <Text className="text-sm font-medium text-muted-foreground">{label}</Text>
      <View className="flex-row items-center gap-1">
        {icon}
        <Text className={`shrink text-xl font-bold ${marked ? "text-primary" : "text-foreground"}`}>
          {value}
        </Text>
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
