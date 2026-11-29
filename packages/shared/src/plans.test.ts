import { describe, expect, it } from "vitest";
import { createSetBatch, formatRepRange, moveItem, normalizeRepRange } from "./plans";

describe("moveItem", () => {
  it("moves an item forward and backward without mutating the input", () => {
    const items = ["a", "b", "c", "d"];
    expect(moveItem(items, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(items, 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(items).toEqual(["a", "b", "c", "d"]);
  });

  it("returns a shallow copy when indices are equal or out of bounds", () => {
    expect(moveItem(["a", "b"], 0, 0)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], -1, 1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
});

describe("normalizeRepRange", () => {
  it("clamps negative values and ensures repMax >= repMin", () => {
    expect(normalizeRepRange(-3, 8)).toEqual({ repMin: 0, repMax: 8 });
    expect(normalizeRepRange(12, 8)).toEqual({ repMin: 12, repMax: 12 });
    expect(normalizeRepRange(8.9, 12.2)).toEqual({ repMin: 8, repMax: 12 });
  });
});

describe("formatRepRange", () => {
  it("shows a single number when min equals max and a range otherwise", () => {
    expect(formatRepRange(5, 5)).toBe("5");
    expect(formatRepRange(8, 12)).toBe("8–12");
  });
});

describe("createSetBatch", () => {
  it("creates N independent set copies with unique ids", () => {
    let i = 0;
    const sets = createSetBatch(
      { setType: "working", repMin: 8, repMax: 12, targetLoadKg: 60, targetRir: 2 },
      3,
      () => `set-${++i}`,
    );
    expect(sets).toHaveLength(3);
    expect(sets.map((s) => s.id)).toEqual(["set-1", "set-2", "set-3"]);
    expect(sets[0]).toMatchObject({ setType: "working", repMin: 8, repMax: 12, targetLoadKg: 60 });
  });

  it("handles zero or negative counts safely", () => {
    expect(
      createSetBatch(
        { setType: "warmup", repMin: 10, repMax: 10, targetLoadKg: null, targetRir: null },
        0,
        () => "x",
      ),
    ).toEqual([]);
  });
});
