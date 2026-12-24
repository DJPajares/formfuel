import { describe, expect, it } from "vitest";
import { categoriesOf, setNumbersOf, setsBefore, stepAfterSet, withCategories } from "./live";
import type { PreviousSet } from "./workout";

const ex = (setCount: number, doneCount: number, supersetGroup: number | null = null) => ({
  setCount,
  doneCount,
  supersetGroup,
  restSeconds: 90,
  activeRest: true,
});

describe("stepAfterSet", () => {
  it("rests and stays while the exercise has sets left", () => {
    expect(stepAfterSet([ex(3, 0), ex(3, 0)], 0)).toEqual({
      focus: 0,
      restSeconds: 90,
      activeRest: true,
      straightInto: false,
    });
  });

  it("takes a plain rest before another exercise", () => {
    expect(stepAfterSet([ex(3, 2), ex(3, 0)], 0)).toEqual({
      focus: 1,
      restSeconds: 90,
      activeRest: false,
      straightInto: false,
    });
  });

  it("goes straight into the next superset member, and rests after the round", () => {
    expect(stepAfterSet([ex(2, 0, 1), ex(2, 0, 1)], 0)).toMatchObject({
      focus: 1,
      restSeconds: 0,
      straightInto: true,
    });
    expect(stepAfterSet([ex(2, 1, 1), ex(2, 0, 1)], 1)).toEqual({
      focus: 0,
      restSeconds: 90,
      activeRest: true,
      straightInto: false,
    });
  });

  it("doesn't rest after the last set", () => {
    expect(stepAfterSet([ex(1, 1), ex(1, 0)], 1)).toMatchObject({ focus: 1, restSeconds: 0 });
  });
});

it("numbers working and drop sets, not warm-ups", () => {
  const sets = (["warmup", "working", "working", "drop"] as const).map((setType) => ({ setType }));
  expect(setNumbersOf(sets)).toEqual([null, 1, 2, 3]);
});

it("gives a swapped-in exercise the category of the one it replaced", () => {
  const sets = [{ exerciseId: "rower", swappedFromExerciseId: "bike" }, { exerciseId: "other" }];
  const categories = categoriesOf([{ exerciseId: "bike", category: "cardio" }], sets);
  expect(withCategories([{ exerciseId: "rower" }, { exerciseId: "other" }], categories)).toEqual([
    { exerciseId: "rower", category: "cardio" },
    { exerciseId: "other" },
  ]);
});

const squat = (sessionId: string, position: number, completedAt: string): PreviousSet => ({
  exerciseId: "squat",
  sessionId,
  position,
  setType: "working",
  reps: 5,
  loadKg: 100,
  completedAt,
});

it("compares with the last session before this one, counting each set once", () => {
  const last = squat("last", 0, "2026-12-20T10:00:00.000Z");
  const sets = [
    squat("older", 0, "2026-12-10T10:00:00.000Z"),
    last,
    { ...last },
    squat("this", 0, "2026-12-24T10:05:00.000Z"),
    squat("later", 0, "2026-12-25T10:00:00.000Z"),
  ];
  expect(setsBefore(sets, { id: "this", startedAt: "2026-12-24T10:00:00.000Z" })).toEqual([last]);
});
