import { describe, expect, it } from "vitest";
import { uuidv7, uuidv7Time } from "./ids";

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("uuidv7", () => {
  it("has the version 7 and RFC 9562 variant bits", () => {
    expect(uuidv7()).toMatch(UUID_V7);
    expect(uuidv7(0, new Uint8Array(10).fill(0xff))).toMatch(UUID_V7);
  });

  it("encodes the millisecond timestamp in the first 48 bits", () => {
    const id = uuidv7(0x0190_1234_5678, new Uint8Array(10));
    expect(id.startsWith("01901234-5678-7")).toBe(true);
  });

  it("sorts by creation time", () => {
    const earlier = uuidv7(1_700_000_000_000);
    const later = uuidv7(1_700_000_000_001);
    expect(earlier < later).toBe(true);
  });

  it("is unique across calls", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => uuidv7(1_700_000_000_000)));
    expect(ids.size).toBe(1000);
  });
});

describe("uuidv7Time", () => {
  it("reads back the creation time", () => {
    expect(uuidv7Time(uuidv7(1_765_000_000_123))).toBe(1_765_000_000_123);
    expect(uuidv7Time("0193a8f0-0000-4000-8000-000000000001")).toBeNull();
    expect(uuidv7Time("not-an-id")).toBeNull();
  });
});
