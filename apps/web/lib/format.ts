import { KG_PER_LB, toDisplayLoad, type LoadUnit } from "@formfuel/shared";
import type { createFormatter } from "next-intl";

// Display formatting for loads, energy and macros. Pass the formatter from `useFormatter()` or
// `getFormatter()`, so output follows the active locale. Loads arrive in stored kilograms and
// convert to the user's unit here, never before (PRD §5).

type Formatter = ReturnType<typeof createFormatter>;
/** `useTranslations("Units")` or `getTranslations("Units")`. */
type UnitsTranslator = (key: "kcal", values: { value: number }) => string;

const LOAD_UNIT = { kg: "kilogram", lb: "pound" } as const;

/** "62.5 kg" or "137 lb", rounded to the display step (0.5 kg, 1 lb). */
export function formatLoad(format: Formatter, loadKg: number, unit: LoadUnit): string {
  return format.number(toDisplayLoad(loadKg, unit), {
    style: "unit",
    unit: LOAD_UNIT[unit],
    maximumFractionDigits: 1,
  });
}

/** Volume, "8,450 kg" or "18,630 lb", in whole units. */
export function formatVolume(format: Formatter, volumeKg: number, unit: LoadUnit): string {
  const value = unit === "kg" ? volumeKg : volumeKg / KG_PER_LB;
  return format.number(Math.round(value), {
    style: "unit",
    unit: LOAD_UNIT[unit],
    maximumFractionDigits: 0,
  });
}

/** "12.5 g", at most one decimal, as macros are stored. */
export function formatGrams(format: Formatter, grams: number): string {
  return format.number(grams, { style: "unit", unit: "gram", maximumFractionDigits: 1 });
}

/** "1,850 kcal", rounded to whole kilocalories. Intl has no kilocalorie unit, so the catalog
 * holds the label. */
export function formatEnergy(t: UnitsTranslator, kcal: number): string {
  return t("kcal", { value: kcal });
}
