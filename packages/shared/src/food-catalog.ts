/**
 * A small built-in list of common foods with typical values for one everyday serving (PRD §12.3).
 * It is fixed, ships with the app and works offline: it is not a food database or a search
 * service. Values are rounded estimates from public nutrition tables; a logged food is copied into
 * the entry, so changing a value here never changes history. Names and serving labels live in the
 * web app's message catalog under `FoodCatalog.items.<id>`.
 */

import type { NutritionMacros } from "./nutrition";

export const FOOD_CATEGORIES = [
  "meals",
  "protein",
  "carbs",
  "fruitVeg",
  "dairy",
  "snacks",
  "drinks",
] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export interface CatalogFood extends NutritionMacros {
  id: string;
  category: FoodCategory;
}

const food = <const Id extends string>(
  id: Id,
  category: FoodCategory,
  kcal: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
) => ({ id, category, kcal, proteinG, carbsG, fatG }) as const;

export const FOOD_CATALOG = [
  food("chickenRicePlate", "meals", 600, 40, 70, 15),
  food("friedRice", "meals", 520, 15, 70, 18),
  food("noodleSoup", "meals", 450, 25, 60, 12),
  food("curryRice", "meals", 650, 22, 85, 24),
  food("chickenSalad", "meals", 400, 35, 15, 22),
  food("sandwich", "meals", 350, 25, 38, 10),
  food("burger", "meals", 540, 28, 40, 28),
  food("pizzaSlice", "meals", 285, 12, 36, 10),
  food("burrito", "meals", 700, 30, 85, 25),
  food("sushi", "meals", 300, 9, 55, 4),
  food("omelette", "meals", 300, 20, 2, 23),
  food("pancakes", "meals", 520, 10, 90, 14),
  food("friedChicken", "meals", 330, 22, 10, 22),
  food("fries", "meals", 365, 4, 48, 17),

  food("chickenBreast", "protein", 250, 46, 0, 5.5),
  food("chickenThigh", "protein", 210, 26, 0, 11),
  food("beefSteak", "protein", 310, 45, 0, 14),
  food("groundBeef", "protein", 250, 26, 0, 15),
  food("porkChop", "protein", 290, 41, 0, 13),
  food("salmon", "protein", 310, 33, 0, 19),
  food("whiteFish", "protein", 160, 35, 0, 1.5),
  food("tunaCan", "protein", 140, 31, 0, 1),
  food("shrimp", "protein", 100, 24, 0, 0.5),
  food("tofu", "protein", 215, 23, 4.5, 13),
  food("eggs", "protein", 145, 12.5, 1, 9.5),
  food("eggWhites", "protein", 70, 14, 1, 0),
  food("proteinShake", "protein", 120, 24, 3, 1.5),

  food("whiteRice", "carbs", 205, 4.5, 45, 0.5),
  food("brownRice", "carbs", 215, 5, 45, 2),
  food("pasta", "carbs", 220, 8, 43, 1.5),
  food("noodles", "carbs", 220, 7, 40, 3.5),
  food("bread", "carbs", 80, 3, 14, 1),
  food("oats", "carbs", 150, 5, 27, 2.5),
  food("potato", "carbs", 160, 4.5, 37, 0),
  food("sweetPotato", "carbs", 135, 3, 31, 0),
  food("tortilla", "carbs", 180, 5, 30, 4.5),
  food("cereal", "carbs", 150, 3, 33, 1),

  food("banana", "fruitVeg", 105, 1.5, 27, 0.5),
  food("apple", "fruitVeg", 95, 0.5, 25, 0.5),
  food("orange", "fruitVeg", 60, 1, 15, 0),
  food("berries", "fruitVeg", 85, 1, 21, 0.5),
  food("mango", "fruitVeg", 100, 1.5, 25, 0.5),
  food("mixedVeg", "fruitVeg", 80, 4, 15, 0.5),
  food("salad", "fruitVeg", 20, 1.5, 3.5, 0),
  food("avocado", "fruitVeg", 110, 1.5, 6, 10),

  food("greekYogurt", "dairy", 120, 20, 7, 1),
  food("milk", "dairy", 120, 8, 12, 5),
  food("cheese", "dairy", 80, 5, 0, 6.5),
  food("cottageCheese", "dairy", 90, 12, 5, 2.5),

  food("peanutButter", "snacks", 95, 3.5, 3.5, 8),
  food("nuts", "snacks", 175, 5, 6, 15),
  food("oliveOil", "snacks", 120, 0, 0, 13.5),
  food("butter", "snacks", 100, 0, 0, 11.5),
  food("darkChocolate", "snacks", 120, 1.5, 9, 8.5),
  food("proteinBar", "snacks", 210, 20, 22, 7),
  food("chips", "snacks", 160, 2, 15, 10),
  food("cookie", "snacks", 140, 1.5, 20, 6.5),
  food("iceCream", "snacks", 140, 2.5, 16, 7.5),

  food("latte", "drinks", 190, 13, 19, 7),
  food("blackCoffee", "drinks", 5, 0.5, 0, 0),
  food("milkTea", "drinks", 160, 3, 28, 4),
  food("softDrink", "drinks", 140, 0, 39, 0),
  food("juice", "drinks", 110, 1.5, 26, 0.5),
  food("beer", "drinks", 150, 1.5, 13, 0),
  food("wine", "drinks", 125, 0, 4, 0),
] as const satisfies readonly CatalogFood[];

export type CatalogFoodId = (typeof FOOD_CATALOG)[number]["id"];

/** A catalog food by id, or undefined. */
export function catalogFood(id: string): CatalogFood | undefined {
  return FOOD_CATALOG.find((item) => item.id === id);
}
