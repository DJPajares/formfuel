import { headlineOf, type LoadUnit, trendOf } from "@formfuel/shared";
import { useState } from "react";
import { View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate } from "../../lib/dates";
import type { ExerciseProgress } from "../../lib/progress";
import { Button } from "../button";
import { Grid } from "../grid";
import { useWords } from "../live/words";
import { GroupLabel } from "../page-title";
import { Press } from "../press";
import { Sheet, SheetBody } from "../sheet";
import { StatTile } from "../stat";
import { SUMMARY_CARD, TrendLine } from "../summary";
import { Text } from "../text";

/** How many bests show before "Show all". */
const FIRST_BESTS = 6;
/** The last sessions in the trend on a card. */
const TREND = 8;
const tabular = { fontVariant: ["tabular-nums" as const] };

/** The best of every exercise. Tap one for its recent sessions. */
export function PrWall({
  exercises,
  unit,
}: {
  exercises: readonly ExerciseProgress[];
  unit: LoadUnit;
}) {
  const t = useTranslations("Progress");
  const words = useWords(unit);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<ExerciseProgress | null>(null);
  const shown = all ? exercises : exercises.slice(0, FIRST_BESTS);
  return (
    <View className="gap-3">
      <View className="gap-0.5">
        <GroupLabel>{t("prWallHeading")}</GroupLabel>
        <Text className="mx-1 text-sm text-muted-foreground">
          {t(exercises.length > 0 ? "prWallSubtitle" : "prWallEmpty")}
        </Text>
      </View>
      {shown.length > 0 && (
        <Grid phone={2} tablet={3}>
          {shown.map((exercise) => {
            const value = {
              reps: t("repsOnlyValue", { reps: exercise.bestReps }),
              e1rm: words.load(exercise.bestE1rmKg ?? 0),
              load: t("loadRepsValue", {
                load: words.load(exercise.bestLoadKg),
                reps: exercise.bestLoadReps,
              }),
            }[headlineOf(exercise)];
            return (
              <Press
                key={exercise.exerciseId}
                accessibilityRole="button"
                onPress={() => setOpen(exercise)}
                className={`grow justify-between gap-3 active:opacity-80 ${SUMMARY_CARD}`}
              >
                <View>
                  <Text numberOfLines={2} className="text-sm text-muted-foreground">
                    {exercise.exerciseName}
                  </Text>
                  <Text
                    style={tabular}
                    className="text-2xl leading-8 font-bold tracking-tight text-card-foreground md:text-3xl md:leading-9"
                  >
                    {value}
                  </Text>
                </View>
                <TrendLine values={trendOf(exercise).slice(-TREND)} height={48} />
              </Press>
            );
          })}
        </Grid>
      )}
      {exercises.length > FIRST_BESTS && (
        <View className="flex-row justify-center">
          <Button
            small
            fit
            variant="secondary"
            expanded={all}
            label={all ? t("showFewer") : t("showAll", { count: exercises.length })}
            onPress={() => setAll(!all)}
          />
        </View>
      )}
      {open && <ExerciseSheet exercise={open} unit={unit} onClose={() => setOpen(null)} />}
    </View>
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
        <TrendLine values={trendOf(exercise)} height={96} />
        <Grid phone={2} tablet={3}>
          <StatTile label={t("exerciseDetailBestSet")} value={setOf(exercise)} />
          <StatTile
            best
            label={t("exerciseDetailBestE1rm")}
            value={exercise.bestE1rmKg === null ? t("emptyValue") : words.load(exercise.bestE1rmKg)}
          />
          <StatTile
            label={t("exerciseDetailBestReps")}
            value={t("repsOnlyValue", { reps: exercise.bestReps })}
          />
        </Grid>
        <GroupLabel>{t("exerciseDetailSessions")}</GroupLabel>
        <View className="px-1">
          {points.map((_point, i) => {
            // Newest first.
            const index = points.length - 1 - i;
            const point = points[index]!;
            return (
              <View
                key={index}
                accessible
                className={`flex-row items-center justify-between gap-3 py-2.5 ${i > 0 ? "border-t border-border" : ""}`}
              >
                <Text className="text-base text-muted-foreground">
                  {format.dateTime(calendarDate(point.localDate), {
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })}
                </Text>
                <Text style={tabular} className="text-base font-medium text-foreground">
                  {setOf(point)}
                </Text>
                {point.bestE1rmKg !== null && point.bestLoadKg > 0 && (
                  <Text style={tabular} className="text-base font-semibold text-pr">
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
