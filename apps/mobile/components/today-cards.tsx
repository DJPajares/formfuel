import {
  addDays,
  type FoodEntryRecord,
  macroFieldsFor,
  sumMacros,
  toDisplayLoad,
  weekOf,
} from "@formfuel/shared";
import { useRouter } from "expo-router";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { addFood, type NutritionDay, useEntries } from "../lib/food";
import type { ClientProgress } from "../lib/progress";
import { Button } from "./button";
import { useWords } from "./live/words";
import { CheckInCard } from "./nutrition/check-in-card";
import { FoodSheet } from "./nutrition/food-sheet";
import { LogMeal } from "./nutrition/log-meal";
import { useFoodWords } from "./nutrition/words";
import { Press } from "./press";
import { MeterBar, Ring, SUMMARY_CARD, TrendLine } from "./summary";
import { Text } from "./text";

/** What was eaten today and logging a meal, or the day's check-in at that level (PRD §12). */
export function FuelCard({
  day,
  today,
  onLogged,
}: {
  day: NutritionDay;
  today: string;
  onLogged: (entry: FoodEntryRecord) => void;
}) {
  const t = useTranslations("Today");
  const tFood = useTranslations("Nutrition");
  const format = useFormatter();
  const router = useRouter();
  const { account } = useAccount();
  const { level, target } = day;
  const words = useFoodWords(level);
  const entries = useEntries(account.id, today);
  const eaten = sumMacros(entries);
  const [logging, setLogging] = useState(false);
  if (level === "check_in") return <CheckInCard clientId={account.id} today={today} />;

  const left = target && target.kcal - eaten.kcal;
  const names = { proteinG: tFood("protein"), carbsG: tFood("carbs"), fatG: tFood("fat") };
  const whole = (value: number) => format.number(value, { maximumFractionDigits: 0 });
  return (
    <View className={`grow gap-3 ${SUMMARY_CARD}`}>
      <View className="-mt-1 -mr-1 flex-row items-center justify-between gap-2">
        <Press
          accessibilityRole="link"
          onPress={() => router.navigate("/nutrition")}
          className="min-h-11 shrink justify-center active:opacity-80"
        >
          <Text className="text-lg font-semibold tracking-tight text-card-foreground">
            {t("foodHeading")}
          </Text>
        </Press>
        <Button
          fit
          variant="secondary"
          icon={Plus}
          label={t("logShort")}
          accessibilityLabel={t("quickAdd")}
          onPress={() => setLogging(true)}
        />
      </View>
      {level === "portions" ? (
        <Text className="text-sm text-muted-foreground">
          {entries.length > 0 ? words.macros(eaten) : t("fuelEmpty")}
        </Text>
      ) : (
        <View className="flex-row items-center gap-5">
          <View accessible>
            <Ring
              value={target ? eaten.kcal / target.kcal : 0}
              tone={left !== null && left < 0 ? "warning" : "success"}
              label={whole(Math.abs(left ?? eaten.kcal))}
              under={t(left === null ? "kcalEaten" : left < 0 ? "kcalOver" : "kcalLeft")}
            />
          </View>
          <View className="flex-1 gap-2.5">
            {macroFieldsFor(level).map((macro) => (
              <MeterBar
                key={macro}
                tone="success"
                label={names[macro]}
                note={
                  target
                    ? tFood("eatenOfTarget", {
                        eaten: whole(eaten[macro]),
                        target: words.grams(target[macro]),
                      })
                    : words.grams(eaten[macro])
                }
                value={target ? eaten[macro] / target[macro] : 0}
              />
            ))}
            {target && (
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-sm text-muted-foreground"
              >
                {tFood("eatenOfTarget", {
                  eaten: whole(eaten.kcal),
                  target: words.kcal(target.kcal),
                })}
              </Text>
            )}
          </View>
        </View>
      )}
      {logging && (
        <FoodSheet
          title={tFood("logMealTitle")}
          description={tFood("logMealDescription")}
          onClose={() => setLogging(false)}
        >
          <LogMeal
            level={level}
            onLog={(input) => {
              setLogging(false);
              onLogged(addFood(account.id, today, input));
            }}
          />
        </FoodSheet>
      )}
    </View>
  );
}

const RECENT_DAYS = 30;
const TREND_POINTS = 8;

/** The newest personal record, for a month (PRD §11), and how that lift moved. */
export function RecordCard({
  progress,
  today,
}: {
  progress: ClientProgress | null;
  today: string;
}) {
  const t = useTranslations("Today");
  const tDigest = useTranslations("Digest");
  const router = useRouter();
  const unit = useAccount().me.data?.unitPreference ?? "kg";
  const words = useWords(unit);
  const record = progress?.recentPr;
  // A copy saved a while ago may hold one that is no longer recent.
  if (!record || record.localDate < addDays(today, -RECENT_DAYS)) return null;

  const { kind, loadKg, reps, value, exerciseId, exerciseName } = record;
  const more = value - record.previous;
  const gain =
    kind === "reps"
      ? Math.round(more) > 0 && t("bestUpReps", { delta: Math.round(more) })
      : toDisplayLoad(more, unit) > 0 && t("bestUp", { delta: words.load(more) });
  const measure = ({ reps: "bestReps", e1rm: "bestE1rmKg", load: "bestLoadKg" } as const)[kind];
  const trend = (
    progress.exercises.find((exercise) => exercise.exerciseId === exerciseId)?.points ?? []
  )
    .map((point) => point[measure])
    .filter((point) => point !== null)
    .slice(-TREND_POINTS);
  return (
    <Press
      accessibilityRole="link"
      onPress={() => router.navigate("/progress")}
      className={`flex-row items-center gap-5 active:opacity-80 ${SUMMARY_CARD}`}
    >
      <View className="flex-[1.3] gap-0.5">
        <Text className="text-sm text-muted-foreground">
          {t(record.localDate >= weekOf(today).start ? "newBest" : "recentBest", {
            exercise: exerciseName,
          })}
        </Text>
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-3xl font-bold tracking-tight text-card-foreground"
        >
          {kind !== "reps"
            ? words.load(value)
            : loadKg > 0
              ? tDigest("prDetailSet", { load: words.load(loadKg), reps })
              : tDigest("prDetailBodyweight", { reps })}
        </Text>
        {gain && <Text className="text-sm font-medium text-success">{gain}</Text>}
      </View>
      {trend.length > 1 && (
        <View className="flex-1">
          <TrendLine values={trend} />
        </View>
      )}
    </Press>
  );
}
