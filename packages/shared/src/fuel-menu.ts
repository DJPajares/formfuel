/**
 * Pure modular meal-planning ("Fuel Menu") and Form + Fuel momentum rules (PRD §12.4).
 * All functions are pure and framework-free; dates are local calendar dates ("YYYY-MM-DD").
 */

import { type FoodEntryRecord, roundGrams } from "./food";
import type { NutritionCheckInRecord, NutritionLevel } from "./food-logging";
import { uuidv7 } from "./ids";
import type { DayType, NutritionMacros } from "./nutrition";

/** Everyday meal slots plus training-day workout-paired fuel slots. */
export const MEAL_SLOTS = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "pre_workout",
  "post_workout",
] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

/** Which day types a Fuel Menu option applies to. */
export const MEAL_DAY_TYPES = ["any", "training", "rest"] as const;
export type MealDayType = (typeof MEAL_DAY_TYPES)[number];

/** Who added the Fuel Menu item (collaborative coach + client menu). */
export const MEAL_ADDED_BY = ["coach", "client"] as const;
export type MealAddedBy = (typeof MEAL_ADDED_BY)[number];

/** Shared validation limits for Fuel Menu items. */
export const FUEL_MENU_LIMITS = {
  nameMaxLength: 80,
  prepNoteMaxLength: 200,
  recipeUrlMaxLength: 500,
  maxItemsPerCoach: 60,
} as const;

/** A single modular meal option in a client's Fuel Menu, synced offline like FoodEntry. */
export interface FuelMenuItemRecord extends NutritionMacros {
  id: string;
  slot: MealSlot;
  dayType: MealDayType;
  addedBy: MealAddedBy;
  name: string;
  prepNote: string | null;
  recipeUrl: string | null;
  position: number;
  updatedAt: string;
  deletedAt: string | null;
}

/** Input fields when creating or editing a Fuel Menu item. */
export interface FuelMenuItemInput extends NutritionMacros {
  slot: MealSlot;
  dayType: MealDayType;
  name: string;
  prepNote?: string | null | undefined;
  recipeUrl?: string | null | undefined;
}

const TRAINING_SLOT_ORDER: readonly MealSlot[] = [
  "pre_workout",
  "breakfast",
  "lunch",
  "post_workout",
  "dinner",
  "snack",
];

const REST_SLOT_ORDER: readonly MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];

/** Ordered slots surfaced on a given day type (pre/post-workout appear on training days). */
export function activeSlotsForDay(dayType: DayType): readonly MealSlot[] {
  return dayType === "training" ? TRAINING_SLOT_ORDER : REST_SLOT_ORDER;
}

