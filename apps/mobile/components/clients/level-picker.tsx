import { NUTRITION_LEVELS, type NutritionLevel } from "@formfuel/shared";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { useAccount } from "../../lib/account";
import { saveLevel } from "../../lib/client-nutrition";
import { FieldError } from "../field";
import { Part } from "../section";
import { SpokenText } from "../spoken-text";

/** How much detail the client tracks (PRD §12.3). In solo mode the words speak to the user. */
export function LevelPicker({
  clientId,
  self,
  level,
  onChange,
}: {
  clientId: string;
  self: boolean;
  level: NutritionLevel;
  onChange: (level: NutritionLevel) => void;
}) {
  const t = useTranslations("CoachNutrition");
  const { account } = useAccount();
  const [step, setStep] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const heading = t(self ? "levelHeadingSelf" : "levelHeading");

  async function choose(next: NutritionLevel) {
    if (next === level || step === "saving") return;
    onChange(next);
    setStep("saving");
    const saved = await saveLevel(account.id, clientId, next);
    if (!saved) onChange(level);
    setStep(saved ? "saved" : "failed");
  }

  return (
    <Part title={heading} body={t("levelHint")}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={heading}
        className="gap-2 md:flex-row md:flex-wrap"
      >
        {NUTRITION_LEVELS.map((option) => {
          const on = option === level;
          return (
            <Press
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => void choose(option)}
              className={`min-h-20 gap-1 rounded-xl border-2 bg-card px-4 py-3 active:opacity-80 md:grow md:basis-[45%] ${
                on ? "border-primary bg-primary/10" : "border-border"
              }`}
            >
              <Text className="text-base font-semibold text-foreground">
                {t(`level_${option}`)}
              </Text>
              <Text className="text-sm text-muted-foreground">{t(`levelDesc_${option}`)}</Text>
            </Press>
          );
        })}
      </View>
      {step === "failed" && <FieldError>{t("levelFailed")}</FieldError>}
      {step === "saved" && (
        <SpokenText urgent className="text-sm text-muted-foreground">
          {t(self ? "levelSavedSelf" : "levelSaved")}
        </SpokenText>
      )}
    </Part>
  );
}
