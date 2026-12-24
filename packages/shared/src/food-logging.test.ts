import { describe, expect, it } from "vitest";
import { FOOD_CATALOG, FOOD_CATEGORIES } from "./food-catalog";
import {
  handsFromMacros,
  latestCheckInPerDate,
  macroFieldsFor,
  macrosFromHands,
  mealWindow,
  type NutritionCheckInRecord,
  type RecentFood,
  quickAddsFor,
  scaleMacros,
  suggestUsualMeals,
} from "./food-logging";

const recent = (name: string, localDate: string, hour: number, kcal = 500): RecentFood => ({
  name,
  localDate,
  hour,
  kcal,
  proteinG: 30,
  carbsG: 50,
  fatG: 15,
});

describe("macroFieldsFor", () => {
  it("asks for all macros only at the full level", () => {
    expect(macroFieldsFor("full")).toEqual(["proteinG", "carbsG", "fatG"]);
    expect(macroFieldsFor("calories_protein")).toEqual(["proteinG"]);
    expect(macroFieldsFor("portions")).toEqual(["proteinG"]);
  });
});

describe("hand portions", () => {
  it("adds up a plate", () => {
    expect(macrosFromHands({ palm: 2, cupped: 1, thumb: 1, fist: 2 })).toEqual({
      kcal: 510,
      proteinG: 55,
      carbsG: 39,
      fatG: 16,
    });
  });

  it("ignores negative counts and caps very large ones", () => {
    expect(macrosFromHands({ palm: -3, cupped: 0, thumb: 0, fist: 0 }).kcal).toBe(0);
    expect(macrosFromHands({ palm: 500, cupped: 0, thumb: 0, fist: 0 }).kcal).toBe(2400);
  });

  it("turns macros into hands to the nearest half", () => {
    expect(handsFromMacros({ kcal: 2200, proteinG: 150, carbsG: 230, fatG: 70 })).toEqual({
      palm: 6.5,
      cupped: 9,
      thumb: 6.5,
    });
  });
});

describe("scaleMacros", () => {
  it("scales and rounds as stored", () => {
    expect(scaleMacros({ kcal: 205, proteinG: 4.5, carbsG: 45, fatG: 0.5 }, 1.5)).toEqual({
      kcal: 308,
      proteinG: 6.8,
      carbsG: 67.5,
      fatG: 0.8,
    });
  });
});

describe("suggestUsualMeals", () => {
  it("suggests meals logged on two or more days in the same meal window", () => {
    const meals = suggestUsualMeals(
      [
        recent("Chicken rice", "2026-12-08", 12),
        recent("chicken rice ", "2026-12-10", 13, 620),
        recent("Chicken rice", "2026-12-09", 12),
        recent("Oats", "2026-12-09", 8),
        recent("Oats", "2026-12-10", 8),
        recent("Burger", "2026-12-11", 12),
      ],
      { hour: 12, today: "2026-12-12" },
    );
    expect(meals).toEqual([
      { name: "chicken rice", kcal: 620, proteinG: 30, carbsG: 50, fatG: 15, days: 3 },
    ]);
  });

  it("leaves out meals already logged today and sorts by days, then recency", () => {
    const meals = suggestUsualMeals(
      [
        recent("Oats", "2026-12-01", 7),
        recent("Oats", "2026-12-02", 7),
        recent("Eggs", "2026-12-03", 7),
        recent("Eggs", "2026-12-05", 7),
        recent("Eggs", "2026-12-06", 7),
        recent("Toast", "2026-12-07", 7),
        recent("Toast", "2026-12-08", 7),
        recent("Yogurt", "2026-12-07", 9),
        recent("Yogurt", "2026-12-08", 9),
        recent("Yogurt", "2026-12-12", 7),
      ],
      { hour: 8, today: "2026-12-12", limit: 3 },
    );
    expect(meals.map((meal) => meal.name)).toEqual(["Eggs", "Toast", "Oats"]);
  });

  it("skips copied batches and excluded generic names", () => {
    const meals = suggestUsualMeals(
      [
        { ...recent("Dinner pasta", "2026-12-09", 8), loggedAtMs: 1000 },
        { ...recent("Toast", "2026-12-09", 8), loggedAtMs: 1000 },
        { ...recent("Dinner pasta", "2026-12-10", 8), loggedAtMs: 2000 },
        { ...recent("Toast", "2026-12-10", 8), loggedAtMs: 2000 },
        recent("Meal by hand portions", "2026-12-09", 8),
        recent("Meal by hand portions", "2026-12-10", 8),
        { ...recent("Oats", "2026-12-09", 8), loggedAtMs: 3000 },
        { ...recent("Oats", "2026-12-10", 8), loggedAtMs: 4000 },
      ],
      { hour: 8, today: "2026-12-12", exclude: ["meal by hand portions"] },
    );
    expect(meals.map((meal) => meal.name)).toEqual(["Oats"]);
  });

  it("groups late-night meals with the evening", () => {
    expect(mealWindow(23)).toBe("evening");
    expect(mealWindow(2)).toBe("evening");
    expect(mealWindow(4)).toBe("morning");
    expect(mealWindow(15)).toBe("afternoon");
  });
});