/** Live Fuel Menu items matching a slot and day type, ordered by position then id. */
export function itemsForSlot(
  items: readonly FuelMenuItemRecord[],
  slot: MealSlot,
  dayType: DayType,
): FuelMenuItemRecord[] {
  return items
    .filter(
      (item) =>
        item.deletedAt === null &&
        item.slot === slot &&
        (item.dayType === "any" || item.dayType === dayType),
    )
    .toSorted((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

/**
 * Picks the most relevant next meal slot right now based on local hour and training state.
 * Falls back gracefully to everyday slots when workout-paired slots have no items.
 */
export function currentSlotForHour(input: {
  hour: number;
  dayType: DayType;
  workoutDone: boolean;
  hasPreWorkoutItems: boolean;
  hasPostWorkoutItems: boolean;
}): MealSlot {
  const { hour, dayType, workoutDone, hasPreWorkoutItems, hasPostWorkoutItems } = input;
  if (dayType === "training") {
    if (workoutDone && hasPostWorkoutItems) return "post_workout";
    if (!workoutDone && hasPreWorkoutItems && hour >= 5 && hour <= 20) {
      // Surface pre-workout fuel ahead of training when the user hasn't finished yet.
      if (hour >= 10 && hour < 12) return "pre_workout";
      if (hour >= 15 && hour < 18) return "pre_workout";
    }
  }
  if (hour >= 4 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 15 && hour < 18) return "snack";
  return "dinner";
}

/**
 * Scores how well a meal fits the client's remaining daily calorie and protein budget.
 * Higher is better: prefers options within remaining kcal (+100 kcal grace) that cover more
 * remaining protein without overshooting calories.
 */
function fitScore(item: FuelMenuItemRecord, remaining: NutritionMacros): number {
  const kcalRoom = Math.max(0, remaining.kcal);
  const proteinRoom = Math.max(0, remaining.proteinG);
  const overKcal = Math.max(0, item.kcal - (kcalRoom + 100));
  const fitsBudget = overKcal === 0 ? 1000 : -overKcal * 2;
  const proteinCoverage =
    proteinRoom > 0
      ? Math.min(item.proteinG, proteinRoom) / proteinRoom
      : item.proteinG > 0
        ? 0.5
        : 0;
  // Prefer closer kcal match when remaining calories are positive.
  const kcalCloseness =
    kcalRoom > 0 ? 1 - Math.min(1, Math.abs(kcalRoom - item.kcal) / Math.max(kcalRoom, 400)) : 0;
  return fitsBudget + proteinCoverage * 200 + kcalCloseness * 50;
}

/**
 * Returns the best-fit meal from `candidates` for the remaining macros.
 * When `remaining` is null (no target set or check-in level), returns the first candidate.
 */
export function pickBestFitMeal(
  candidates: readonly FuelMenuItemRecord[],
  remaining: NutritionMacros | null,
  excludeIds: readonly string[] = [],
): FuelMenuItemRecord | null {
  if (candidates.length === 0) return null;
  const excluded = new Set(excludeIds);
  const pool = candidates.filter((item) => !excluded.has(item.id));
  const list = pool.length > 0 ? pool : candidates;
  if (!remaining) return list[0] ?? null;

  let best = list[0]!;
  let bestScore = fitScore(best, remaining);
  for (let i = 1; i < list.length; i += 1) {
    const candidate = list[i]!;
    const score = fitScore(candidate, remaining);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/**
 * True when a meal fits comfortably inside the remaining calorie budget (+100 kcal grace)
 * and meaningfully contributes protein (at least 15 g) when protein is still needed.
 */
export function isGoodFitForRemaining(
  item: FuelMenuItemRecord,
  remaining: NutritionMacros | null,
): boolean {
  if (!remaining || remaining.kcal <= 0) return false;
  if (item.kcal > remaining.kcal + 100) return false;
  if (remaining.proteinG >= 15 && item.proteinG < 15) return false;
  return true;
}

/**
 * Picks the next option when the user taps Shuffle / Swap in a slot.
 * Always advances away from `currentId` when 2 or more candidates exist.
 */
export function nextShuffleMeal(
  candidates: readonly FuelMenuItemRecord[],
  currentId: string | null,
  remaining: NutritionMacros | null,
): FuelMenuItemRecord | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0] ?? null;

  // Order candidates by fit when targets exist, otherwise preserve menu order.
  const ordered = remaining
    ? [...candidates].toSorted((a, b) => fitScore(b, remaining) - fitScore(a, remaining))
    : [...candidates];

  const currentIndex = currentId ? ordered.findIndex((item) => item.id === currentId) : -1;
  return ordered[(currentIndex + 1) % ordered.length] ?? ordered[0] ?? null;
}

/**
 * Turns a Fuel Menu item into an immutable FoodEntry snapshot on `localDate` (PRD §12.4).
 * Editing or deleting the Fuel Menu item later never changes logged history.
 */
export function entryFromFuelMenuItem(
  item: FuelMenuItemRecord,
  localDate: string,
  now: Date,
  id: string = uuidv7(now.getTime()),
): FoodEntryRecord {
  return {
    id,
    localDate,
    name: item.name,
    kcal: Math.round(item.kcal),
    proteinG: roundGrams(item.proteinG),
    carbsG: roundGrams(item.carbsG),
    fatG: roundGrams(item.fatG),
    updatedAt: now.toISOString(),
    deletedAt: null,
  };
}

/** Validates an optional recipe URL: allows only http(s) URLs with no control chars or userinfo. */
export function isSafeRecipeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > FUEL_MENU_LIMITS.recipeUrlMaxLength) return false;
  // Reject ASCII control characters and whitespace.
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return false;
  }
  const match = /^https?:\/\/([^/?#]+)(?:[/?#].*)?$/i.exec(trimmed);
  if (!match) return false;
  const authority = match[1]!;
  // Reject embedded credentials (userinfo@host) and bracketed/empty hosts.
  if (authority.includes("@") || authority.includes("[") || authority.includes("]")) return false;
  return /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(authority) && !authority.startsWith(".");
}

/** Cleans optional Fuel Menu text fields before storage. */
export function cleanFuelMenuText(
  value: string | null | undefined,
  maxLength: number,
): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

/** Summary state for the Twin-Ring Form + Fuel visual and momentum badges (PRD §12.4). */
export interface FormFuelDaySummary {
  /** 0..1 fill for the outer Fuel ring. */
  fuelProgress: number;
  /** 0..1 fill for the inner Form ring (1 on rest day recovery or completed training day). */
  formProgress: number;
  /** True when the client hit their protein goal (within 90%) or marked proteinHit on check-in. */
  proteinHit: boolean;
  /** True when today's fuel goal is met (calm, non-punitive). */
  fuelHit: boolean;
  /** True when both Form (training or rest recovery) and Fuel are met for the day. */
  fullFormFuelDay: boolean;
  /** True when kcal exceeded target (used for a calm amber tone, never alarmist red). */
  overKcal: boolean;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

/**
 * Computes today's Form + Fuel ring progress and calm momentum flags.
 * Works across all 4 nutrition tracking levels (PRD §12.3, §12.4).
 */
export function computeFormFuelDay(input: {
  dayType: DayType;
  workoutDone: boolean;
  totals: NutritionMacros;
  target: NutritionMacros | null;
  level: NutritionLevel;
  checkIn: NutritionCheckInRecord | null;
}): FormFuelDaySummary {
  const { dayType, workoutDone, totals, target, level, checkIn } = input;
  const formProgress = dayType === "rest" ? 1 : workoutDone ? 1 : 0;

  if (level === "check_in") {
    const answered = checkIn !== null && (checkIn.result !== null || checkIn.proteinHit !== null);
    const proteinHit = checkIn?.proteinHit === true;
    const fuelHit = checkIn?.result === "on_plan" || proteinHit;
    const fuelProgress = fuelHit ? 1 : answered ? 0.6 : 0;
    return {
      fuelProgress,
      formProgress,
      proteinHit,
      fuelHit,
      fullFormFuelDay: fuelHit && formProgress === 1,
      overKcal: checkIn?.result === "over",
    };
  }

  const overKcal = target !== null && target.kcal > 0 && totals.kcal > target.kcal;
  const proteinRatio = target && target.proteinG > 0 ? totals.proteinG / target.proteinG : null;
  const kcalRatio = target && target.kcal > 0 ? totals.kcal / target.kcal : null;

  // Protein is the primary strength-coaching lever; celebrate hitting >= 90% of protein target.
  const proteinHit = proteinRatio !== null && proteinRatio >= 0.9;
  const kcalInRange = kcalRatio !== null && kcalRatio >= 0.8 && kcalRatio <= 1.15;
  const fuelHit = proteinHit || (proteinRatio === null && kcalInRange);

  // Outer Fuel ring tracks calories when target exists, falling back to protein or any logged meal.
  const fuelProgress =
    kcalRatio !== null
      ? clamp01(kcalRatio)
      : proteinRatio !== null
        ? clamp01(proteinRatio)
        : totals.kcal > 0 || totals.proteinG > 0
          ? 0.5
          : 0;

  return {
    fuelProgress,
    formProgress,
    proteinHit,
    fuelHit,
    fullFormFuelDay: fuelHit && formProgress === 1,
    overKcal,
  };
}
