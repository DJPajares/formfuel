/**
 * Low-effort food logging rules (PRD §12.3): how much detail a client tracks, hand portions,
 * one-tap "usual" meals and the daily check-in. Pure functions; logged food is always stored as
 * kcal and macros, so totals, targets and the coach's views work the same at every level.
 */

import { type FoodEntryRecord, roundGrams, sumMacros } from "./food";
import { uuidv7Time } from "./ids";
import type { NutritionMacros } from "./nutrition";

/**
 * How much a client tracks, set by their coach (or by themselves in solo mode):
 * - `check_in`: one tap a day (under, on plan or over) and "hit protein?". No food log.
 * - `portions`: hand portions; totals are shown as hands, not numbers.
 * - `calories_protein`: calories and protein only (the default).
 * - `full`: calories, protein, carbs and fat.
 */
export const NUTRITION_LEVELS = ["check_in", "portions", "calories_protein", "full"] as const;
export type NutritionLevel = (typeof NUTRITION_LEVELS)[number];
export const DEFAULT_NUTRITION_LEVEL: NutritionLevel = "calories_protein";

/** The macro fields a client types at a level. Calories are always asked for. */
export function macroFieldsFor(level: NutritionLevel): readonly ("proteinG" | "carbsG" | "fatG")[] {
  return level === "full" ? ["proteinG", "carbsG", "fatG"] : ["proteinG"];
}

/** A day's check-in answer at the `check_in` level. */
export const CHECK_IN_RESULTS = ["under", "on_plan", "over"] as const;
export type CheckInResult = (typeof CHECK_IN_RESULTS)[number];

/** One day's check-in as the device and the API exchange it (synced like a food entry). */
export interface NutritionCheckInRecord {
  id: string;
  /** Local calendar date "YYYY-MM-DD". */
  localDate: string;
  /** Null until the client answers how the day went. */
  result: CheckInResult | null;
  /** True when the client says they hit their protein; null when not answered. */
  proteinHit: boolean | null;
  updatedAt: string;
  deletedAt: string | null;
}

/** The latest live check-in per date: two devices may each have made one for the same day. */
export function latestCheckInPerDate<T extends NutritionCheckInRecord>(rows: readonly T[]): T[] {
  const byDate = new Map<string, T>();
  for (const row of rows) {
    if (row.deletedAt !== null) continue;
    const current = byDate.get(row.localDate);
    if (!current || row.updatedAt > current.updatedAt) byDate.set(row.localDate, row);
  }
  return [...byDate.values()].toSorted((a, b) => a.localDate.localeCompare(b.localDate));
}

/**
 * Hand portions (a common coaching method): a palm of protein, a cupped hand of carbs, a thumb of
 * fats and a fist of vegetables. Each is an estimate for an average adult hand.
 */
export const HAND_PORTIONS = ["palm", "cupped", "thumb", "fist"] as const;
export type HandPortion = (typeof HAND_PORTIONS)[number];
export type HandCounts = Record<HandPortion, number>;

export const HAND_PORTION_MACROS: Record<HandPortion, NutritionMacros> = {
  palm: { kcal: 120, proteinG: 24, carbsG: 2, fatG: 2 },
  cupped: { kcal: 120, proteinG: 3, carbsG: 25, fatG: 1 },
  thumb: { kcal: 100, proteinG: 0, carbsG: 0, fatG: 11 },
  fist: { kcal: 25, proteinG: 2, carbsG: 5, fatG: 0 },
};

/** Most of one kind of portion logged at once. */
export const HAND_PORTION_MAX = 20;

export const NO_HANDS: HandCounts = { palm: 0, cupped: 0, thumb: 0, fist: 0 };

/** The estimated kcal and macros of a plate measured in hand portions. */
export function macrosFromHands(counts: HandCounts): NutritionMacros {
  return sumMacros(
    HAND_PORTIONS.flatMap((portion) => {
      const count = Math.max(0, Math.min(HAND_PORTION_MAX, Math.round(counts[portion])));
      return Array.from({ length: count }, () => HAND_PORTION_MACROS[portion]);
    }),
  );
}

const toHalf = (value: number) => Math.round(value * 2) / 2;

/**
 * Macros as hand portions, rounded to the nearest half: palms of protein, cupped hands of carbs
 * and thumbs of fat. Vegetables aren't recoverable from macros, so they aren't counted.
 */
export function handsFromMacros(
  macros: NutritionMacros,
): Record<Exclude<HandPortion, "fist">, number> {
  return {
    palm: toHalf(macros.proteinG / HAND_PORTION_MACROS.palm.proteinG),
    cupped: toHalf(macros.carbsG / HAND_PORTION_MACROS.cupped.carbsG),
    thumb: toHalf(macros.fatG / HAND_PORTION_MACROS.thumb.fatG),
  };
}

/** A serving size multiplier for a catalog food. */
export const SERVING_MULTIPLIERS = [0.5, 1, 1.5, 2] as const;

/** A food's macros for `multiplier` servings, rounded as stored. */
export function scaleMacros(macros: NutritionMacros, multiplier: number): NutritionMacros {
  return {
    kcal: Math.round(macros.kcal * multiplier),
    proteinG: roundGrams(macros.proteinG * multiplier),
    carbsG: roundGrams(macros.carbsG * multiplier),
    fatG: roundGrams(macros.fatG * multiplier),
  };
}

