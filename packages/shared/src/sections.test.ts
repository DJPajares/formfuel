import { describe, expect, it } from "vitest";
import type { SetType } from "./plans";
import {
  groupWorkoutSections,
  moveToSection,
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
) => ({
  ...ex(category, sets, group),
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
});
