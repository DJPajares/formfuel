import {
  handsFromMacros,
  macroFieldsFor,
  type NutritionLevel,
  type NutritionMacros,
  remainingMacros,
  sumMacros,
} from "@formfuel/shared";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Count, Fill } from "../motion";
import { Section } from "../section";
import { useFoodWords } from "./words";

/**
 * What is left of today's target as simple bars (PRD §12.1), or what was eaten without one. Over
 * the target a bar turns amber and the text says so.
 */
export function DaySummary({
  heading,
  level,
  entries,
  target,
}: {
  heading: string;
  level: NutritionLevel;
  entries: readonly NutritionMacros[];
  target: NutritionMacros | null;
}) {
  const t = useTranslations("Nutrition");
  const words = useFoodWords(level);
  const eaten = sumMacros(entries);

  if (level === "portions") {
    const hands = handsFromMacros(eaten);
    const goals = target && handsFromMacros(target);
    return (
      <Section title={t("handsSection")} body={t(goals ? "handsHint" : "handsHintNoTarget")}>
        {(["palm", "cupped", "thumb"] as const).map((portion) => (
          <Line
            key={portion}
            label={t(`hand_${portion}`)}
            value={
              goals
                ? t("handsOf", {
                    eaten: words.number(hands[portion]),
                    target: words.number(goals[portion]),
                  })
                : words.number(hands[portion])
            }
            eaten={hands[portion]}
            target={goals?.[portion] ?? null}
          />
        ))}
      </Section>
    );
  }

  const left = target && remainingMacros(target, eaten);
  const leftText = (amount: number, format: (value: number) => string) =>
    t(amount >= 0 ? "amountLeft" : "amountOver", { value: format(Math.abs(amount)) });
  const names = { proteinG: t("protein"), carbsG: t("carbs"), fatG: t("fat") };
  return (
    <View className="gap-4 rounded-2xl border border-border bg-card p-5">
      <View className="gap-2">
        <Text accessibilityRole="header" className="text-sm font-semibold text-muted-foreground">
          {heading}
        </Text>
        <Count
          key={left ? "left" : "eaten"}
          value={left ? left.kcal : eaten.kcal}
          format={(kcal) => (left ? leftText(kcal, words.kcal) : words.kcal(kcal))}
          className="text-3xl font-bold text-card-foreground"
        />
        {target ? (
          <>
            <Bar large eaten={eaten.kcal} target={target.kcal} />
            <Text className="text-sm text-muted-foreground">
              {t("eatenOfTarget", {
                eaten: words.kcal(eaten.kcal),
                target: words.kcal(target.kcal),
              })}
            </Text>
          </>
        ) : (
          <>
            <Text className="text-sm text-muted-foreground">{words.macros(eaten)}</Text>
            <Text className="text-sm text-muted-foreground">{t("noTargetForTotals")}</Text>
          </>
        )}
      </View>
      {target &&
        left &&
        macroFieldsFor(level).map((macro) => (
          <Line
            key={macro}
            label={names[macro]}
            value={leftText(left[macro], words.grams)}
            detail={t("eatenOfTarget", {
              eaten: words.grams(eaten[macro]),
              target: words.grams(target[macro]),
            })}
            eaten={eaten[macro]}
            target={target[macro]}
          />
        ))}
    </View>
  );
}

function Line({
  label,
  value,
  detail,
  eaten,
  target,
}: {
  label: string;
  value: string;
  detail?: string;
  eaten: number;
  target: number | null;
}) {
  return (
    <View accessible className="gap-1.5">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text className="text-base font-medium text-card-foreground">{label}</Text>
        <Text className="text-base text-muted-foreground">{value}</Text>
      </View>
      {target !== null && <Bar eaten={eaten} target={target} />}
      {detail && <Text className="text-sm text-muted-foreground">{detail}</Text>}
    </View>
  );
}

/** Only a picture: the same numbers are written next to it. */
export function Bar({ eaten, target, large }: { eaten: number; target: number; large?: boolean }) {
  const share = target > 0 ? Math.min(1, eaten / target) : eaten > 0 ? 1 : 0;
  return (
    <View
      accessible={false}
      className={`overflow-hidden rounded-full bg-surface-raised ${large ? "h-3" : "h-2"}`}
    >
      <Fill share={share} className={eaten > target ? "bg-warning" : "bg-primary"} />
    </View>
  );
}
