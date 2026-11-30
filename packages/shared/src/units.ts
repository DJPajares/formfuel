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

/** Stepper increments in live mode: 2.5 kg or 5 lb, a common plate jump. */
export const LOAD_STEP: Record<LoadUnit, number> = { kg: 2.5, lb: 5 };

/**
 * One stepper tap on a load: moves the displayed value by a step (never below zero) and returns
 * the new load in kilograms. Works from the displayed value, so taps land on round numbers in the
 * user's unit.
 */
export function stepLoadKg(loadKg: number, unit: LoadUnit, direction: 1 | -1): number {
  const display = toDisplayLoad(loadKg, unit);
  return toStoredKg(Math.max(0, display + direction * LOAD_STEP[unit]), unit);
}
