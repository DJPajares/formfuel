import { describe, expect, it } from "vitest";
import { AVAILABILITY_LIMITS, normalizeAvailability } from "./availability";

describe("normalizeAvailability", () => {
  it("trims and keeps the text", () => {
    expect(normalizeAvailability("  AF Labrador Park \n")).toBe("AF Labrador Park");
  });

  it("caps the text at the limit", () => {
    const long = "a".repeat(AVAILABILITY_LIMITS.textMaxLength + 20);
    expect(normalizeAvailability(long)).toHaveLength(AVAILABILITY_LIMITS.textMaxLength);
  });

  it("puts the text on one line", () => {
    expect(normalizeAvailability("Labrador Park\n\nTanjong   Pagar")).toBe(
      "Labrador Park Tanjong Pagar",
    );
  });

  it("turns blank text into empty (cleared)", () => {
    expect(normalizeAvailability("   ")).toBe("");
  });
});
