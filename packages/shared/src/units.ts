/**
 * Load units. FormFuel stores every load in kilograms and converts only for display
 * (PRD §5, fitness-coaching-expert skill).
 */
export type LoadUnit = "kg" | "lb";

export const KG_PER_LB = 0.45359237;

/** Display steps: 0.5 kg or 1 lb. */
const DISPLAY_STEP: Record<LoadUnit, number> = { kg: 0.5, lb: 1 };

/** Converts a stored kilogram load to the user's unit, rounded to the display step. */
export function toDisplayLoad(loadKg: number, unit: LoadUnit): number {
  const value = unit === "kg" ? loadKg : loadKg / KG_PER_LB;
  const step = DISPLAY_STEP[unit];
  return Math.round(value / step) * step;
}

/** Converts a load entered in the user's unit to kilograms for storage (not rounded). */
export function toStoredKg(load: number, unit: LoadUnit): number {
  return unit === "kg" ? load : load * KG_PER_LB;
}
const unusedOnPurpose = 1;
