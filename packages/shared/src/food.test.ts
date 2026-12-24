import { describe, expect, it } from "vitest";
import {
  copyEntriesToDate,
  entryFromFavorite,
  favoriteFromEntries,
  type FoodEntryRecord,
  incomingWins,
  parseFoodFields,
  previousLocalDate,
  remainingMacros,
  sumMacros,
} from "./food";

const NOW = new Date("2026-11-30T01:00:00.000Z");

function entry(id: string, overrides: Partial<FoodEntryRecord> = {}): FoodEntryRecord {
  return {
    id,
    localDate: "2026-11-29",
    name: null,
    kcal: 100,
    proteinG: 0.1,
    carbsG: 0.2,
    fatG: 0.3,
    updatedAt: "2026-11-29T08:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

describe("sumMacros", () => {
  it("sums exactly to one decimal without float noise", () => {
    expect(sumMacros([entry("a"), entry("b"), entry("c")])).toEqual({
      kcal: 300,
      proteinG: 0.3,
      carbsG: 0.6,
      fatG: 0.9,
    });
  });

  it("is zero for no entries", () => {
    expect(sumMacros([])).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  });
});

describe("remainingMacros", () => {
  it("goes negative when over the target", () => {
    expect(
      remainingMacros(
        { kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 },
        { kcal: 2100.0, proteinG: 150.3, carbsG: 120.1, fatG: 10 },
      ),
    ).toEqual({ kcal: -100, proteinG: -0.3, carbsG: 79.9, fatG: 50 });
  });
});

describe("previousLocalDate", () => {
  it("steps back across months, years and leap days", () => {
    expect(previousLocalDate("2026-11-30")).toBe("2026-11-29");
    expect(previousLocalDate("2026-03-01")).toBe("2026-02-28");
    expect(previousLocalDate("2028-03-01")).toBe("2028-02-29");
    expect(previousLocalDate("2027-01-01")).toBe("2026-12-31");
  });
});

describe("copyEntriesToDate", () => {
  it("reproduces yesterday's totals exactly with new ids, skipping deleted entries", () => {
    const yesterday = [
      entry("a", { name: "Oats", kcal: 389, proteinG: 16.9, carbsG: 66.3, fatG: 6.9 }),
      entry("b", { kcal: 250, proteinG: 25.5, carbsG: 0.1, fatG: 12.2 }),
      entry("c", { kcal: 999, deletedAt: "2026-11-29T09:00:00.000Z" }),
    ];
    let n = 0;
    const copies = copyEntriesToDate(yesterday, "2026-11-30", NOW, () => `new-${++n}`);

    expect(copies.map((c) => c.id)).toEqual(["new-1", "new-2"]);
    expect(copies.every((c) => c.localDate === "2026-11-30" && c.deletedAt === null)).toBe(true);
    expect(copies[0]?.name).toBe("Oats");
    expect(copies.every((c) => c.updatedAt === NOW.toISOString())).toBe(true);
    expect(sumMacros(copies)).toEqual(sumMacros(yesterday.filter((e) => !e.deletedAt)));
  });

  it("gives each copy a distinct UUIDv7 by default", () => {
    const copies = copyEntriesToDate([entry("a"), entry("b")], "2026-11-30", NOW);
    expect(new Set(copies.map((c) => c.id)).size).toBe(2);
    expect(copies[0]?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  });
});

describe("favorites", () => {
  it("saves a day's entries as one meal with their exact totals", () => {
    const meal = favoriteFromEntries("  Breakfast ", [entry("a"), entry("b")], NOW, "fav");
    expect(meal).toEqual({
      id: "fav",
      name: "Breakfast",
      kcal: 200,
      proteinG: 0.2,
      carbsG: 0.4,
      fatG: 0.6,
      updatedAt: NOW.toISOString(),
      deletedAt: null,
    });
    const added = entryFromFavorite(meal, "2026-11-30", NOW, "e1");
    expect(added).toMatchObject({
      id: "e1",
      localDate: "2026-11-30",
      name: "Breakfast",
      kcal: 200,
    });
  });
});

describe("incomingWins", () => {
  it("applies only strictly newer changes, so a replay is a no-op", () => {
    const stored = { updatedAt: "2026-11-30T01:00:00.000Z" };
    expect(incomingWins(null, stored.updatedAt)).toBe(true);
    expect(incomingWins(stored, "2026-11-30T01:00:00.001Z")).toBe(true);
    expect(incomingWins(stored, stored.updatedAt)).toBe(false);
    expect(incomingWins(stored, "2026-11-30T00:59:59.999Z")).toBe(false);
  });
});

describe("parseFoodFields", () => {
  const typed = { name: " Rice ", kcal: "1,050", proteinG: "12,5", carbsG: "", fatG: "3" };

  it("reads typed numbers, with a comma for thousands of kcal and for tenths of a gram", () => {
    expect(parseFoodFields(typed)).toEqual({
      input: { name: "Rice", kcal: 1050, proteinG: 12.5, carbsG: 0, fatG: 3 },
    });
  });

  it("names every field that can't be saved", () => {
    expect(parseFoodFields({ ...typed, kcal: "", proteinG: "x", fatG: "2001" })).toEqual({
      bad: new Set(["kcal", "proteinG", "fatG"]),
    });
  });
});
