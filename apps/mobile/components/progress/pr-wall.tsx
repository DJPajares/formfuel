import { headlineOf, type LoadUnit, trendOf } from "@formfuel/shared";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Trophy from "lucide-react-native/icons/trophy";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import Svg, { Polyline } from "react-native-svg";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "../press";
import { calendarDate } from "../../lib/dates";
import type { ExerciseProgress } from "../../lib/progress";
import { useColors } from "../colors";
import { useWords } from "../live/words";
import { Sheet, SheetBody } from "../sheet";
import { Stat } from "./consistency";

/** The best of every exercise. Tap one for its recent sessions. */
export function PrWall({
  exercises,
  unit,
}: {
  exercises: readonly ExerciseProgress[];
  unit: LoadUnit;
}) {
  const t = useTranslations("Progress");
  const colors = useColors();
  const words = useWords(unit);
  const [open, setOpen] = useState<ExerciseProgress | null>(null);
  return (
    <View className="gap-3">
      <View className="gap-1">
        <View className="flex-row items-center gap-2">
          <Trophy size={20} color={colors.pr} />
          <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
            {t("prWallHeading")}
          </Text>
        </View>
        <Text className="text-sm text-muted-foreground">
          {t(exercises.length > 0 ? "prWallSubtitle" : "prWallEmpty")}
        </Text>
      </View>
      <View className="gap-2 md:flex-row md:flex-wrap md:justify-between">
        {exercises.map((exercise) => {
          const headline = headlineOf(exercise);
          const value = {
            reps: t("repsOnlyValue", { reps: exercise.bestReps }),
            e1rm: words.load(exercise.bestE1rmKg ?? 0),
            load: t("loadRepsValue", {
              load: words.load(exercise.bestLoadKg),
              reps: exercise.bestLoadReps,
            }),
          }[headline];
          const trend = trendOf(exercise);
          return (
            <Press
              key={exercise.exerciseId}
              accessibilityRole="button"
              onPress={() => setOpen(exercise)}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-4 active:opacity-80 md:w-[49%]"
            >
              <View className="flex-1 gap-0.5">
                <Text numberOfLines={2} className="text-base font-semibold text-foreground">
                  {exercise.exerciseName}
                </Text>
                <View className="flex-row flex-wrap items-baseline gap-x-2">
                  <Text className="text-lg font-bold text-pr">{value}</Text>
                  <Text className="text-sm text-muted-foreground">
                    {t(
                      (
                        {
                          reps: "bestRepsLabel",
                          e1rm: "bestE1rmLabel",
                          load: "bestLoadLabel",
                        } as const
                      )[headline],
                    )}
                  </Text>
                </View>
                <Text className="text-sm text-muted-foreground">
                  {t("sessionsLogged", { count: exercise.sessionCount })}
                </Text>
              </View>
              {trend.length > 1 && <Sparkline values={trend} />}
              <ChevronRight size={18} color={colors["muted-foreground"]} />
            </Press>
          );
        })}
      </View>
      {open && <ExerciseSheet exercise={open} unit={unit} onClose={() => setOpen(null)} />}
    </View>
  );
}

const LINE = { width: 76, height: 28, pad: 3 };

/** The shape of the trend only; its numbers are in the sheet. */
function Sparkline({ values }: { values: readonly number[] }) {
  const colors = useColors();
  const { width, height, pad } = LINE;
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const step = (width - pad * 2) / (values.length - 1);
  const points = values
    .map(
      (value, i) =>
        `${pad + i * step},${height - pad - ((value - low) / span) * (height - pad * 2)}`,
    )
    .join(" ");
  const up = values.at(-1)! > values[0]!;
  return (
    <Svg width={width} height={height} accessible={false}>
      <Polyline
        points={points}
        fill="none"
        stroke={up ? colors.success : colors.primary}
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ExerciseSheet({
  exercise,
  unit,
  onClose,
}: {
  exercise: ExerciseProgress;
  unit: LoadUnit;
  onClose: () => void;
}) {
  const t = useTranslations("Progress");
  const format = useFormatter();
  const words = useWords(unit);
  const setOf = (best: { bestLoadKg: number; bestLoadReps: number }) =>
    best.bestLoadKg === 0
      ? t("repsOnlyValue", { reps: best.bestLoadReps })
      : t("loadRepsValue", { load: words.load(best.bestLoadKg), reps: best.bestLoadReps });
  const { points } = exercise;
  return (
    <Sheet
      title={exercise.exerciseName}
      description={t("sessionsLogged", { count: exercise.sessionCount })}
      closeLabel={t("exerciseDetailClose")}
      onClose={onClose}
    >
      <SheetBody>
        <View className="flex-row gap-2">
          <Stat label={t("exerciseDetailBestSet")} value={setOf(exercise)} />
          <Stat
            label={t("exerciseDetailBestE1rm")}
            value={exercise.bestE1rmKg === null ? t("emptyValue") : words.load(exercise.bestE1rmKg)}
          />
          <Stat
            label={t("exerciseDetailBestReps")}
            value={t("repsOnlyValue", { reps: exercise.bestReps })}
          />
        </View>
        <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
          {t("exerciseDetailSessions")}
        </Text>
        <View className="rounded-xl border border-border">
          {points.map((_point, i) => {
            // Newest first.
            const index = points.length - 1 - i;
            const point = points[index]!;
            return (
              <View
                key={index}
                accessible
                className={`flex-row items-center gap-3 px-4 py-3 ${i > 0 ? "border-t border-border" : ""}`}
              >
                <Text className="flex-1 text-base text-muted-foreground">
                  {format.dateTime(calendarDate(point.localDate), {
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })}
                </Text>
                <Text className="text-base font-medium text-foreground">{setOf(point)}</Text>
                {point.bestE1rmKg !== null && point.bestLoadKg > 0 && (
                  <Text className="min-w-20 text-right text-base font-semibold text-pr">
                    {words.load(point.bestE1rmKg)}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      </SheetBody>
    </Sheet>
  );
}
