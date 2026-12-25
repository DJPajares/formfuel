import {
  FOOD_LIMITS,
  type FoodEntryRecord,
  type FoodFields,
  foodFields,
  type FoodInput,
  type FoodNumberField,
  macroFieldsFor,
  type NutritionLevel,
  parseFoodFields,
} from "@formfuel/shared";
import Star from "lucide-react-native/icons/star";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "../button";
import { Field, FieldError } from "../field";
import { SheetBody } from "../sheet";

const LABELS = {
  kcal: "kcalLabel",
  proteinG: "proteinLabel",
  carbsG: "carbsLabel",
  fatG: "fatLabel",
} as const;

/**
 * Types an entry's calories, the macros the tracking level asks for (blank is zero) and a name. A
 * macro the level hides keeps its value.
 */
export function EntryForm({
  entry,
  level,
  onSave,
  onDelete,
  onSaveFavorite,
}: {
  /** Null for a new entry. */
  entry: FoodEntryRecord | null;
  level: NutritionLevel;
  onSave: (input: FoodInput) => void;
  onDelete?: () => void;
  onSaveFavorite?: () => void;
}) {
  const t = useTranslations("Nutrition");
  const [fields, setFields] = useState(() => foodFields(entry));
  const [bad, setBad] = useState<ReadonlySet<FoodNumberField>>(new Set());
  const macros = macroFieldsFor(level);

  const submit = () => {
    const result = parseFoodFields(fields);
    if ("bad" in result) setBad(result.bad);
    else onSave(result.input);
  };
  const set = (field: keyof FoodFields) => (value: string) => {
    setFields((all) => ({ ...all, [field]: value }));
    setBad((all) => new Set([...all].filter((other) => other !== field)));
  };
  const number = (field: FoodNumberField) => (
    <Field
      key={field}
      label={t(LABELS[field])}
      invalid={bad.has(field)}
      value={fields[field]}
      onChangeText={set(field)}
      inputMode={field === "kcal" ? "numeric" : "decimal"}
      returnKeyType="done"
      onSubmitEditing={submit}
    />
  );
  return (
    <>
      <SheetBody>
        <View className="flex-row gap-3">
          {number("kcal")}
          {macros.length === 1 && macros.map(number)}
        </View>
        {macros.length > 1 && (
          <View className="flex-row items-end gap-3">{macros.map(number)}</View>
        )}
        {bad.has("kcal") && <FieldError>{t("kcalInvalid")}</FieldError>}
        {macros.some((macro) => bad.has(macro)) && <FieldError>{t("gramsInvalid")}</FieldError>}
        <View className="flex-row">
          <Field
            label={t("nameLabel")}
            placeholder={t("namePlaceholder")}
            maxLength={FOOD_LIMITS.nameMaxLength}
            value={fields.name}
            onChangeText={set("name")}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
        </View>
      </SheetBody>
      <View className="flex-row">
        <Button large label={t(entry ? "save" : "add")} onPress={submit} />
      </View>
      {onSaveFavorite && onDelete && (
        <View className="flex-row gap-2">
          <Button
            variant="outline"
            icon={Star}
            label={t("saveAsFavorite")}
            onPress={onSaveFavorite}
          />
          <Button variant="danger" icon={Trash2} label={t("delete")} onPress={onDelete} />
        </View>
      )}
    </>
  );
}
