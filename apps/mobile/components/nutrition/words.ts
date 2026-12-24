import { handsFromMacros, type NutritionLevel, type NutritionMacros } from "@formfuel/shared";
import { useFormatter, useTranslations } from "use-intl";

/** How calories, grams and an entry's macros read. */
export function useFoodWords(level: NutritionLevel) {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  const format = useFormatter();
  const kcal = (value: number) =>
    tUnits("kcal", { value: format.number(value, { maximumFractionDigits: 0 }) });
  const grams = (value: number) =>
    tUnits("g", { value: format.number(value, { maximumFractionDigits: 1 }) });
  return {
    kcal,
    grams,
    number: (value: number) => format.number(value, { maximumFractionDigits: 1 }),
    /** What the tracking level shows of a meal (PRD §12.3). */
    macros: (macros: NutritionMacros) =>
      level === "portions"
        ? t("handsLine", handsFromMacros(macros))
        : level === "full"
          ? t("entryMacros", {
              protein: grams(macros.proteinG),
              carbs: grams(macros.carbsG),
              fat: grams(macros.fatG),
            })
          : t("proteinOnly", { protein: grams(macros.proteinG) }),
  };
}