const checkIn = (
  id: string,
  localDate: string,
  updatedAt: string,
  deletedAt: string | null = null,
): NutritionCheckInRecord => ({
  id,
  localDate,
  result: "on_plan",
  proteinHit: null,
  updatedAt,
  deletedAt,
});

describe("latestCheckInPerDate", () => {
  it("keeps the newest live check-in for each date", () => {
    const rows = latestCheckInPerDate([
      checkIn("a", "2026-12-11", "2026-12-11T10:00:00.000Z"),
      checkIn("b", "2026-12-11", "2026-12-11T12:00:00.000Z"),
      checkIn("c", "2026-12-10", "2026-12-10T10:00:00.000Z"),
      checkIn("d", "2026-12-10", "2026-12-10T11:00:00.000Z", "2026-12-10T11:00:00.000Z"),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["c", "b"]);
  });
});

describe("FOOD_CATALOG", () => {
  it("has unique ids, known categories and sane values", () => {
    expect(new Set(FOOD_CATALOG.map((item) => item.id)).size).toBe(FOOD_CATALOG.length);
    for (const item of FOOD_CATALOG) {
      expect(FOOD_CATEGORIES).toContain(item.category);
      expect(item.kcal).toBeGreaterThan(0);
      // Alcohol has calories of its own (7 per gram) that no macro accounts for.
      if (item.id === "beer" || item.id === "wine") continue;
      // Calories roughly match the macros (4/4/9), within 25% or 30 kcal.
      const fromMacros = item.proteinG * 4 + item.carbsG * 4 + item.fatG * 9;
      expect(Math.abs(fromMacros - item.kcal)).toBeLessThanOrEqual(Math.max(30, item.kcal * 0.25));
    }
  });
});

describe("quickAddsFor", () => {
  const macros = { kcal: 400, proteinG: 30, carbsG: 40, fatG: 10 };
  const oats = (day: number) => ({
    ...macros,
    name: "Oats",
    localDate: `2026-12-0${day}`,
    loggedAt: new Date(2026, 11, day, 8).toISOString(),
  });
  const ask = (logged: string[]) =>
    quickAddsFor({
      recent: [oats(1), oats(2)],
      entries: logged.map((name) => ({
        ...macros,
        id: "0193a8f0-6000-7000-8000-000000000001",
        name,
        localDate: "2026-12-03",
        updatedAt: "",
        deletedAt: null,
      })),
      picks: [
        { ...macros, id: "1", name: "oats " },
        { ...macros, id: "2", name: "Shake" },
      ],
      hour: 8,
      today: "2026-12-03",
      exclude: [],
    }).map((meal) => `${meal.source} ${meal.name}`);

  it("offers usual meals, then the coach's other picks, but nothing logged today", () => {
    expect(ask([])).toEqual(["usual Oats", "pick Shake"]);
    expect(ask(["Oats"])).toEqual(["pick Shake"]);
    expect(ask(["shake"])).toEqual(["usual Oats"]);
  });
});
