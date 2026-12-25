import { describe, expect, it } from "vitest";
import {
  allGroupsInBand,
  hardSetCount,
  lightestMuscleGroup,
  MUSCLE_GROUPS,
  type MuscleGroup,
  parseQuickAdd,
  setsByMuscleGroup,
  setsCoverOneWeek,
  suggestedExerciseFor,
  weeklySetsByMuscleGroup,
} from "./plan-insights";
import type { SetType } from "./plans";

const sets = (...types: SetType[]) => types.map((setType) => ({ setType }));

const bench = {
  primaryMuscles: ["chest"],
  secondaryMuscles: ["frontDelts", "triceps"],
  sets: sets("warmup", "working", "working", "working", "drop"),
};
const row = {
  primaryMuscles: ["upperBack", "lats"],
  secondaryMuscles: ["rearDelts", "biceps", "lowerBack"],
  sets: sets("working", "working", "working"),
};

describe("setsByMuscleGroup", () => {
  it("counts working and drop sets, never warm-ups", () => {
    expect(setsByMuscleGroup([{ exercises: [bench] }]).chest).toBe(4);
  });

  it("gives secondary groups half a set", () => {
    const totals = setsByMuscleGroup([{ exercises: [bench] }]);
    expect(totals.shoulders).toBe(2);
    expect(totals.arms).toBe(2);
  });

  it("counts a group once per exercise, and never as secondary when it is primary", () => {
    // Upper back and lats are both "back"; lower back (secondary) is back too.
    expect(setsByMuscleGroup([{ exercises: [row] }]).back).toBe(3);
  });

  it("adds across days and ignores muscles outside the vocabulary", () => {
    const odd = { primaryMuscles: ["neck"], secondaryMuscles: [], sets: sets("working") };
    const totals = setsByMuscleGroup([{ exercises: [bench, odd] }, { exercises: [bench] }]);
    expect(totals.chest).toBe(8);
    expect(Object.values(totals).reduce((a, b) => a + b, 0)).toBe(16);
  });

  it("excludes cardio, stretching, and warm-up exercises from muscle set counts", () => {
    const cardio = {
      category: "cardio",
      primaryMuscles: ["quads"],
      secondaryMuscles: ["calves"],
      sets: sets("working", "working"),
    };
    const stretch = {
      category: "stretching",
      primaryMuscles: ["chest"],
      secondaryMuscles: [],
      sets: sets("working", "working"),
    };
    const warmup = {
      category: "warmup",
      primaryMuscles: ["chest"],
      secondaryMuscles: [],
      sets: sets("working"),
    };
    const totals = setsByMuscleGroup([{ exercises: [bench, cardio, stretch, warmup] }]);
    expect(totals.chest).toBe(4);
    expect(totals.quads).toBe(0);
  });
});

const flat = (value: number) =>
  Object.fromEntries(MUSCLE_GROUPS.map((g) => [g, value])) as Record<MuscleGroup, number>;

describe("hardSetCount", () => {
  it("counts working and drop sets and never warm-ups", () => {
    expect(
      hardSetCount([
        { sets: sets("warmup", "working", "working") },
        { sets: sets("working", "drop") },
      ]),
    ).toBe(4);
    expect(hardSetCount([])).toBe(0);
  });
});

describe("lightestMuscleGroup and allGroupsInBand", () => {
  it("picks the group furthest below the band", () => {
    expect(lightestMuscleGroup({ ...flat(12), calves: 4, core: 2 })).toBe("core");
  });

  it("returns null when no group is below the band", () => {
    expect(lightestMuscleGroup({ ...flat(12), chest: 25 })).toBeNull();
  });

  it("is in band only when no group is light or high", () => {
    expect(allGroupsInBand(flat(15))).toBe(true);
    expect(allGroupsInBand({ ...flat(15), chest: 21 })).toBe(false);
    expect(allGroupsInBand({ ...flat(15), chest: 9 })).toBe(false);
  });
});

describe("weeklySetsByMuscleGroup", () => {
  const days = [{ exercises: [bench] }, { exercises: [row] }];

  it("is one pass of the rotation without a weekly target", () => {
    expect(weeklySetsByMuscleGroup(days, null).chest).toBe(4);
  });

  it("scales one pass by target / days", () => {
    // 4 sessions over a 2-day rotation: each day runs twice a week.
    expect(weeklySetsByMuscleGroup(days, 4).chest).toBe(8);
    expect(weeklySetsByMuscleGroup(days, 3).back).toBe(5); // 3 * 1.5 = 4.5, rounded
  });

  it("handles a plan with no days", () => {
    expect(weeklySetsByMuscleGroup([], 3).chest).toBe(0);
  });
});

describe("parseQuickAdd", () => {
  it("reads sets, a rep range and RIR", () => {
    expect(parseQuickAdd("rdl 3x8-10 rir2")).toEqual({
      query: "rdl",
      sets: 3,
      repMin: 8,
      repMax: 10,
      rir: 2,
    });
  });

  it("reads a single rep count and the × sign, in any position", () => {
    expect(parseQuickAdd("4 × 5 back squat")).toMatchObject({
      query: "back squat",
      sets: 4,
      repMin: 5,
      repMax: 5,
      rir: null,
    });
  });

  it("leaves plain text as the query", () => {
    expect(parseQuickAdd("  incline   press ")).toEqual({
      query: "incline press",
      sets: null,
      repMin: null,
      repMax: null,
      rir: null,
    });
  });

  it("orders a reversed range and caps large values", () => {
    expect(parseQuickAdd("curl 99x12-8 RIR 40")).toMatchObject({
      sets: 20,
      repMin: 8,
      repMax: 12,
      rir: 10,
    });
  });

  it("ignores zero sets", () => {
    expect(parseQuickAdd("curl 0x10")).toMatchObject({ query: "curl", sets: null });
  });
});

describe("setsCoverOneWeek", () => {
  it("is a week whenever there is a weekly target", () => {
    expect(setsCoverOneWeek(12, 3)).toBe(true);
  });

  it("is a week without a target only when one pass fits in seven days", () => {
    expect(setsCoverOneWeek(7, null)).toBe(true);
    expect(setsCoverOneWeek(8, null)).toBe(false);
  });
});

const option = (id: string, muscle: string, extra = {}) => ({
  id,
  isCustom: false,
  category: "strength",
  primaryMuscles: [muscle],
  ...extra,
});

describe("suggestedExerciseFor", () => {
  it("takes the first library strength exercise for the group that the workout lacks", () => {
    const library = [
      option("own", "calves", { isCustom: true }),
      option("stretch", "calves", { category: "stretching" }),
      option("curl", "biceps"),
      option("standing", "calves"),
      option("seated", "calves"),
    ];
    expect(suggestedExerciseFor("calves", library, [])?.id).toBe("standing");
    expect(suggestedExerciseFor("calves", library, [{ exerciseId: "standing" }])?.id).toBe(
      "seated",
    );
    expect(suggestedExerciseFor("chest", library, [])).toBeNull();
  });
});
