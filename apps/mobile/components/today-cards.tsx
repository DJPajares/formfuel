import { addDays, type FoodEntryRecord, sumMacros, toDisplayLoad, weekOf } from "@formfuel/shared";
import { useRouter } from "expo-router";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Flame from "lucide-react-native/icons/flame";
import Plus from "lucide-react-native/icons/plus";
import Trophy from "lucide-react-native/icons/trophy";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { Count } from "./motion";
import { Press } from "./press";
import { useAccount } from "../lib/account";
import { addFood, type NutritionDay, useEntries } from "../lib/food";
import type { ClientProgress } from "../lib/progress";
import { Button } from "./button";
import { useColors } from "./colors";
import { useWords } from "./live/words";
import { CheckInCard } from "./nutrition/check-in-card";
import { Bar } from "./nutrition/day-summary";
import { FoodSheet } from "./nutrition/food-sheet";
import { LogMeal } from "./nutrition/log-meal";
import { useFoodWords } from "./nutrition/words";
import { Pill } from "./pill";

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
  const colors = useColors();
  const router = useRouter();
  const { account } = useAccount();
  const { level, target } = day;
  const words = useFoodWords(level);
  const entries = useEntries(account.id, today);
  const eaten = sumMacros(entries);
  const [logging, setLogging] = useState(false);
  if (level === "check_in") return <CheckInCard clientId={account.id} today={today} />;

  const over = target !== null && eaten.kcal > target.kcal;
  const grams = (value: number) => ({ grams: words.grams(value) });
  return (
    <View className="grow justify-between gap-3 rounded-2xl border border-border bg-card p-5">
      <View className="flex-row items-center justify-between gap-2">
        <Press
          accessibilityRole="link"
          accessibilityHint={t("viewNutrition")}
          onPress={() => router.navigate("/nutrition")}
          className="min-h-11 shrink flex-row items-center gap-2 active:opacity-80"
        >
          <View className="size-7 items-center justify-center rounded-lg bg-success/15">
            <Flame size={16} color={colors.success} />
          </View>
          <Text className="shrink text-sm font-semibold tracking-wider text-muted-foreground uppercase">
            {t("fuelHeading")}
          </Text>
        </Press>
        <Button
          small
          round
          fit
          variant="soft"
          icon={Plus}
          label={t("quickAdd")}
          onPress={() => setLogging(true)}
        />
      </View>
      {level !== "portions" && (
        <View className="gap-2">
          <View className="flex-row items-baseline justify-between gap-2">
            <View className="shrink flex-row flex-wrap items-baseline gap-1.5">
              <Count
                value={eaten.kcal}
                format={words.kcal}
                className="text-xl font-bold text-card-foreground"
              />
              {target && (
                <Text className="text-sm font-medium text-muted-foreground">
                  {t("fuelOfTarget", { target: words.kcal(target.kcal) })}
                </Text>
              )}
            </View>
            {target ? (
              target.kcal > 0 && (
                <Text className={`text-sm font-semibold ${over ? "text-warning" : "text-success"}`}>
                  {t("fuelPercent", { percent: Math.round((eaten.kcal / target.kcal) * 100) })}
                </Text>
              )
            ) : (
              <Text className="text-sm text-muted-foreground">{t("fuelNoTarget")}</Text>
            )}
          </View>
          {target && <Bar eaten={eaten.kcal} target={target.kcal} />}
        </View>
      )}
      {entries.length === 0 ? (
        <Text className="text-sm text-muted-foreground">{t("fuelEmpty")}</Text>
      ) : level === "portions" ? (
        <Text className="text-sm text-muted-foreground">{words.macros(eaten)}</Text>
      ) : (
        <View className="flex-row flex-wrap gap-2">
          <Macro main label={t("macroP", grams(eaten.proteinG))} />
          {level === "full" && (
            <>
              <Macro label={t("macroC", grams(eaten.carbsG))} />
              <Macro label={t("macroF", grams(eaten.fatG))} />
            </>
          )}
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

function Macro({ label, main = false }: { label: string; main?: boolean }) {
  return (
    <View className="rounded-full bg-surface-raised px-2.5 py-0.5">
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className={`text-sm ${main ? "font-medium text-foreground" : "text-muted-foreground"}`}
      >
        {label}
      </Text>
    </View>
  );
}

const RECENT_DAYS = 30;

/** The newest personal record, for a month (PRD §11). */
export function RecordCard({
  record,
  today,
}: {
  record: ClientProgress["recentPr"];
  today: string;
}) {
  const t = useTranslations("Today");
  const tDigest = useTranslations("Digest");
  const colors = useColors();
  const router = useRouter();
  const unit = useAccount().me.data?.unitPreference ?? "kg";
  const words = useWords(unit);
  if (!record) return null;
  // A copy saved a while ago may hold one that is no longer recent.
  if (record.localDate < addDays(today, -RECENT_DAYS)) return null;

  const { kind, loadKg, reps, value } = record;
  const more = value - record.previous;
  const gain =
    kind === "reps"
      ? more > 0 && t("latestPrDeltaReps", { delta: more })
      : toDisplayLoad(more, unit) > 0 && t("latestPrDelta", { delta: words.load(more) });
  return (
    <Press
      accessibilityRole="link"
      accessibilityHint={t("viewProgress")}
      onPress={() => router.navigate("/progress")}
      className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-5 active:opacity-80"
    >
      <View className="size-11 items-center justify-center rounded-xl bg-pr/15">
        <Trophy size={20} color={colors.pr} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-sm font-semibold tracking-wider text-pr uppercase">
          {t(record.localDate >= weekOf(today).start ? "latestPrBadge" : "latestPrRecentBadge")}
        </Text>
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-base font-semibold text-card-foreground">
            {t("latestPrLine", {
              exercise: record.exerciseName,
              value:
                kind !== "reps"
                  ? words.load(value)
                  : loadKg > 0
                    ? tDigest("prDetailSet", { load: words.load(loadKg), reps })
                    : tDigest("prDetailBodyweight", { reps }),
            })}
          </Text>
          {gain && <Pill small tone="success" label={gain} />}
        </View>
      </View>
      <ArrowRight size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
    </Press>
  );
}
