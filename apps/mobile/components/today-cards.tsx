import { addDays, type FoodEntryRecord, sumMacros, toDisplayLoad, weekOf } from "@formfuel/shared";
import { useRouter } from "expo-router";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import Trophy from "lucide-react-native/icons/trophy";
import { useState } from "react";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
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
  const colors = useColors();
  const router = useRouter();
  const { account } = useAccount();
  const { level, target } = day;
  const words = useFoodWords(level);
  const entries = useEntries(account.id, today);
  const eaten = sumMacros(entries);
  const [logging, setLogging] = useState(false);
  if (level === "check_in") return <CheckInCard clientId={account.id} today={today} />;

  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-5">
      <Press
        accessibilityRole="link"
        accessibilityHint={t("viewNutrition")}
        onPress={() => router.navigate("/nutrition")}
        className="gap-2 active:opacity-80"
      >
        <View className="flex-row items-center justify-between">
          <Text className="text-sm font-semibold text-muted-foreground">{t("fuelHeading")}</Text>
          <ChevronRight size={18} color={colors["muted-foreground"]} />
        </View>
        {level !== "portions" && (
          <>
            <View className="flex-row flex-wrap items-baseline gap-x-1.5">
              <Count
                value={eaten.kcal}
                format={words.kcal}
                className="text-2xl font-bold text-card-foreground"
              />
              {target && (
                <Text className="text-base text-muted-foreground">
                  {t("fuelOfTarget", { target: words.kcal(target.kcal) })}
                </Text>
              )}
              {target && target.kcal > 0 && (
                <Text
                  className={`ml-auto text-base font-semibold ${
                    eaten.kcal > target.kcal ? "text-warning" : "text-foreground"
                  }`}
                >
                  {format.number(eaten.kcal / target.kcal, {
                    style: "percent",
                    maximumFractionDigits: 0,
                  })}
                </Text>
              )}
            </View>
            {target && <Bar eaten={eaten.kcal} target={target.kcal} />}
          </>
        )}
        <Text className="text-base text-muted-foreground">
          {entries.length > 0 ? words.macros(eaten) : t("fuelEmpty")}
        </Text>
      </Press>
      <View className="flex-row">
        <Button
          variant="secondary"
          icon={Plus}
          label={tFood("logMeal")}
          onPress={() => setLogging(true)}
        />
      </View>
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

/** The newest personal record, for a month (PRD §11). */
export function RecordCard({
  record,
  today,
}: {
  record: ClientProgress["recentPr"];
  today: string;
}) {
  const t = useTranslations("Today");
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
        <Text className="text-sm font-semibold text-pr">
          {t(record.localDate >= weekOf(today).start ? "latestPrBadge" : "latestPrRecentBadge")}
        </Text>
        <Text className="text-base font-semibold text-card-foreground">{record.exerciseName}</Text>
        <Text className="text-base text-muted-foreground">
          {[
            kind === "load"
              ? words.load(value)
              : kind === "e1rm"
                ? t("latestPrE1rm", { load: words.load(value) })
                : loadKg > 0
                  ? t("latestPrSet", { load: words.load(loadKg), reps })
                  : t("latestPrReps", { reps }),
            gain,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
      <ChevronRight size={18} color={colors["muted-foreground"]} />
    </Press>
  );
}
