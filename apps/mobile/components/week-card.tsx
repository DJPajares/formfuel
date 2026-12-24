import { type DeviceOverview, weeklyPace } from "@formfuel/shared";
import { Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useFormatter, useTranslations } from "use-intl";
import { useColors } from "./colors";

const RADIUS = 26;
const LENGTH = 2 * Math.PI * RADIUS;

/** This week's sessions: done of target in rotation, done of scheduled on a calendar. */
export function WeekCard({ overview, today }: { overview: DeviceOverview; today: string }) {
  const t = useTranslations("Today");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const { week, calendar } = overview;
  const { completed, target } = week;
  const left = target === null ? 0 : Math.max(0, target - completed);
  const pace = calendar ? null : weeklyPace({ today, target, completed });

  let status: string;
  if (target === null) {
    status = calendar ? tSchedule("weekNothing") : t("sessionsDoneNoTarget", { count: completed });
  } else if (left === 0) {
    status = calendar ? tSchedule("weekAllDone") : t("targetHitShort");
  } else {
    status = calendar ? tSchedule("weekLeft", { count: left }) : t("sessionsLeft", { count: left });
  }

  return (
    <View
      accessible
      className="flex-row items-center gap-4 rounded-2xl border border-border bg-card p-5"
    >
      <View className="flex-1 gap-1">
        <Text className="text-sm font-semibold text-muted-foreground">{t("thisWeekHeading")}</Text>
        <Text className="text-lg font-semibold text-card-foreground">{status}</Text>
        {pace && pace.left > 0 && pace.left >= pace.daysLeft && (
          <Text className={`text-sm ${pace.behind ? "text-warning" : "text-muted-foreground"}`}>
            {pace.behind
              ? t("paceBehind", { left: pace.left, days: pace.daysLeft })
              : t("paceTight", { days: pace.daysLeft })}
          </Text>
        )}
      </View>
      <Ring
        share={target ? Math.min(1, completed / target) : completed > 0 ? 1 : 0}
        full={target !== null && left === 0}
        label={
          target === null
            ? format.number(completed)
            : t("ringFraction", { done: completed, target })
        }
      />
    </View>
  );
}

/** Done of target, as a ring. */
export function Ring({ share, full, label }: { share: number; full: boolean; label: string }) {
  const colors = useColors();
  const ring = { cx: 32, cy: 32, r: RADIUS, fill: "none", strokeWidth: 6 };
  return (
    <View className="size-16 items-center justify-center">
      <View className="absolute inset-0">
        <Svg width={64} height={64} viewBox="0 0 64 64">
          <Circle {...ring} stroke={colors["surface-raised"]} />
          {share > 0 && (
            <Circle
              {...ring}
              stroke={full ? colors.success : colors.primary}
              strokeLinecap="round"
              strokeDasharray={LENGTH}
              strokeDashoffset={LENGTH * (1 - share)}
              transform="rotate(-90 32 32)"
            />
          )}
        </Svg>
      </View>
      <Text className="text-sm font-bold text-card-foreground">{label}</Text>
    </View>
  );
}
