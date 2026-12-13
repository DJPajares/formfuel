import { describe, expect, it } from "vitest";
import {
  cleanGymSets,
  GYM_LIMITS,
  isUnset,
  learnAvailable,
  markNotAvailable,
  normalizeGymName,
  setGym,
  statusAt,
} from "./availability";

const ALL = ["lp", "home", "condo"];

describe("normalizeGymName", () => {
  it("trims, puts the name on one line and caps it", () => {
    expect(normalizeGymName("  Labrador\n  Park ")).toBe("Labrador Park");
    expect(normalizeGymName("a".repeat(GYM_LIMITS.nameMaxLength + 5))).toHaveLength(
      GYM_LIMITS.nameMaxLength,
    );
    expect(normalizeGymName("   ")).toBe("");
  });
});

describe("cleanGymSets", () => {
  it("drops repeats, unknown gyms, and a gym in both lists counts as available", () => {
    expect(
      cleanGymSets(
        { gymIds: ["lp", "lp", "gone"], notGymIds: ["lp", "home", "home"] },
        new Set(ALL),
      ),
    ).toEqual({ gymIds: ["lp"], notGymIds: ["home"] });
  });
});

describe("statusAt", () => {
  const sets = { gymIds: ["lp"], notGymIds: ["home"] };
  it("reads yes, no and unknown", () => {
    expect(statusAt(sets, "lp")).toBe("yes");
    expect(statusAt(sets, "home")).toBe("no");
    expect(statusAt(sets, "condo")).toBe("unknown");
    expect(statusAt(sets, null)).toBe("unknown");
    expect(statusAt(undefined, "lp")).toBe("unknown");
  });
});

describe("setGym", () => {
  it("marks the other gyms as not having it when the first gym is turned on", () => {
    expect(setGym(undefined, "lp", true, ALL)).toEqual({
      gymIds: ["lp"],
      notGymIds: ["home", "condo"],
    });
  });

  it("only changes that gym afterwards", () => {
    const sets = { gymIds: ["lp"], notGymIds: ["home", "condo"] };
    expect(setGym(sets, "home", true, ALL)).toEqual({
      gymIds: ["lp", "home"],
      notGymIds: ["condo"],
    });
    expect(setGym(sets, "lp", false, ALL)).toEqual({
      gymIds: [],
      notGymIds: ["home", "condo", "lp"],
    });
  });
});

describe("learnAvailable", () => {
  it("adds the gym, and changes nothing when already known", () => {
    expect(learnAvailable({ gymIds: [], notGymIds: ["home"] }, "home")).toEqual({
      gymIds: ["home"],
      notGymIds: [],
    });
    expect(learnAvailable({ gymIds: ["home"], notGymIds: [] }, "home")).toBeNull();
  });

  it("leaves other gyms unknown", () => {
    expect(learnAvailable(undefined, "home")).toEqual({ gymIds: ["home"], notGymIds: [] });
  });
});

describe("markNotAvailable", () => {
  it("records the gym as not having it", () => {
    expect(markNotAvailable({ gymIds: ["lp", "home"], notGymIds: [] }, "home")).toEqual({
      gymIds: ["lp"],
      notGymIds: ["home"],
    });
  });
});

describe("isUnset", () => {
  it("is true only when nothing is recorded", () => {
    expect(isUnset(undefined)).toBe(true);
    expect(isUnset({ gymIds: [], notGymIds: [] })).toBe(true);
    expect(isUnset({ gymIds: [], notGymIds: ["home"] })).toBe(false);
  });
});
