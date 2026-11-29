import { describe, expect, it } from "vitest";
import { toDisplayLoad, toStoredKg } from "./units";

describe("toDisplayLoad", () => {
  it("rounds kilograms to the nearest 0.5 kg", () => {
    expect(toDisplayLoad(62.3, "kg")).toBe(62.5);
    expect(toDisplayLoad(62.2, "kg")).toBe(62);
  });

  it("converts to pounds and rounds to the nearest 1 lb", () => {
    expect(toDisplayLoad(100, "lb")).toBe(220);
    expect(toDisplayLoad(20, "lb")).toBe(44);
  });
});

describe("toStoredKg", () => {
  it("keeps kilograms unchanged", () => {
    expect(toStoredKg(80, "kg")).toBe(80);
  });

  it("round-trips a pound entry back to the same display value", () => {
    expect(toDisplayLoad(toStoredKg(225, "lb"), "lb")).toBe(225);
  });
});
