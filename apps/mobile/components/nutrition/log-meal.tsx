import {
  type CatalogFood,
  type CatalogFoodId,
  FOOD_CATALOG,
  FOOD_CATEGORIES,
  type FoodInput,
  HAND_PORTION_MAX,
  HAND_PORTIONS,
  type HandPortion,
  macrosFromHands,
  NO_HANDS,
  type NutritionLevel,
  scaleMacros,
  SERVING_MULTIPLIERS,
} from "@formfuel/shared";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { Keyboard, View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "../button";
import { Choices, Segments } from "../choices";
import { SearchField } from "../search-field";
import { SheetBody, SheetFooter } from "../sheet";
import { EntryForm } from "./entry-form";
import { MealRow } from "./food-list";
import { useFoodWords } from "./words";
import { SpokenText } from "../spoken-text";

type Way = "foods" | "hands" | "numbers";
const SERVINGS = { 0.5: "half", 1: "one", 1.5: "oneHalf", 2: "two" } as const;
type Multiplier = (typeof SERVING_MULTIPLIERS)[number];

type Props = {
  level: NutritionLevel;
  requireName?: boolean;
  busy?: boolean;
  onLog: (input: FoodInput) => void;
};

/**
 * Logs a meal (PRD §12.3): a food from the built-in list, a plate measured in hand portions, or
 * typed numbers.
 */
export function LogMeal({ level, requireName = false, busy = false, onLog }: Props) {
  const t = useTranslations("Nutrition");
  const [way, setWay] = useState<Way>(level === "portions" ? "hands" : "foods");
  return (
    <>
      <Segments
        tabs
        label={t("logMethod")}
        options={[
          { value: "foods", label: t("tabFoods") },
          { value: "hands", label: t("tabHands") },
          { value: "numbers", label: t("tabNumbers") },
        ]}
        value={way}
        onChange={setWay}
      />
      {way === "foods" && <Foods level={level} busy={busy} onLog={onLog} />}
      {way === "hands" && <Hands level={level} busy={busy} onLog={onLog} />}
      {way === "numbers" && !requireName && (
        <Text className="text-sm text-muted-foreground">{t("numbersDescription")}</Text>
      )}
      {way === "numbers" && (
        <EntryForm
          entry={null}
          level={level}
          requireName={requireName}
          busy={busy}
          onSave={onLog}
        />
      )}
    </>
  );
}

function Foods({ level, busy = false, onLog }: Props) {
  const t = useTranslations("Nutrition");
  const tFood = useTranslations("FoodCatalog");
  const words = useFoodWords(level);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<CatalogFood | null>(null);
  const [multiplier, setMultiplier] = useState<Multiplier>(1);

  const nameOf = (food: CatalogFood) => tFood(`items.${food.id as CatalogFoodId}.name`);
  const servingOf = (food: CatalogFood) => tFood(`items.${food.id as CatalogFoodId}.serving`);
  const needle = query.trim().toLocaleLowerCase();
  const matches = FOOD_CATALOG.filter((food) => nameOf(food).toLocaleLowerCase().includes(needle));
  const numbers = level !== "portions";
  const macros = picked && scaleMacros(picked, multiplier);

  const log = () => {
    if (!picked || !macros) return;
    const name = nameOf(picked);
    const count = t(`servingLabels.${SERVINGS[multiplier]}`);
    onLog({ ...macros, name: multiplier === 1 ? name : t("servingsOf", { serving: name, count }) });
  };

  return (
    <>
      <View className="flex-row">
        <SearchField
          label={t("foodSearchLabel")}
          placeholder={t("foodSearchPlaceholder")}
          value={query}
          onChange={setQuery}
        />
      </View>
      <SheetBody>
        {matches.length === 0 && (
          <Text className="py-6 text-center text-base text-muted-foreground">
            {t("foodNoMatch")}
          </Text>
        )}
        {FOOD_CATEGORIES.map((category) => {
          const foods = matches.filter((food) => food.category === category);
          if (foods.length === 0) return null;
          return (
            <View key={category} className="gap-2">
              <Text
                accessibilityRole="header"
                className="text-sm font-semibold text-muted-foreground"
              >
                {tFood(`category_${category}`)}
              </Text>
              <View className="overflow-hidden rounded-[20px] bg-card">
                {foods.map((food, i) => (
                  <MealRow
                    key={food.id}
                    place={i === 0 ? "first" : "next"}
                    label={[
                      nameOf(food),
                      servingOf(food),
                      ...(numbers ? [words.kcal(food.kcal)] : []),
                    ].join(", ")}
                    name={nameOf(food)}
                    detail={servingOf(food)}
                    selected={picked?.id === food.id}
                    onPress={() => {
                      // Makes room for the servings and the Log button.
                      Keyboard.dismiss();
                      setPicked(picked?.id === food.id ? null : food);
                      setMultiplier(1);
                    }}
                    end={
                      numbers && (
                        <Text className="text-sm text-muted-foreground">
                          {words.kcal(food.kcal)}
                        </Text>
                      )
                    }
                  />
                ))}
              </View>
            </View>
          );
        })}
      </SheetBody>
      <SheetFooter>
        {picked && macros && (
          <View className="gap-2">
            <View className="flex-row items-baseline justify-between gap-3">
              <Text numberOfLines={1} className="shrink text-sm font-medium text-foreground">
                {nameOf(picked)}
              </Text>
              {numbers && (
                <Text className="text-sm text-muted-foreground">
                  {t("kcalAndProtein", {
                    kcal: words.kcal(macros.kcal),
                    protein: words.grams(macros.proteinG),
                  })}
                </Text>
              )}
            </View>
            <Choices
              label={t("servingsLabel")}
              options={SERVING_MULTIPLIERS.map((value) => ({
                value,
                label: t(`servingLabels.${SERVINGS[value]}`),
              }))}
              value={multiplier}
              onChange={setMultiplier}
            />
          </View>
        )}
        <View className="flex-row">
          <Button
            large
            disabled={!picked || busy}
            label={
              !picked || !macros
                ? t("pickFoodFirst")
                : numbers
                  ? t("logFoodKcal", { name: nameOf(picked), kcal: words.kcal(macros.kcal) })
                  : t("logFood", { name: nameOf(picked) })
            }
            onPress={log}
          />
        </View>
      </SheetFooter>
    </>
  );
}

function Hands({ level, busy = false, onLog }: Props) {
  const t = useTranslations("Nutrition");
  const words = useFoodWords(level);
  const [counts, setCounts] = useState(NO_HANDS);
  const total = HAND_PORTIONS.reduce((sum, portion) => sum + counts[portion], 0);
  const macros = macrosFromHands(counts);
  const change = (portion: HandPortion, by: number) =>
    setCounts((all) => ({ ...all, [portion]: all[portion] + by }));
  return (
    <>
      <SheetBody>
        <Text className="text-sm text-muted-foreground">{t("handsIntro")}</Text>
        <View className="flex-row flex-wrap gap-3">
          {HAND_PORTIONS.map((portion) => {
            const name = t(`handName_${portion}`);
            const count = counts[portion];
            return (
              <View
                key={portion}
                className="w-[48%] grow justify-between gap-2 rounded-xl bg-card p-3"
              >
                <View>
                  <Text className="text-base font-medium text-foreground">{name}</Text>
                  <Text className="text-sm text-muted-foreground">{t(`handHint_${portion}`)}</Text>
                </View>
                <View className="flex-row items-center justify-between gap-2">
                  <IconButton
                    variant="outline"
                    icon={Minus}
                    label={t("handLess", { portion: name })}
                    disabled={count === 0}
                    onPress={() => change(portion, -1)}
                  />
                  <SpokenText
                    accessibilityLabel={`${name}: ${count}`}
                    className="text-2xl font-semibold text-foreground"
                  >
                    {words.number(count)}
                  </SpokenText>
                  <IconButton
                    variant="outline"
                    icon={Plus}
                    label={t("handMore", { portion: name })}
                    disabled={count === HAND_PORTION_MAX}
                    onPress={() => change(portion, 1)}
                  />
                </View>
              </View>
            );
          })}
        </View>
      </SheetBody>
      <SheetFooter>
        <Text className="text-sm text-muted-foreground">
          {level === "portions"
            ? t("handsEstimatePortions")
            : t("handsEstimate", {
                kcal: words.kcal(macros.kcal),
                protein: words.grams(macros.proteinG),
              })}
        </Text>
        <View className="flex-row">
          <Button
            large
            disabled={total === 0 || busy}
            label={total === 0 ? t("addHandsFirst") : t("handsCount", { count: total })}
            onPress={() => onLog({ name: t("handsMealName"), ...macros })}
          />
        </View>
      </SheetFooter>
    </>
  );
}
