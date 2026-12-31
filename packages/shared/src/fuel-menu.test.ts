import { describe, expect, it } from "vitest";
import {
  activeSlotsForDay,
  computeFormFuelDay,
  currentSlotForHour,
  entryFromFuelMenuItem,
  type FuelMenuItemRecord,
  isGoodFitForRemaining,
  isSafeRecipeUrl,
  itemsForSlot,
  nextShuffleMeal,
  pickBestFitMeal,
} from "./fuel-menu";

const makeItem = (overrides: Partial<FuelMenuItemRecord> = {}): FuelMenuItemRecord => ({
  id: "01950000-0000-7000-8000-000000000001",
  slot: "lunch",
  dayType: "any",
  addedBy: "coach",
  name: "Chicken Rice + Extra Breast",
  kcal: 600,
  proteinG: 48,
  carbsG: 65,
  fatG: 14,
  prepNote: "Ask for skinless breast",
  recipeUrl: null,
  position: 0,
  updatedAt: "2026-12-31T08:00:00.000Z",
  deletedAt: null,
  ...overrides,
});

describe("activeSlotsForDay", () => {
  it("includes pre and post workout slots on training days", () => {
    expect(activeSlotsForDay("training")).toContain("pre_workout");
    expect(activeSlotsForDay("training")).toContain("post_workout");
  });

  it("omits workout-paired slots on rest days", () => {
    expect(activeSlotsForDay("rest")).toEqual(["breakfast", "lunch", "dinner", "snack"]);
  });
});

describe("itemsForSlot", () => {
  it("filters deleted items and respects training vs rest day tags", () => {
    const items = [
      makeItem({ id: "1", slot: "lunch", dayType: "any", position: 1 }),
      makeItem({ id: "2", slot: "lunch", dayType: "training", position: 0 }),
      makeItem({ id: "3", slot: "lunch", dayType: "rest", position: 0 }),
      makeItem({ id: "4", slot: "lunch", dayType: "any", deletedAt: "2026-12-31T09:00:00.000Z" }),
      makeItem({ id: "5", slot: "dinner", dayType: "any", position: 0 }),
    ];

    expect(itemsForSlot(items, "lunch", "training").map((i) => i.id)).toEqual(["2", "1"]);
    expect(itemsForSlot(items, "lunch", "rest").map((i) => i.id)).toEqual(["3", "1"]);
  });
});

describe("currentSlotForHour", () => {
  it("picks post_workout on training days after workout is done when items exist", () => {
    expect(
      currentSlotForHour({
        hour: 13,
        dayType: "training",
        workoutDone: true,
        hasPreWorkoutItems: true,
        hasPostWorkoutItems: true,
      }),
    ).toBe("post_workout");
  });

  it("falls back to meal window by hour on rest days", () => {
    expect(
      currentSlotForHour({
        hour: 8,
        dayType: "rest",
        workoutDone: false,
        hasPreWorkoutItems: true,
        hasPostWorkoutItems: true,
      }),
    ).toBe("breakfast");
    expect(
      currentSlotForHour({
        hour: 19,
        dayType: "rest",
        workoutDone: false,
        hasPreWorkoutItems: false,
        hasPostWorkoutItems: false,
      }),
    ).toBe("dinner");
  });
});

describe("pickBestFitMeal and nextShuffleMeal", () => {
  const heavy = makeItem({ id: "heavy", name: "Burrito", kcal: 850, proteinG: 30 });
  const lean = makeItem({ id: "lean", name: "Salmon Bowl", kcal: 520, proteinG: 46 });
  const light = makeItem({ id: "light", name: "Greek Yogurt", kcal: 240, proteinG: 24 });

  it("picks the option that fits remaining calories and maximizes protein", () => {
    const remaining = { kcal: 550, proteinG: 50, carbsG: 50, fatG: 15 };
    expect(pickBestFitMeal([heavy, lean, light], remaining)?.id).toBe("lean");
    expect(isGoodFitForRemaining(lean, remaining)).toBe(true);
    expect(isGoodFitForRemaining(heavy, remaining)).toBe(false);
  });

  it("cycles away from the current item on shuffle", () => {
    const remaining = { kcal: 550, proteinG: 50, carbsG: 50, fatG: 15 };
    const first = nextShuffleMeal([heavy, lean, light], null, remaining);
    expect(first?.id).toBe("lean");
    const second = nextShuffleMeal([heavy, lean, light], first!.id, remaining);
    expect(second?.id).not.toBe(first!.id);
    const third = nextShuffleMeal([heavy, lean, light], second!.id, remaining);
    expect(third?.id).not.toBe(second!.id);
  });
});

