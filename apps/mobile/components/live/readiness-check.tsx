import { READINESS_SCALE } from "@formfuel/shared";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { useBeside } from "../breakpoints";
import { Button } from "../button";
import { Choices } from "../choices";

/**
 * How the person feels before training (PRD §16): one tap each for energy and soreness. It never
 * blocks the workout: sets can be logged while it shows.
 */
export function ReadinessCheck({
  energy,
  soreness,
  onPick,
  onSkip,
}: {
  energy: number | null;
  soreness: number | null;
  onPick: (field: "readinessEnergy" | "readinessSoreness", value: number) => void;
  onSkip: () => void;
}) {
  const t = useTranslations("Live");
  const beside = useBeside();
  const rows = [
    {
      field: "readinessEnergy",
      label: t("pulseEnergy"),
      hint: t("pulseEnergyHint"),
      value: energy,
    },
    {
      field: "readinessSoreness",
      label: t("pulseSoreness"),
      hint: t("pulseSorenessHint"),
      value: soreness,
    },
  ] as const;
  return (
    <View className="gap-3 rounded-2xl border border-border bg-surface p-3.5">
      <View className="flex-row items-center gap-2">
        <View className="flex-1 gap-1">
          <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
            {t("pulseTitle")}
          </Text>
          {/* On a phone the card stays short, so the first set is close. */}
          {beside && <Text className="text-sm text-muted-foreground">{t("pulseBody")}</Text>}
        </View>
        <Button fit variant="ghost" label={t("pulseSkip")} onPress={onSkip} />
      </View>
      <View className="gap-3 md:flex-row md:gap-6">
        {rows.map(({ field, label, hint, value }) => (
          <View key={field} className="gap-1.5 md:flex-1">
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
              <Text className="text-base font-medium text-foreground">{label}</Text>
              <Text className="text-sm text-muted-foreground">{hint}</Text>
            </View>
            <Choices
              strong
              label={`${label}, ${hint}`}
              options={READINESS_SCALE.map((score) => ({
                value: score,
                label: String(score),
                accessibilityLabel: t("pulseScore", { label, score }),
              }))}
              value={value}
              onChange={(score) => onPick(field, score)}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
