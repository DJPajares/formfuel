/**
 * Pure food logging rules (PRD §12): totals, remaining against a target, copying a day and
 * turning entries into a favorite meal. Dates are local calendar dates ("YYYY-MM-DD"); FormFuel
 * stores no time zone. Macros are kept to one decimal, as the database stores them, and are never
 * "corrected" to match kcal.
 */

import { uuidv7 } from "./ids";
import type { NutritionMacros } from "./nutrition";

/** Input limits for one food entry or favorite meal, shared by the web form and the API. */
export const FOOD_LIMITS = {
  nameMaxLength: 80,
  kcalMax: 20000,
  gramsMax: 2000,
} as const;

/** A logged food entry as the device and the API exchange it. */
export interface FoodEntryRecord extends NutritionMacros {
  id: string;
  /** Local calendar date "YYYY-MM-DD". */
  localDate: string;
  name: string | null;
  /** ISO timestamp from the device clock; the latest wins on sync (PRD §20.1). */
  updatedAt: string;
  deletedAt: string | null;
}

/** A saved meal: one named set of totals, added to a day with one tap. */
export interface FavoriteMealRecord extends NutritionMacros {
  id: string;
  name: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** Rounds grams to one decimal, as stored, without float noise (0.1 + 0.2 becomes 0.3). */
export function roundGrams(grams: number): number {
  return Math.round(grams * 10) / 10;
}

/** Sums kcal and macros. Each value is summed in tenths, so totals are exact. */
export function sumMacros(entries: readonly NutritionMacros[]): NutritionMacros {
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  for (const entry of entries) {
    kcal += entry.kcal;
    protein += Math.round(entry.proteinG * 10);
    carbs += Math.round(entry.carbsG * 10);
    fat += Math.round(entry.fatG * 10);
  }
  return { kcal, proteinG: protein / 10, carbsG: carbs / 10, fatG: fat / 10 };
}

/** Target minus eaten. Negative means over the target; it is not clamped. */
export function remainingMacros(target: NutritionMacros, eaten: NutritionMacros): NutritionMacros {
  return {
    kcal: target.kcal - eaten.kcal,
    proteinG: roundGrams(target.proteinG - eaten.proteinG),
    carbsG: roundGrams(target.carbsG - eaten.carbsG),
    fatG: roundGrams(target.fatG - eaten.fatG),
  };
}

/** The local calendar date before `localDate`, by calendar arithmetic only (no time zone). */
export function previousLocalDate(localDate: string): string {
  const [y, m, d] = localDate.split("-").map(Number);
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) - 1));
  return date.toISOString().slice(0, 10);
}

/** Entries that count: not deleted. */
export function liveEntries<T extends { deletedAt: string | null }>(entries: readonly T[]): T[] {
  return entries.filter((entry) => entry.deletedAt === null);
}

/**
 * Copies every live entry to `localDate` as new entries with new ids and the same name, kcal
 * and macros, so the copied day's totals equal the source day's exactly (PRD §12.2).
 */
export function copyEntriesToDate(
  entries: readonly FoodEntryRecord[],
  localDate: string,
  now: Date,
  newId: () => string = () => uuidv7(now.getTime()),
): FoodEntryRecord[] {
  const updatedAt = now.toISOString();
  return liveEntries(entries).map((entry) => ({
    id: newId(),
    localDate,
    name: entry.name,
    kcal: entry.kcal,
    proteinG: entry.proteinG,
    carbsG: entry.carbsG,
    fatG: entry.fatG,
    updatedAt,
    deletedAt: null,
  }));
}

/** A favorite meal from one or more entries: their exact totals under one name. */
export function favoriteFromEntries(
  name: string,
  entries: readonly NutritionMacros[],
  now: Date,
  id: string = uuidv7(now.getTime()),
): FavoriteMealRecord {
  return {
    id,
    name: name.trim(),
    ...sumMacros(entries),
    updatedAt: now.toISOString(),
    deletedAt: null,
  };
}

/** A new entry on `localDate` from a favorite meal. */
export function entryFromFavorite(
  favorite: FavoriteMealRecord,
  localDate: string,
  now: Date,
  id: string = uuidv7(now.getTime()),
): FoodEntryRecord {
  return {
    id,
    localDate,
    name: favorite.name,
    kcal: favorite.kcal,
    proteinG: favorite.proteinG,
    carbsG: favorite.carbsG,
    fatG: favorite.fatG,
    updatedAt: now.toISOString(),
    deletedAt: null,
  };
}

/**
 * Last-write-wins (PRD §20.1): whether an incoming change replaces the stored one. Equal
 * timestamps keep what is stored, so replaying the same change is a no-op.
 */
export function incomingWins(stored: { updatedAt: string } | null, incomingUpdatedAt: string) {
  if (!stored) return true;
  return Date.parse(incomingUpdatedAt) > Date.parse(stored.updatedAt);
}

/** What a person logs: a name, if they gave one, with kcal and macros. */
export interface FoodInput extends NutritionMacros {
  name: string | null;
}

/** An entry form's fields as typed. */
export type FoodFields = Record<"name" | "kcal" | "proteinG" | "carbsG" | "fatG", string>;
export type FoodNumberField = Exclude<keyof FoodFields, "name">;

/** The form for an entry, or an empty one. */
export const foodFields = (entry: FoodInput | null): FoodFields => ({
  name: entry?.name ?? "",
  kcal: entry ? String(entry.kcal) : "",
  proteinG: entry ? String(entry.proteinG) : "",
  carbsG: entry ? String(entry.carbsG) : "",
  fatG: entry ? String(entry.fatG) : "",
});

/**
 * A typed number; blank is `blank`, anything unreadable is null. Grams take a comma as the decimal
 * point ("12,5"); calories are whole, so a comma there groups thousands ("1,000").
 */
function readNumber(raw: string, comma: "decimal" | "thousands"): number | "blank" | null {
  const trimmed = raw.trim().replace(/,/g, comma === "decimal" ? "." : "");
  if (!trimmed) return "blank";
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/**
 * The typed entry, or the fields that can't be saved (kcal: whole, 0 to 20,000; grams: 0 to 2,000,
 * blank for zero).
 */
export function parseFoodFields(
  fields: FoodFields,
): { input: FoodInput } | { bad: Set<FoodNumberField> } {
  const bad = new Set<FoodNumberField>();
  const kcal = readNumber(fields.kcal, "thousands");
  if (
    typeof kcal !== "number" ||
    !Number.isInteger(kcal) ||
    kcal < 0 ||
    kcal > FOOD_LIMITS.kcalMax
  ) {
    bad.add("kcal");
  }
  const grams = (field: Exclude<FoodNumberField, "kcal">) => {
    const value = readNumber(fields[field], "decimal");
    const g = value === "blank" ? 0 : value;
    if (g === null || g < 0 || g > FOOD_LIMITS.gramsMax) bad.add(field);
    return g ?? 0;
  };
  const macros = {
    proteinG: grams("proteinG"),
    carbsG: grams("carbsG"),
    fatG: grams("fatG"),
  };
  if (bad.size > 0 || typeof kcal !== "number") return { bad };
  return { input: { name: fields.name.trim() || null, kcal, ...macros } };
}

/** An entry as stored: a trimmed name or none, whole kcal, grams to one decimal. */
export const cleanFood = (input: FoodInput): FoodInput => ({
  name: input.name?.trim() || null,
  kcal: Math.round(input.kcal),
  proteinG: roundGrams(input.proteinG),
  carbsG: roundGrams(input.carbsG),
  fatG: roundGrams(input.fatG),
});
