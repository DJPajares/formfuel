import {
  DAY_TYPES,
  type DayType,
  type FoodFields,
  foodFields,
  type FoodNumberField,
  type NutritionMacros,
  parseFoodFields,
} from "@formfuel/shared";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { type ClientNutrition, saveTargets } from "../../lib/client-nutrition";
import { Button } from "../button";
import { Field, FieldError } from "../field";
import { Part } from "../section";
import { SpokenText } from "../spoken-text";

const NUMBERS = ["kcal", "proteinG", "carbsG", "fatG"] as const satisfies FoodNumberField[];
const LABELS = {
  kcal: "kcalLabel",
  proteinG: "proteinLabel",
  carbsG: "carbsLabel",
  fatG: "fatLabel",
} as const;

type Fields = Record<DayType, FoodFields>;
const toFields = ({ training, rest }: Pick<ClientNutrition, DayType>): Fields => ({
  training: foodFields(training && { name: null, ...training }),
  rest: foodFields(rest && { name: null, ...rest }),
});

const blank = (fields: FoodFields) => NUMBERS.every((field) => !fields[field].trim());

/** Typed targets for one day type. Unlike an entry's, a blank macro isn't zero. */
function readTargets(fields: FoodFields): NutritionMacros | "blank" | ReadonlySet<FoodNumberField> {
  if (blank(fields)) return "blank";
  const result = parseFoodFields(fields);
  const bad = new Set("bad" in result ? result.bad : []);
  for (const field of NUMBERS) if (!fields[field].trim()) bad.add(field);
  if (bad.size > 0 || "bad" in result) return bad;
  const { kcal, proteinG, carbsG, fatG } = result.input;
  return { kcal, proteinG, carbsG, fatG };
}

/** The client's calories and macros for training days and for rest days (PRD §12.1). */
export function TargetForm({
  clientId,
  today,
  loaded,
}: {
  clientId: string;
  today: string;
  loaded: ClientNutrition;
}) {
  const t = useTranslations("CoachNutrition");
  const { account } = useAccount();
  const [fields, setFields] = useState(() => toFields(loaded));
  const [step, setStep] = useState<"idle" | "saving" | "saved" | "invalid" | "failed">("idle");
  const read = { training: readTargets(fields.training), rest: readTargets(fields.rest) };
  const badOf = (type: DayType): ReadonlySet<FoodNumberField> => {
    const side = read[type];
    return step === "invalid" && side instanceof Set ? side : new Set();
  };

  async function save() {
    const { training, rest } = read;
    if (
      training instanceof Set ||
      rest instanceof Set ||
      (training === "blank" && rest === "blank")
    ) {
      return setStep("invalid");
    }
    setStep("saving");
    const saved = await saveTargets(account.id, clientId, today, {
      ...(training === "blank" ? {} : { training: training as NutritionMacros }),
      ...(rest === "blank" ? {} : { rest: rest as NutritionMacros }),
    });
    if (!saved) return setStep("failed");
    setFields(toFields(saved));
    setStep("saved");
  }

  const input = (type: DayType, field: FoodNumberField) => (
    <Field
      key={field}
      label={t(LABELS[field])}
      accessibilityLabel={`${t(`${type}Title`)}, ${t(LABELS[field])}`}
      placeholder={t(field === "kcal" ? "kcalPlaceholder" : "gramsPlaceholder")}
      invalid={badOf(type).has(field)}
      editable={step !== "saving"}
      value={fields[type][field]}
      inputMode={field === "kcal" ? "numeric" : "decimal"}
      returnKeyType="done"
      onChangeText={(value) => {
        setStep((last) => (last === "invalid" ? last : "idle"));
        setFields((all) => ({ ...all, [type]: { ...all[type], [field]: value } }));
      }}
    />
  );

  return (
    <Part title={t("heading")} body={t("todayStatus", { dayType: t(`dayType_${loaded.dayType}`) })}>
      <View className="gap-4 md:flex-row">
        {DAY_TYPES.map((type) => (
          <View
            key={type}
            className="gap-3 rounded-xl border border-border bg-card p-4 md:flex-share"
          >
            <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
              {t(`${type}Title`)}
            </Text>
            <View className="flex-row">{input(type, "kcal")}</View>
            <View className="flex-row items-end gap-3">
              {NUMBERS.slice(1).map((field) => input(type, field))}
            </View>
          </View>
        ))}
      </View>
      {step === "invalid" && <FieldError>{t("invalidInput")}</FieldError>}
      {step === "failed" && <FieldError>{t("saveFailed")}</FieldError>}
      <View className="flex-row">
        <Button
          label={t(step === "saving" ? "saving" : "save")}
          disabled={step === "saving"}
          onPress={() => void save()}
        />
      </View>
      {step === "saved" && (
        <SpokenText urgent className="text-sm text-muted-foreground">
          {t("saved")}
        </SpokenText>
      )}
    </Part>
  );
}
