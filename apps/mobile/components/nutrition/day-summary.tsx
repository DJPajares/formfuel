import {
  handsFromMacros,
  macroFieldsFor,
  type NutritionLevel,
  type NutritionMacros,
  remainingMacros,
  sumMacros,
} from "@formfuel/shared";
import { useWindowDimensions, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { NARROW_WIDTH } from "../breakpoints";
import { Count, Fill } from "../motion";
import { Ring, SUMMARY_CARD, type Tone } from "../summary";
import { Text } from "../text";
import { useFoodWords } from "./words";

const CARD = `gap-5 md:p-6 ${SUMMARY_CARD}`;
const RING = 84;
const tabular = { fontVariant: ["tabular-nums" as const] };

const shareOf = (eaten: number, target: number) =>
  target > 0 ? eaten / target : eaten > 0 ? 1 : 0;
const toneOf = (eaten: number, target: number): Tone => (eaten > target ? "warning" : "success");

/**
 * What is left of today's target (PRD §12.1): calories as one big number over a bar, and a ring for
 * each macro. Without a target it is what was eaten. Over the target the color turns amber and the
 * text says so.
 */
export function DaySummary({
  level,
  entries,
  target,
}: {
  level: NutritionLevel;
  entries: readonly NutritionMacros[];
  target: NutritionMacros | null;
}) {
  const t = useTranslations("Nutrition");
  const format = useFormatter();
  const words = useFoodWords(level);
  const narrow = useWindowDimensions().width < NARROW_WIDTH;
  const eaten = sumMacros(entries);
  if (level === "portions") return <Hands eaten={eaten} target={target} />;

  const left = target && remainingMacros(target, eaten);
  const whole = (value: number) => format.number(value, { maximumFractionDigits: 0 });
  const kcal = Math.abs(left ? left.kcal : eaten.kcal);
  // Room for its words beside it.
  const smaller = narrow || kcal >= 1000;
  const names = { proteinG: t("protein"), carbsG: t("carbs"), fatG: t("fat") };
  const counts = t(!left ? "kcalEatenToday" : left.kcal < 0 ? "kcalOverToday" : "kcalLeftToday");
  const ofTarget =
    target && t("eatenOfTarget", { eaten: whole(eaten.kcal), target: words.kcal(target.kcal) });
  const rings =
    target && left
      ? macroFieldsFor(level).map((macro) => ({
          key: macro,
          value: shareOf(eaten[macro], target[macro]),
          tone: toneOf(eaten[macro], target[macro]),
          amount: words.grams(Math.abs(left[macro])),
          label: t(left[macro] < 0 ? "macroOver" : "macroLeft", { macro: names[macro] }),
          note: t("eatenOfTarget", { eaten: whole(eaten[macro]), target: whole(target[macro]) }),
        }))
      : [];
  return (
    <View className={CARD}>
      <View className="gap-4">
        <View
          accessible
          accessibilityLabel={[`${whole(kcal)} ${counts}`, ofTarget].filter(Boolean).join(", ")}
          className="flex-row flex-wrap items-end justify-between gap-x-3 gap-y-2"
        >
          <Count
            key={left ? "left" : "eaten"}
            value={left ? left.kcal : eaten.kcal}
            format={(value) => whole(Math.abs(value))}
            className={`font-bold tracking-tighter text-card-foreground ${
              smaller ? "text-6xl leading-[54px]" : "text-7xl leading-[64px]"
            }`}
          />
          <View>
            <Text
              className={`text-lg leading-6 font-semibold text-card-foreground ${narrow ? "" : "text-right"}`}
            >
              {counts}
            </Text>
            {ofTarget && (
              <Text
                style={tabular}
                className={`text-sm text-muted-foreground ${narrow ? "" : "text-right"}`}
              >
                {ofTarget}
              </Text>
            )}
          </View>
        </View>
        {target && (
          <View accessible={false} className="h-3.5 overflow-hidden rounded-full bg-surface-raised">
            <Fill
              share={shareOf(eaten.kcal, target.kcal)}
              className={eaten.kcal > target.kcal ? "bg-warning" : "bg-success"}
            />
          </View>
        )}
      </View>
      {!target && (
        <View className="gap-1">
          <Text style={tabular} className="text-sm text-muted-foreground">
            {words.macros(eaten)}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("noTargetForTotals")}</Text>
        </View>
      )}
      {rings.length > 1 ? (
        <RingRow rings={rings} />
      ) : (
        rings.map(({ key, value, tone, amount, label, note }) => (
          <View key={key} accessible className="flex-row items-center gap-4">
            <Ring size={RING} value={value} tone={tone} label={amount} />
            <View className="flex-1">
              <Text className="text-base font-medium text-card-foreground">{label}</Text>
              <Text style={tabular} className="text-sm text-muted-foreground">
                {note}
              </Text>
            </View>
          </View>
        ))
      )}
    </View>
  );
}

/**
 * At the portions level (PRD §12.3): the day as palms, cupped hands and thumbs, estimated from the
 * logged macros, against the target turned into hands the same way.
 */
function Hands({ eaten, target }: { eaten: NutritionMacros; target: NutritionMacros | null }) {
  const t = useTranslations("Nutrition");
  const words = useFoodWords("portions");
  const hands = handsFromMacros(eaten);
  const goals = target && handsFromMacros(target);
  return (
    <View className={CARD}>
      <View className="gap-0.5">
        <Text
          accessibilityRole="header"
          className="text-lg font-semibold tracking-tight text-card-foreground"
        >
          {t("handsSection")}
        </Text>
        <Text className="text-sm text-muted-foreground">
          {t(goals ? "handsHint" : "handsHintNoTarget")}
        </Text>
      </View>
      <RingRow
        rings={(["palm", "cupped", "thumb"] as const).map((portion) => ({
          key: portion,
          value: goals ? shareOf(hands[portion], goals[portion]) : 0,
          tone: goals ? toneOf(hands[portion], goals[portion]) : ("success" as const),
          amount: words.number(hands[portion]),
          label: t(`hand_${portion}`),
          note: goals && t("ofGoal", { target: words.number(goals[portion]) }),
        }))}
      />
    </View>
  );
}

/** Three small rings in a row, each with what it counts written under it. */
function RingRow({
  rings,
}: {
  rings: {
    key: string;
    value: number;
    tone: Tone;
    amount: string;
    label: string;
    note: string | null;
  }[];
}) {
  return (
    <View className="flex-row gap-2">
      {rings.map(({ key, value, tone, amount, label, note }) => (
        <View key={key} accessible className="flex-1 items-center gap-2">
          <Ring size={RING} value={value} tone={tone} label={amount} />
          <View>
            <Text className="text-center text-sm font-medium text-card-foreground">{label}</Text>
            {note && (
              <Text style={tabular} className="text-center text-sm text-muted-foreground">
                {note}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}
