import { describe, expect, it } from "vitest";
import {
  addGymFinding,
  asksGym,
  cleanGymSets,
  GYM_LIMITS,
  gymOf,
  isUnset,
  moveGymFinding,
  normalizeGymName,
  setGym,
  statusAt,
  withStatusAt,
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

describe("withStatusAt", () => {
  it("changes only that gym", () => {
    const sets = { gymIds: ["lp"], notGymIds: ["home"] };
    expect(withStatusAt(sets, "home", "yes")).toEqual({ gymIds: ["lp", "home"], notGymIds: [] });
    expect(withStatusAt(sets, "lp", "no")).toEqual({ gymIds: [], notGymIds: ["home", "lp"] });
    expect(withStatusAt(sets, "lp", "unknown")).toEqual({ gymIds: [], notGymIds: ["home"] });
    expect(withStatusAt(undefined, "lp", "yes")).toEqual({ gymIds: ["lp"], notGymIds: [] });
  });
});

describe("asksGym", () => {
  it("asks only at a known gym, about equipment, while it isn't known", () => {
    expect(asksGym(undefined, "lp", "machine")).toBe(true);
    expect(asksGym(undefined, null, "machine")).toBe(false);
    expect(asksGym(undefined, "lp", "bodyweight")).toBe(false);
    expect(asksGym({ gymIds: ["lp"], notGymIds: [] }, "lp", "machine")).toBe(false);
    expect(asksGym({ gymIds: [], notGymIds: ["lp"] }, "lp", "machine")).toBe(false);
  });
});

describe("gym findings", () => {
  const found = { exerciseId: "hack", gymId: "lp", said: "yes", was: "unknown" } as const;

  it("keeps what was known before the workout when said again", () => {
    const again = addGymFinding([found], { ...found, was: "yes" });
    expect(again).toEqual([found]);
    expect(addGymFinding(again, { ...found, said: "no", was: "yes" })).toEqual([
      { ...found, said: "no" },
    ]);
  });

  it("moves to the gym picked instead, and back", () => {
    const sets = { gymIds: ["lp"], notGymIds: ["home"] };
    const moved = moveGymFinding(sets, found, "home");
    expect(moved.sets).toEqual({ gymIds: ["home"], notGymIds: [] });
    expect(moved.finding).toEqual({ ...found, gymId: "home", was: "no" });
    expect(moveGymFinding(moved.sets!, moved.finding, "lp").sets).toEqual(sets);
  });

  it("is kept while somewhere else is picked", () => {
    const moved = moveGymFinding({ gymIds: ["lp"], notGymIds: [] }, found, null);
    expect(moved.sets).toEqual({ gymIds: [], notGymIds: [] });
    expect(moveGymFinding(moved.sets!, moved.finding, "home").sets).toEqual({
      gymIds: ["home"],
      notGymIds: [],
    });
  });

  it("changes nothing that was already known", () => {
    const known = { ...found, was: "yes" } as const;
    const sets = { gymIds: ["lp", "home"], notGymIds: [] };
    expect(moveGymFinding(sets, known, "home")).toEqual({
      sets: null,
      finding: { ...known, gymId: "home" },
    });
    expect(moveGymFinding(sets, known, "lp").sets).toBeNull();
  });

  it("goes back to what was set by hand between two sets", () => {
    const [again] = addGymFinding([found], { ...found, was: "no" });
    expect(again).toEqual({ ...found, was: "no" });
    expect(moveGymFinding({ gymIds: ["lp"], notGymIds: [] }, again!, "home").sets).toEqual({
      gymIds: ["home"],
      notGymIds: ["lp"],
    });
  });

  it("leaves a gym changed by hand since as it is", () => {
    const moved = moveGymFinding({ gymIds: [], notGymIds: ["lp"] }, found, "home");
    expect(moved.sets).toEqual({ gymIds: ["home"], notGymIds: ["lp"] });
  });
});

describe("gymOf", () => {
  const gyms = [
    { id: "lp", name: "Labrador" },
    { id: "home", name: "Home" },
  ];
  it("takes the pick, else the only gym, else asks", () => {
    expect(gymOf(gyms, "home")).toEqual({ gym: gyms[1], needsPick: false });
    expect(gymOf(gyms, null)).toEqual({ gym: null, needsPick: false });
    expect(gymOf(gyms, undefined)).toEqual({ gym: null, needsPick: true });
    expect(gymOf(gyms.slice(0, 1), undefined)).toEqual({ gym: gyms[0], needsPick: false });
    expect(gymOf([], undefined)).toEqual({ gym: null, needsPick: false });
  });
});

describe("isUnset", () => {
  it("is true only when nothing is recorded", () => {
    expect(isUnset(undefined)).toBe(true);
    expect(isUnset({ gymIds: [], notGymIds: [] })).toBe(true);
    expect(isUnset({ gymIds: [], notGymIds: ["home"] })).toBe(false);
  });
});
