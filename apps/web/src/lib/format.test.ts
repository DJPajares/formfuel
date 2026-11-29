import { createFormatter, createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";
import { formatEnergy, formatGrams, formatLoad } from "./format";

const format = createFormatter({ locale: "en" });
const t = createTranslator({ locale: "en", messages, namespace: "Units" });

describe("formatLoad", () => {
  it("shows kilograms to the 0.5 kg step", () => {
    expect(formatLoad(format, 62.3, "kg")).toBe("62.5 kg");
    expect(formatLoad(format, 100, "kg")).toBe("100 kg");
  });

  it("converts stored kilograms to whole pounds", () => {
    expect(formatLoad(format, 62.3, "lb")).toBe("137 lb");
    expect(formatLoad(format, 0, "lb")).toBe("0 lb");
  });

  it("groups thousands", () => {
    expect(formatLoad(format, 1000, "kg")).toBe("1,000 kg");
  });
});

describe("formatGrams", () => {
  it("keeps at most one decimal", () => {
    expect(formatGrams(format, 12.5)).toBe("12.5 g");
    expect(formatGrams(format, 12.04)).toBe("12 g");
  });
});

describe("formatEnergy", () => {
  it("rounds to whole kilocalories and groups thousands", () => {
    expect(formatEnergy(t, 1850.4)).toBe("1,850 kcal");
    expect(formatEnergy(t, 0)).toBe("0 kcal");
  });
});