describe("entryFromFuelMenuItem", () => {
  it("copies meal values into an immutable FoodEntry snapshot", () => {
    const item = makeItem({
      name: "Overnight Oats",
      kcal: 420,
      proteinG: 32.55,
      carbsG: 52,
      fatG: 9,
    });
    const now = new Date("2026-12-31T08:30:00.000Z");
    const entry = entryFromFuelMenuItem(
      item,
      "2026-12-31",
      now,
      "01950000-0000-7000-8000-000000000099",
    );
    expect(entry).toEqual({
      id: "01950000-0000-7000-8000-000000000099",
      localDate: "2026-12-31",
      name: "Overnight Oats",
      kcal: 420,
      proteinG: 32.6,
      carbsG: 52,
      fatG: 9,
      updatedAt: "2026-12-31T08:30:00.000Z",
      deletedAt: null,
    });
  });
});

describe("isSafeRecipeUrl", () => {
  it("allows http and https urls and rejects unsafe, credentialed, or malformed urls", () => {
    expect(isSafeRecipeUrl("https://example.com/recipe")).toBe(true);
    expect(isSafeRecipeUrl("http://example.com:8080/recipe?a=1")).toBe(true);
    expect(isSafeRecipeUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeRecipeUrl("https://trusted.com@evil.example/recipe")).toBe(false);
    expect(isSafeRecipeUrl("https://example.com/\u0007bad")).toBe(false);
    expect(isSafeRecipeUrl("https://[bad")).toBe(false);
    expect(isSafeRecipeUrl("not-a-url")).toBe(false);
    expect(isSafeRecipeUrl("")).toBe(false);
  });
});

describe("computeFormFuelDay", () => {
  const target = { kcal: 2200, proteinG: 160, carbsG: 240, fatG: 65 };

  it("marks proteinHit at >=90% protein and fullFormFuelDay when workout is also done", () => {
    const result = computeFormFuelDay({
      dayType: "training",
      workoutDone: true,
      totals: { kcal: 2100, proteinG: 148, carbsG: 220, fatG: 60 },
      target,
      level: "calories_protein",
      checkIn: null,
    });
    expect(result.proteinHit).toBe(true);
    expect(result.fuelHit).toBe(true);
    expect(result.formProgress).toBe(1);
    expect(result.fullFormFuelDay).toBe(true);
    expect(result.overKcal).toBe(false);
  });

  it("treats rest day as full form recovery so hitting fuel completes a full day", () => {
    const result = computeFormFuelDay({
      dayType: "rest",
      workoutDone: false,
      totals: { kcal: 1900, proteinG: 150, carbsG: 180, fatG: 60 },
      target,
      level: "calories_protein",
      checkIn: null,
    });
    expect(result.formProgress).toBe(1);
    expect(result.fullFormFuelDay).toBe(true);
  });

  it("supports check_in tracking level without requiring macros", () => {
    const result = computeFormFuelDay({
      dayType: "training",
      workoutDone: true,
      totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
      target: null,
      level: "check_in",
      checkIn: {
        id: "1",
        localDate: "2026-12-31",
        result: "on_plan",
        proteinHit: true,
        updatedAt: "2026-12-31T12:00:00.000Z",
        deletedAt: null,
      },
    });
    expect(result.proteinHit).toBe(true);
    expect(result.fuelHit).toBe(true);
    expect(result.fuelProgress).toBe(1);
    expect(result.fullFormFuelDay).toBe(true);
  });
});
