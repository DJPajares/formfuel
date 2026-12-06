import { describe, expect, it } from "vitest";
import type { SetType } from "./plans";
import {
  fitSection,
  groupWorkoutSections,
  moveToSection,
  sectionDurations,
  sectionInsertIndex,
  type SectionExercise,
  workoutSectionsOf,
} from "./sections";

type Sets = readonly { setType: SetType }[];
const working: Sets = [{ setType: "working" }];
const warmupSets: Sets = [{ setType: "warmup" }];
const ex = (
  category: string,
  sets: Sets = working,
  supersetGroup: number | null = null,
  section: string | null = null,
): SectionExercise & { id?: string } => ({ category, sets, supersetGroup, section });

describe("workoutSectionsOf", () => {
  it("keeps the cardio fallback when another exercise is set to Main", () => {
    const day = [ex("cardio"), ex("cardio", working, null, "main"), ex("stretching")];
    expect(workoutSectionsOf(day)).toEqual(["main", "main", "cooldown"]);
  });

  it("uses the section the coach chose, whatever the category", () => {
    expect(
      workoutSectionsOf([
        ex("strength", working, null, "warmup"),
        ex("cardio", working, null, "warmup"),
        ex("strength"),
        ex("warmup", working, null, "cooldown"),
      ]),
    ).toEqual(["warmup", "warmup", "main", "cooldown"]);
  });

  it("works out a section for exercises without one", () => {
    const day = [
      ex("cardio", warmupSets),
      ex("warmup", warmupSets),
      ex("strength"),
      ex("strength"),
      ex("cardio"),
      ex("stretching"),
    ];
    expect(workoutSectionsOf(day)).toEqual([
      "warmup",
      "warmup",
      "main",
      "main",
      "main",
      "cooldown",
    ]);
  });

  it("anchors the automatic ones on exercises set to Main", () => {
    expect(
      workoutSectionsOf([ex("stretching"), ex("stretching", working, null, "main"), ex("cardio")]),
    ).toEqual(["warmup", "main", "main"]);
  });

  it("counts a warm-up move with Working sets as main work", () => {
    expect(
      workoutSectionsOf([ex("warmup", warmupSets), ex("strength"), ex("warmup", working)]),
    ).toEqual(["warmup", "main", "main"]);
  });

  it("anchors on cardio when there is no strength, and is all Main with neither", () => {
    expect(workoutSectionsOf([ex("warmup", warmupSets), ex("cardio"), ex("stretching")])).toEqual([
      "warmup",
      "main",
      "cooldown",
    ]);
    expect(workoutSectionsOf([ex("stretching"), ex("stretching")])).toEqual(["main", "main"]);
    expect(workoutSectionsOf([])).toEqual([]);
  });

  it("keeps a superset in one section", () => {
    expect(
      workoutSectionsOf([ex("warmup", warmupSets, 1), ex("strength", working, 1), ex("strength")]),
    ).toEqual(["main", "main", "main"]);
    expect(
      workoutSectionsOf([ex("strength", working, 1), ex("strength", working, 1, "warmup")]),
    ).toEqual(["warmup", "warmup"]);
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
  const day = [ex("warmup", warmupSets), ex("strength"), ex("strength"), ex("stretching")];

  it("puts each section's exercise at its end", () => {
    expect(sectionInsertIndex(day, "warmup")).toBe(1);
    expect(sectionInsertIndex(day, "main")).toBe(3);
    expect(sectionInsertIndex(day, "cooldown")).toBe(4);
    expect(sectionInsertIndex([], "main")).toBe(0);
  });

  it("puts a warm-up first in a workout with no sections yet", () => {
    expect(sectionInsertIndex([ex("strength"), ex("strength")], "warmup")).toBe(0);
  });
});

const named = (
  id: string,
  category: string,
  sets: Sets = working,
  group: number | null = null,
  section: string | null = null,
) => ({
  ...ex(category, sets, group, section),
  id,
});

describe("moveToSection", () => {
  it("stores the section and moves the exercise to the end of it", () => {
    const day = [
      named("a", "warmup", warmupSets),
      named("b", "strength"),
      named("c", "cardio"),
      named("d", "strength"),
    ];
    const next = moveToSection(day, 2, "warmup");
    expect(next.map((e) => e.id)).toEqual(["a", "c", "b", "d"]);
    expect(next[1]!.section).toBe("warmup");
    expect(workoutSectionsOf(next)).toEqual(["warmup", "warmup", "main", "main"]);
  });

  it("moves a whole superset", () => {
    const day = [
      named("a", "strength"),
      named("b", "strength", working, 1),
      named("c", "strength", working, 1),
    ];
    const next = moveToSection(day, 2, "warmup");
    expect(next.map((e) => e.id)).toEqual(["b", "c", "a"]);
    expect(next.slice(0, 2).map((e) => e.section)).toEqual(["warmup", "warmup"]);
  });

  it("only saves the section it already shows in, without moving it", () => {
    const day = [
      named("w", "warmup", warmupSets),
      named("a", "strength"),
      named("b", "strength"),
      named("c", "strength"),
    ];
    const next = moveToSection(day, 1, "main");
    expect(next.map((e) => e.id)).toEqual(["w", "a", "b", "c"]);
    expect(next[1]!.section).toBe("main");
  });

  it("brings a superset whose members disagree into one section", () => {
    const day = [
      named("w", "warmup", warmupSets, 1, "warmup"),
      named("m", "strength", working, 1, "main"),
      named("s", "strength"),
    ];
    // Both show in Main (a member is set to Main); moving the first to Warm-up moves both.
    expect(workoutSectionsOf(day)).toEqual(["main", "main", "main"]);
    const next = moveToSection(day, 0, "warmup");
    expect(next.map((e) => [e.id, e.section])).toEqual([
      ["w", "warmup"],
      ["m", "warmup"],
      ["s", null],
    ]);
  });
});

describe("fitSection", () => {
  it("keeps the section when it still fits between its neighbours", () => {
    const day = [
      named("a", "strength", working, null, "main"),
      named("b", "strength", working, null, "main"),
    ];
    expect(fitSection(day, 0)).toEqual(day);
  });

  it("takes the earlier neighbour's section when moved past it", () => {
    // Main exercise b moved down below cool-down c.
    const day = [
      named("a", "strength", working, null, "main"),
      named("c", "stretching", working, null, "cooldown"),
      named("b", "strength", working, null, "main"),
    ];
    expect(fitSection(day, 2)[2]!.section).toBe("cooldown");
  });

  it("takes the later neighbour's section when moved above it", () => {
    // Main exercise s stepped up between two warm-ups.
    const day = [
      named("w1", "warmup", warmupSets, null, "warmup"),
      named("s", "strength", working, null, "main"),
      named("w2", "warmup", warmupSets, null, "warmup"),
    ];
    const next = fitSection(day, 1);
    expect(next[1]!.section).toBe("warmup");
    expect(workoutSectionsOf(next)).toEqual(["warmup", "warmup", "warmup"]);
  });

  it("lines up a superset's members on the section it shows in", () => {
    const day = [
      named("a", "warmup", warmupSets, 1, "warmup"),
      named("b", "strength", working, 1, "main"),
    ];
    expect(fitSection(day, 1).map((e) => e.section)).toEqual(["main", "main"]);
  });
});

describe("sectionDurations", () => {
  it("computes time estimates per present section in canonical order", () => {
    const day = [
      // Warmup: 60s setup + 2 * (30s + 30s) = 180s = 3 min
      {
        category: "warmup",
        section: "warmup" as const,
        supersetGroup: null,
        restSeconds: 30,
        sets: [{ setType: "warmup" as const }, { setType: "warmup" as const }],
      },
      // Main: 60s setup + 3 * (40s + 90s) = 450s = 8 min
      {
        category: "strength",
        section: "main" as const,
        supersetGroup: null,
        restSeconds: 90,
        sets: [
          { setType: "working" as const },
          { setType: "working" as const },
          { setType: "working" as const },
        ],
      },
      // Cooldown: 60s setup + 2 * (45s + 0s) = 150s = 3 min
      {
        category: "stretching",
        section: "cooldown" as const,
        supersetGroup: null,
        restSeconds: 0,
        sets: [
          { setType: "working" as const, targetDurationSeconds: 45 },
          { setType: "working" as const, targetDurationSeconds: 45 },
        ],
      },
    ];
    expect(sectionDurations(day)).toEqual([
      { section: "warmup", exerciseCount: 1, seconds: 180, minutes: 3 },
      { section: "main", exerciseCount: 1, seconds: 450, minutes: 8 },
      { section: "cooldown", exerciseCount: 1, seconds: 150, minutes: 3 },
    ]);
  });

  it("skips empty sections and returns empty for an empty workout", () => {
    expect(sectionDurations([])).toEqual([]);
    const mainOnly = [
      {
        category: "strength",
        section: null,
        supersetGroup: null,
        restSeconds: 60,
        sets: [{ setType: "working" as const }],
      },
    ];
    expect(sectionDurations(mainOnly)).toEqual([
      { section: "main", exerciseCount: 1, seconds: 160, minutes: 3 },
    ]);
  });

  it("aggregates non-adjacent runs of the same section", () => {
    const day = [
      {
        category: "strength",
        section: "main" as const,
        supersetGroup: null,
        restSeconds: 60,
        sets: [{ setType: "working" as const }],
      },
      {
        category: "stretching",
        section: "cooldown" as const,
        supersetGroup: null,
        restSeconds: 0,
        sets: [{ setType: "working" as const, targetDurationSeconds: 30 }],
      },
      {
        category: "strength",
        section: "main" as const,
        supersetGroup: null,
        restSeconds: 60,
        sets: [{ setType: "working" as const }],
      },
    ];
    expect(sectionDurations(day)).toEqual([
      { section: "main", exerciseCount: 2, seconds: 320, minutes: 5 },
      { section: "cooldown", exerciseCount: 1, seconds: 90, minutes: 2 },
    ]);
  });

  it("counts superset rest once per round within a section", () => {
    const day = [
      // Superset pair in Main: 2 * 60s setup + 2 * 2 * 40s sets + 2 * 90s round rest = 460s = 8 min
      {
        category: "strength",
        section: "main" as const,
        supersetGroup: 1,
        restSeconds: 60,
        sets: [{ setType: "working" as const }, { setType: "working" as const }],
      },
      {
        category: "strength",
        section: "main" as const,
        supersetGroup: 1,
        restSeconds: 90,
        sets: [{ setType: "working" as const }, { setType: "working" as const }],
      },
    ];
    expect(sectionDurations(day)).toEqual([
      { section: "main", exerciseCount: 2, seconds: 460, minutes: 8 },
    ]);
  });
});