/** A named entry from the client's recent log, with the device's local hour it was logged at. */
export interface RecentFood extends NutritionMacros {
  name: string;
  localDate: string;
  /** 0 to 23, on the device's clock. */
  hour: number;
  /**
   * When it was logged, in epoch ms (from its UUIDv7 id). Entries sharing one were logged together
   * (copy yesterday, a whole saved day), so they don't say when that meal is usually eaten.
   */
  loggedAtMs?: number | null | undefined;
}

export interface UsualMeal extends NutritionMacros {
  name: string;
  /** How many different days it was logged at this time of day. */
  days: number;
}

/** Meal windows by local hour: breakfast, lunch, afternoon and evening (into the small hours). */
export function mealWindow(hour: number): "morning" | "midday" | "afternoon" | "evening" {
  if (hour >= 4 && hour < 11) return "morning";
  if (hour >= 11 && hour < 15) return "midday";
  if (hour >= 15 && hour < 18) return "afternoon";
  return "evening";
}

const nameKey = (name: string) => name.trim().toLocaleLowerCase();

/**
 * The client's usual meals for this time of day: named entries logged in the same meal window on
 * at least `minDays` different days, most days first, then most recent. Each uses the macros of
 * its latest log. Meals already logged today, entries logged together in one batch, and the
 * `exclude` names (generic ones, like a meal by hand portions) are left out.
 */
export function suggestUsualMeals(
  recent: readonly RecentFood[],
  input: {
    hour: number;
    today: string;
    limit?: number;
    minDays?: number;
    exclude?: readonly string[];
  },
): UsualMeal[] {
  const window = mealWindow(input.hour);
  const minDays = input.minDays ?? 2;
  const excluded = new Set((input.exclude ?? []).map(nameKey));
  const batchSizes = new Map<number, number>();
  for (const food of recent) {
    if (food.loggedAtMs == null) continue;
    batchSizes.set(food.loggedAtMs, (batchSizes.get(food.loggedAtMs) ?? 0) + 1);
  }
  const loggedToday = new Set(
    recent.filter((food) => food.localDate === input.today).map((food) => nameKey(food.name)),
  );
  const groups = new Map<string, { latest: RecentFood; dates: Set<string> }>();
  for (const food of recent) {
    const key = nameKey(food.name);
    if (!key || excluded.has(key) || food.localDate >= input.today) continue;
    if (mealWindow(food.hour) !== window) continue;
    if (food.loggedAtMs != null && (batchSizes.get(food.loggedAtMs) ?? 0) > 1) continue;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { latest: food, dates: new Set([food.localDate]) });
      continue;
    }
    group.dates.add(food.localDate);
    if (food.localDate >= group.latest.localDate) group.latest = food;
  }
  return [...groups.entries()]
    .filter(([key, group]) => group.dates.size >= minDays && !loggedToday.has(key))
    .toSorted(
      ([, a], [, b]) =>
        b.dates.size - a.dates.size || b.latest.localDate.localeCompare(a.latest.localDate),
    )
    .slice(0, input.limit ?? 3)
    .map(([, { latest, dates }]) => ({
      name: latest.name.trim(),
      kcal: latest.kcal,
      proteinG: latest.proteinG,
      carbsG: latest.carbsG,
      fatG: latest.fatG,
      days: dates.size,
    }));
}

/** A meal a coach picked for the client. */
export interface MealPick extends NutritionMacros {
  id: string;
  name: string;
}

/** A one-tap add: a usual meal from the client's own log, or one their coach picked. */
export interface QuickAdd extends NutritionMacros {
  key: string;
  name: string;
  source: "usual" | "pick";
}

/**
 * The client's usual meals for this time of day, then their coach's picks, leaving out what is
 * already logged today. `exclude` holds generic names, which never say what was eaten.
 */
export function quickAddsFor({
  recent,
  entries,
  picks,
  hour,
  today,
  exclude,
}: {
  /** Named entries from the last weeks, as the server sends them. */
  recent: readonly (NutritionMacros & { name: string; localDate: string; loggedAt: string })[];
  /** Today's entries on this device. */
  entries: readonly FoodEntryRecord[];
  picks: readonly MealPick[];
  hour: number;
  today: string;
  exclude: readonly string[];
}): QuickAdd[] {
  const logged = entries.flatMap((entry) =>
    entry.name === null
      ? []
      : [{ ...entry, name: entry.name, hour, loggedAtMs: uuidv7Time(entry.id) }],
  );
  const earlier = recent.map((food) => {
    const at = new Date(food.loggedAt);
    return { ...food, hour: at.getHours(), loggedAtMs: at.getTime() };
  });
  const usuals = suggestUsualMeals([...earlier, ...logged], { hour, today, exclude });
  const taken = new Set([...usuals, ...logged].map((meal) => nameKey(meal.name)));
  return [
    ...usuals.map((meal) => ({ ...meal, key: `usual:${meal.name}`, source: "usual" as const })),
    ...picks
      .filter((pick) => !taken.has(nameKey(pick.name)))
      .map((pick) => ({ ...pick, key: `pick:${pick.id}`, source: "pick" as const })),
  ];
}
