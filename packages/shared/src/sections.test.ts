import { describe, expect, it } from "vitest";
import type { SetType } from "./plans";
import { groupWorkoutSections, sectionInsertIndex, workoutSectionsOf } from "./sections";

type Sets = readonly { setType: SetType }[];
const working: Sets = [{ setType: "working" }];
const warmupSets: Sets = [{ setType: "warmup" }];
const ex = (category: string, sets: Sets = working, supersetGroup: number | null = null) => ({
  category,
  sets,
  supersetGroup,
});

describe("workoutSectionsOf", () => {
  it("splits a full workout into warm-up, main, cardio and cool-down", () => {
    const day = [
      ex("cardio"),
      ex("warmup", warmupSets),
      ex("warmup", warmupSets),
      ex("strength"),
      ex("strength"),
      ex("cardio"),
      ex("stretching"),
      ex("stretching"),
    ];
    expect(workoutSectionsOf(day)).toEqual([
      "warmup",
      "warmup",
      "warmup",
      "main",
      "main",
      "cardio",
      "cooldown",
      "cooldown",
    ]);
  });

  it("keeps non-strength exercises between strength ones in Main", () => {
    expect(workoutSectionsOf([ex("strength"), ex("stretching"), ex("strength")])).toEqual([
      "main",
      "main",
      "main",
    ]);
  });

  it("counts a warm-up move with Working sets as main work", () => {
    expect(
      workoutSectionsOf([ex("warmup", warmupSets), ex("strength"), ex("warmup", working)]),
    ).toEqual(["warmup", "main", "main"]);
  });

  it("treats strength with only warm-up sets before the main work as warm-up", () => {
    expect(workoutSectionsOf([ex("strength", warmupSets), ex("strength")])).toEqual([
      "warmup",
      "main",
    ]);
  });

  it("counts a missing category and an exercise with no sets as strength", () => {
    expect(workoutSectionsOf([ex("warmup", warmupSets), { sets: [] }])).toEqual(["warmup", "main"]);
  });

  it("treats cardio with only warm-up sets as warm-up or cool-down, never main", () => {
    expect(
      workoutSectionsOf([
        ex("warmup", warmupSets),
        ex("cardio", warmupSets),
        ex("cardio"),
        ex("cardio", warmupSets),
      ]),
    ).toEqual(["warmup", "warmup", "main", "cooldown"]);
    expect(
      workoutSectionsOf([ex("cardio", warmupSets), ex("strength"), ex("cardio", warmupSets)]),
    ).toEqual(["warmup", "main", "cooldown"]);
  });

  it("anchors on cardio when there is no strength", () => {
    expect(workoutSectionsOf([ex("warmup", warmupSets), ex("cardio"), ex("stretching")])).toEqual([
      "warmup",
      "main",
      "cooldown",
    ]);
  });

  it("is all Main with no strength or cardio, and empty for no exercises", () => {
    expect(workoutSectionsOf([ex("stretching"), ex("stretching")])).toEqual(["main", "main"]);
    expect(workoutSectionsOf([])).toEqual([]);
  });

  it("puts a superset with any main work in Main", () => {
    expect(
      workoutSectionsOf([ex("warmup", warmupSets, 1), ex("strength", working, 1), ex("strength")]),
    ).toEqual(["main", "main", "main"]);
  });

  it("keeps a superset in the section of its first member", () => {
    expect(
      workoutSectionsOf([ex("strength"), ex("cardio", working, 1), ex("stretching", working, 1)]),
    ).toEqual(["main", "cardio", "cardio"]);
  });
});

describe("groupWorkoutSections", () => {
  it("groups adjacent exercises with their start index", () => {
    const day = [ex("warmup", warmupSets), ex("strength"), ex("strength"), ex("stretching")];
    expect(groupWorkoutSections(day).map((g) => [g.section, g.start, g.items.length])).toEqual([
      ["warmup", 0, 1],
      ["main", 1, 2],
      ["cooldown", 3, 1],
    ]);
  });
});

describe("sectionInsertIndex", () => {
  const day = [
    ex("warmup", warmupSets),
    ex("strength"),
    ex("strength"),
    ex("cardio"),
    ex("stretching"),
  ];

  it("puts each category at the end of its section", () => {
    expect(sectionInsertIndex(day, "warmup")).toBe(1);
    expect(sectionInsertIndex(day, "strength")).toBe(3);
    expect(sectionInsertIndex(day, "cardio")).toBe(4);
    expect(sectionInsertIndex(day, "stretching")).toBe(5);
  });

  it("appends to a workout with no sections yet, but puts a warm-up first", () => {
    const plain = [ex("strength"), ex("strength")];
    expect(sectionInsertIndex(plain, "strength")).toBe(2);
    expect(sectionInsertIndex(plain, "stretching")).toBe(2);
    expect(sectionInsertIndex(plain, "warmup")).toBe(0);
    expect(sectionInsertIndex([], "cardio")).toBe(0);
  });

  it("keeps a superset whole", () => {
    const linked = [ex("strength", working, 1), ex("cardio", working, 1), ex("stretching")];
    expect(sectionInsertIndex(linked, "strength")).toBe(2);
    expect(sectionInsertIndex(linked, "warmup")).toBe(0);
  });
});
