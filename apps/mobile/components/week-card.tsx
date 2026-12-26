import { type DeviceOverview, weeklyPace, weekOf } from "@formfuel/shared";
import { useRouter } from "expo-router";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import type { ClientProgress } from "../lib/progress";
import { useColors } from "./colors";
import { Press } from "./press";
import { CardHeading, Ring, SUMMARY_CARD, WeekColumns } from "./summary";
import { Text } from "./text";

const WEEKS = 8;

/** This week's workouts: done of target as a ring, and the weeks before it. */
export function WeekCard({
  overview,
  today,
  progress,
}: {
  overview: DeviceOverview;
  today: string;
  /** Null when it isn't known, or saved in an earlier week. */
  progress: ClientProgress | null;
}) {
  const t = useTranslations("Today");
  const format = useFormatter();
  const colors = useColors();
  const router = useRouter();
  const { completed, target } = overview.week;
  const met = target !== null && completed >= target;
  const pace = overview.calendar ? null : weeklyPace({ today, target, completed });
  const tight = pace && pace.left > 0 && pace.left >= pace.daysLeft ? pace : null;
  const thisWeek = weekOf(today).start;
  // This week as this phone counts it, with workouts that haven't synced yet.
  const weeks = (progress?.weeks ?? [])
    .slice(-WEEKS)
    .map((week) =>
      week.weekStart === thisWeek
        ? { ...week, completed, target, met: target !== null ? met : completed > 0 }
        : week,
    );
  const streak = progress?.streak.current ?? 0;
  const note = streak > 0 ? t("streak", { weeks: streak }) : null;
  const status =
    target === null
      ? t("sessionsDoneNoTarget", { count: completed })
      : met
        ? t("targetHitShort")
        : t("sessionsLeft", { count: target - completed });
  const warning =
    tight &&
    (tight.behind
      ? t("paceBehind", { left: tight.left, days: tight.daysLeft })
      : t("paceTight", { days: tight.daysLeft }));

  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={[
        t("thisWeekHeading"),
        note,
        `${format.number(completed)} ${target === null ? t("doneLabel") : t("ofTarget", { target })}`,
        weeks.length > 0 &&
          t("weeksChartLabel", {
            counts: weeks.map((week) => format.number(week.completed)).join(", "),
          }),
        warning,
      ]
        .filter(Boolean)
        .join(". ")}
      onPress={() => router.navigate("/progress")}
      className={`grow gap-3.5 active:opacity-80 ${SUMMARY_CARD}`}
    >
      <CardHeading opens title={t("thisWeekHeading")} note={note} />
      <View className="flex-row items-center gap-5">
        <Ring
          value={target ? completed / target : completed > 0 ? 1 : 0}
          tone={met ? "success" : "primary"}
          label={format.number(completed)}
          under={target === null ? t("doneLabel") : t("ofTarget", { target })}
        />
        <View className="flex-1 gap-1.5">
          {weeks.length > 0 ? (
            <>
              <WeekColumns weeks={weeks} />
              <Text className="text-sm text-muted-foreground">
                {t("weeksCaption", { count: weeks.length })}
              </Text>
            </>
          ) : (
            <Text className="text-base font-medium text-card-foreground">{status}</Text>
          )}
        </View>
      </View>
      {tight && warning && (
        <View className="flex-row items-start gap-1.5">
          <TriangleAlert
            size={16}
            color={colors[tight.behind ? "warning" : "muted-foreground"]}
            style={{ marginTop: 2, flexShrink: 0 }}
          />
          <Text
            className={`shrink text-sm ${tight.behind ? "text-warning" : "text-muted-foreground"}`}
          >
            {warning}
          </Text>
        </View>
      )}
    </Press>
  );
}
