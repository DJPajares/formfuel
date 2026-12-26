import { addDays, type DeviceOverview, weeklyPace, weekOf } from "@formfuel/shared";
import { useRouter } from "expo-router";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Flame from "lucide-react-native/icons/flame";
import { View } from "react-native";
import { Text } from "./text";
import Svg, { Circle } from "react-native-svg";
import { useFormatter, useTranslations } from "use-intl";
import { useCount } from "./motion";
import { Press } from "./press";
import { calendarDate } from "../lib/dates";
import { useColors } from "./colors";
import { Pill } from "./pill";

const RADIUS = 26;
const LENGTH = 2 * Math.PI * RADIUS;

/** This week's sessions: done of target in rotation, done of scheduled on a calendar. */
export function WeekCard({
  overview,
  today,
  streak,
  trained,
}: {
  overview: DeviceOverview;
  today: string;
  /** Weeks in a row on target; 0 when that isn't known. */
  streak: number;
  /** This week's dates with a finished workout, or null when that isn't known. */
  trained: readonly string[] | null;
}) {
  const t = useTranslations("Today");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const colors = useColors();
  const router = useRouter();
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
    <Press
      accessibilityRole="link"
      accessibilityHint={t("viewPlan")}
      onPress={() => router.navigate("/plan")}
      className="grow flex-row items-center gap-4 rounded-2xl border border-border bg-card p-5 active:opacity-80"
    >
      <View className="flex-1 gap-2">
        <View className="flex-row items-center justify-between gap-2">
          <View className="shrink flex-row flex-wrap items-center gap-2">
            <Text className="text-sm font-semibold tracking-wider text-muted-foreground uppercase">
              {t("thisWeekHeading")}
            </Text>
            {streak > 0 && (
              <View accessible accessibilityLabel={t("streakSr", { weeks: streak })}>
                <Pill small icon={Flame} label={t("streakPill", { weeks: streak })} />
              </View>
            )}
          </View>
          <ArrowRight size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
        </View>
        <Text className="text-base font-semibold text-card-foreground">{status}</Text>
        {pace && pace.left > 0 && pace.left >= pace.daysLeft && (
          <Text className={`text-sm ${pace.behind ? "text-warning" : "text-muted-foreground"}`}>
            {pace.behind
              ? t("paceBehind", { left: pace.left, days: pace.daysLeft })
              : t("paceTight", { days: pace.daysLeft })}
          </Text>
        )}
        {trained && <Days trained={trained} today={today} />}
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
    </Press>
  );
}

/** The week from Monday, with the days trained filled in. */
function Days({ trained, today }: { trained: readonly string[]; today: string }) {
  const format = useFormatter();
  const { start } = weekOf(today);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row gap-1.5"
    >
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((date) => {
        const done = trained.includes(date);
        return (
          <View
            key={date}
            className={`size-6 items-center justify-center rounded-full ${
              done ? "bg-primary" : "bg-surface-raised"
            }`}
          >
            <Text
              className={`text-sm font-semibold ${
                done ? "text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              {format.dateTime(calendarDate(date), { weekday: "narrow", timeZone: "UTC" })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** Done of target, as a ring that fills when it appears, unless it is `still`: one of many. */
export function Ring({
  share,
  full,
  label,
  still = false,
  small = false,
  unit,
  tone = "primary",
}: {
  share: number;
  full: boolean;
  label: string;
  still?: boolean;
  small?: boolean;
  /** Larger, with what it counts under the number. */
  unit?: string;
  tone?: "primary" | "danger";
}) {
  const shown = useCount(share, still ? share : 0);
  const colors = useColors();
  const ring = { cx: 32, cy: 32, r: RADIUS, fill: "none", strokeWidth: 6 };
  const size = unit ? 112 : small ? 48 : 64;
  return (
    <View className="items-center justify-center" style={{ width: size, height: size }}>
      <View className="absolute inset-0">
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle {...ring} stroke={colors["surface-raised"]} />
          {share > 0 && (
            <Circle
              {...ring}
              stroke={full ? colors.success : colors[tone]}
              strokeLinecap="round"
              strokeDasharray={LENGTH}
              strokeDashoffset={LENGTH * (1 - shown)}
              transform="rotate(-90 32 32)"
            />
          )}
        </Svg>
      </View>
      <Text className={`font-bold text-card-foreground ${unit ? "text-2xl" : "text-sm"}`}>
        {label}
      </Text>
      {unit && <Text className="text-sm font-medium text-muted-foreground">{unit}</Text>}
    </View>
  );
}
