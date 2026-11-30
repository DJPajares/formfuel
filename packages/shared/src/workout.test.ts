import { describe, expect, it } from "vitest";
import { stepLoadKg, toDisplayLoad } from "./units";
import { type FocusExercise, latestSetsByExercise, nextFocus, prefillSet } from "./workout";

const set = (
  exerciseId: string,
  sessionId: string,
  position: number,
  reps: number,
  at: string,
) => ({
  exerciseId,
  sessionId,
  position,
  reps,
  loadKg: reps * 2,
  completedAt: at,
});

describe("latestSetsByExercise", () => {
  it("keeps only the most recent session's sets for each exercise", () => {
    const latest = latestSetsByExercise([
      set("squat", "s1", 0, 5, "2026-11-20T10:00:00Z"),
      set("squat", "s1", 1, 5, "2026-11-20T10:05:00Z"),
      set("squat", "s2", 0, 8, "2026-11-27T10:00:00Z"),
      set("press", "s1", 0, 10, "2026-11-20T10:10:00Z"),
    ]);
    expect([...latest.get("squat")!]).toEqual([[0, { reps: 8, loadKg: 16 }]]);
    expect(latest.get("press")!.get(0)).toEqual({ reps: 10, loadKg: 20 });
  });
});

describe("prefillSet", () => {
  it("uses the last logged values for the same position", () => {
    expect(prefillSet({ repMin: 6, targetLoadKg: 40 }, { reps: 7, loadKg: 42.5 })).toEqual({
      reps: 7,
      loadKg: 42.5,
    });
  });

  it("falls back to the plan target, with no load as 0", () => {
    expect(prefillSet({ repMin: 6, targetLoadKg: 40 }, undefined)).toEqual({ reps: 6, loadKg: 40 });
    expect(prefillSet({ repMin: 10, targetLoadKg: null }, undefined)).toEqual({
      reps: 10,
      loadKg: 0,
    });
  });
});

const ex = (supersetGroup: number | null, setCount: number, doneCount: number): FocusExercise => ({
  supersetGroup,
  setCount,
  doneCount,
});

describe("nextFocus", () => {
  it("stays on a straight exercise until its sets are done, then moves on", () => {
    expect(nextFocus([ex(null, 3, 1), ex(null, 3, 0)], 0)).toBe(0);
    expect(nextFocus([ex(null, 3, 3), ex(null, 3, 0)], 0)).toBe(1);
  });

  it("alternates between superset members, then leaves the superset", () => {
    const day = [ex(1, 3, 1), ex(1, 3, 0), ex(null, 2, 0)];
    expect(nextFocus(day, 0)).toBe(1);
    expect(nextFocus([ex(1, 3, 1), ex(1, 3, 1), ex(null, 2, 0)], 1)).toBe(0);
    expect(nextFocus([ex(1, 3, 3), ex(1, 3, 3), ex(null, 2, 0)], 1)).toBe(2);
  });

  it("keeps going on the member that still has sets", () => {
    expect(nextFocus([ex(1, 4, 2), ex(1, 2, 2)], 0)).toBe(0);
  });

  it("wraps to a skipped exercise, and stays put when all are done", () => {
    expect(nextFocus([ex(null, 2, 0), ex(null, 2, 2)], 1)).toBe(0);
    expect(nextFocus([ex(null, 2, 2), ex(null, 2, 2)], 1)).toBe(1);
  });
});

describe("stepLoadKg", () => {
  it("moves by 2.5 kg and never below zero", () => {
    expect(stepLoadKg(40, "kg", 1)).toBe(42.5);
    expect(stepLoadKg(1, "kg", -1)).toBe(0);
  });

  it("moves by 5 lb from the displayed value", () => {
    const next = stepLoadKg(100, "lb", 1);
    expect(toDisplayLoad(next, "lb")).toBe(225);
  });
});
