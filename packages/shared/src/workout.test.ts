import { describe, expect, it } from "vitest";
import { stepLoadKg, toDisplayLoad } from "./units";
import {
  bestPreviousSet,
  type FocusExercise,
  latestSessionSetsFor,
  latestSetsByExercise,
  nextFocus,
  prefillSet,
  restSecondsAfterSet,
  restSourceIndex,
  restSecondsLeft,
  restsAfterSet,
  setsInShort,
  startOfSet,
  swapSuggestions,
} from "./workout";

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
  setType: "working" as const,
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
    expect([...latest.get("squat")!]).toEqual([[0, { reps: 8, loadKg: 16, setType: "working" }]]);
    expect(latest.get("press")!.get(0)).toEqual({ reps: 10, loadKg: 20, setType: "working" });
  });
});

describe("latestSessionSetsFor", () => {
  it("returns only the sets from the latest session for the requested exercise", () => {
    const history = [
      // Older heavier session
      { ...set("squat", "s1", 0, 5, "2026-11-20T10:00:00Z"), loadKg: 100 },
      // Newer deload session
      { ...set("squat", "s2", 0, 5, "2026-11-27T10:00:00Z"), loadKg: 80 },
      { ...set("squat", "s2", 1, 5, "2026-11-27T10:04:00Z"), loadKg: 80 },
      set("press", "s2", 0, 10, "2026-11-27T10:10:00Z"),
    ];
    const latest = latestSessionSetsFor(history, "squat");
    expect(latest.map((s) => [s.sessionId, s.loadKg])).toEqual([
      ["s2", 80],
      ["s2", 80],
    ]);
    expect(latestSessionSetsFor(history, "bench")).toEqual([]);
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

  it("prefills durationSeconds from previous set or plan targetDurationSeconds", () => {
    expect(
      prefillSet({ repMin: 0, targetLoadKg: null, targetDurationSeconds: 45 }, undefined),
    ).toEqual({
      reps: 0,
      loadKg: 0,
      durationSeconds: 45,
    });
    expect(
      prefillSet(
        { repMin: 0, targetLoadKg: null, targetDurationSeconds: 45 },
        { reps: 0, loadKg: 0, durationSeconds: 60 },
      ),
    ).toEqual({
      reps: 0,
      loadKg: 0,
      durationSeconds: 60,
    });
    // Switching an exercise from timed back to rep-based ignores prior timed history.
    expect(
      prefillSet(
        { repMin: 10, targetLoadKg: 20, targetDurationSeconds: null },
        { reps: 0, loadKg: 0, durationSeconds: 60 },
      ),
    ).toEqual({
      reps: 10,
      loadKg: 20,
    });
  });
});

describe("startOfSet within a session", () => {
  const planned = [
    { position: 0, setType: "warmup" as const, repMin: 10, repMax: 10, targetLoadKg: 40 },
    { position: 1, setType: "working" as const, repMin: 8, repMax: 8, targetLoadKg: 80 },
    { position: 2, setType: "working" as const, repMin: 8, repMax: 8, targetLoadKg: 80 },
    { position: 3, setType: "working" as const, repMin: 8, repMax: 8, targetLoadKg: 80 },
    { position: 4, setType: "drop" as const, repMin: 12, repMax: 12, targetLoadKg: 60 },
  ];

  it("carries over a changed load to the next set of the same type, keeping the next set's reps", () => {
    const prev = new Map([
      [1, { reps: 8, loadKg: 80 }],
      [2, { reps: 7, loadKg: 80 }],
    ]);
    const done = new Map([[1, { reps: 9, loadKg: 85 }]]);
    expect(startOfSet(planned, 2, prev, done).values).toEqual({ reps: 7, loadKg: 85 });
    // Set 3 waits until Set 2 is completed.
    expect(startOfSet(planned, 3, prev, done).values).toEqual({ reps: 8, loadKg: 80 });
  });

  it("does not carry over across set types (warm-up to working, or working to drop)", () => {
    const done = new Map([
      [0, { reps: 10, loadKg: 45 }],
      [3, { reps: 8, loadKg: 90 }],
    ]);
    expect(startOfSet(planned, 1, undefined, done).values).toEqual({ reps: 8, loadKg: 80 });
    expect(startOfSet(planned, 4, undefined, done).values).toEqual({ reps: 12, loadKg: 60 });
  });

  it("preserves pyramid pre-fill when the previous set's load was unchanged", () => {
    const pyramid = [
      { position: 0, setType: "working" as const, repMin: 8, repMax: 8, targetLoadKg: 80 },
      { position: 1, setType: "working" as const, repMin: 6, repMax: 6, targetLoadKg: 90 },
    ];
    const done = new Map([[0, { reps: 8, loadKg: 80 }]]);
    expect(startOfSet(pyramid, 1, undefined, done).values).toEqual({ reps: 6, loadKg: 90 });
  });

  it("continues carrying over when the next set is also completed at the carried load", () => {
    const done = new Map([
      [1, { reps: 8, loadKg: 85 }],
      [2, { reps: 8, loadKg: 85 }],
    ]);
    expect(startOfSet(planned, 3, undefined, done).values).toEqual({ reps: 8, loadKg: 85 });
  });

  it("ignores lb round-trip rounding noise when stepping up and back down to the same lb load", () => {
    const pyramid = [
      { position: 0, setType: "working" as const, repMin: 8, repMax: 8, targetLoadKg: 80 },
      { position: 1, setType: "working" as const, repMin: 6, repMax: 6, targetLoadKg: 90 },
    ];
    // Server Decimal(7,3) 61.235 kg (135 lb) -> stepped +5 lb then -5 lb -> 61.23496995 kg (still 135 lb)
    const prevLb = new Map([
      [0, { reps: 8, loadKg: 61.235 }],
      [1, { reps: 6, loadKg: 65.771 }],
    ]);
    const steppedBack = stepLoadKg(stepLoadKg(61.235, "lb", 1), "lb", -1);
    expect(
      startOfSet(pyramid, 1, prevLb, new Map([[0, { reps: 8, loadKg: steppedBack }]]), "lb").values,
    ).toEqual({ reps: 6, loadKg: 65.771 });

    // Coach kg-authored pyramid (80 kg = 176 lb -> 90 kg = 198 lb), stepped +5 lb then -5 lb
    const kgSteppedBack = stepLoadKg(stepLoadKg(80, "lb", 1), "lb", -1);
    expect(
      startOfSet(pyramid, 1, undefined, new Map([[0, { reps: 8, loadKg: kgSteppedBack }]]), "lb")
        .values,
    ).toEqual({ reps: 6, loadKg: 90 });
  });

  it("does not carry backwards on out-of-order completion and skips interleaved set types", () => {
    // Completing Set 2 before Set 1 does not alter Set 1.
    expect(
      startOfSet(planned, 1, undefined, new Map([[2, { reps: 8, loadKg: 90 }]])).values,
    ).toEqual({ reps: 8, loadKg: 80 });

    // Interleaved working -> drop -> working carries the earlier working load to the later working set.
    const interleaved = [
      { position: 0, setType: "working" as const, repMin: 8, repMax: 8, targetLoadKg: 80 },
      { position: 1, setType: "drop" as const, repMin: 12, repMax: 12, targetLoadKg: 60 },
      { position: 2, setType: "working" as const, repMin: 8, repMax: 8, targetLoadKg: 80 },
    ];
    expect(
      startOfSet(interleaved, 2, undefined, new Map([[0, { reps: 8, loadKg: 85 }]])).values,
    ).toEqual({ reps: 8, loadKg: 85 });
  });
});

const threeSets = (targetLoadKg: number | null, repMin = 6, repMax = 8) =>
  [0, 1, 2].map((position) => ({
    position,
    setType: "working" as const,
    repMin,
    repMax,
    targetLoadKg,
  }));
const lastTime = (
  reps: number[],
  loadKg: number,
  asked: number | null,
  { repMin = 6, repMax = 8, pain = false } = {},
) =>
  latestSetsByExercise(
    reps.map((count, position) => ({
      ...set("bench", "s1", position, count, "2026-12-20T10:00:00.000Z"),
      loadKg,
      prescribedLoadKg: asked,
      prescribedRepMin: repMin,
      prescribedRepMax: repMax,
      pain,
    })),
  ).get("bench");

/** 60, 70 and 80 kg last time, all at the top of the range. */
const pyramid = (asked: number | null) =>
  latestSetsByExercise(
    [60, 70, 80].map((loadKg, position) => ({
      ...set("bench", "s1", position, 8, "2026-12-20T10:00:00.000Z"),
      loadKg,
      prescribedLoadKg: asked,
      prescribedRepMin: 6,
      prescribedRepMax: 8,
    })),
  ).get("bench");

const ASKED = { repMin: 6, repMax: 8 };

describe("startOfSet", () => {
  const none = new Map();

  it("starts from a load the plan newly asks for, up or down", () => {
    const last = lastTime([8, 8, 8], 60, 60);
    expect(startOfSet(threeSets(62.5), 0, last, none)).toEqual({
      values: { reps: 6, loadKg: 62.5 },
      reason: "target",
    });
    expect(startOfSet(threeSets(50), 0, last, none).values.loadKg).toBe(50);
    expect(startOfSet(threeSets(62.5), 0, lastTime([8, 8, 8], 60, null), none).reason).toBe(
      "target",
    );
  });

  it("changes nothing when the new target is what they already lifted", () => {
    expect(startOfSet(threeSets(62.5), 0, lastTime([8, 8, 8], 62.5, 60), none)).toEqual({
      values: { reps: 8, loadKg: 62.5 },
      reason: null,
    });
  });

  it("keeps last time's load when the plan asks for the same as then", () => {
    expect(startOfSet(threeSets(60), 0, lastTime([7, 7, 6], 65, 60), none)).toEqual({
      values: { reps: 7, loadKg: 65 },
      reason: null,
    });
  });

  it("goes up a step once every working set reached the top of its range", () => {
    expect(startOfSet(threeSets(null), 1, lastTime([8, 9, 8], 60, null), none)).toEqual({
      values: { reps: 6, loadKg: 62.5 },
      reason: "stepUp",
    });
    expect(startOfSet(threeSets(null), 0, lastTime([8, 8, 7], 60, null), none).reason).toBeNull();
    expect(startOfSet(threeSets(null), 0, lastTime([8, 8], 60, null), none).reason).toBeNull();
  });

  it("doesn't go up after pain, for other reps, over an exact plan, or by a large step", () => {
    const all = [8, 8, 8];
    const reason = (sets: ReturnType<typeof threeSets>, last: ReturnType<typeof lastTime>) =>
      startOfSet(sets, 0, last, none).reason;
    expect(reason(threeSets(null), lastTime(all, 60, null, { pain: true }))).toBeNull();
    expect(reason(threeSets(null, 4, 5), lastTime(all, 60, null))).toBeNull();
    expect(
      reason(threeSets(60, 5, 5), lastTime([5, 5, 5], 60, 60, { repMin: 5, repMax: 5 })),
    ).toBeNull();
    expect(reason(threeSets(null), lastTime(all, 7.5, null))).toBeNull();
    expect(reason(threeSets(null), lastTime(all, 0, null))).toBeNull();
  });

  it("knows nothing from days saved before the plan's targets were sent with them", () => {
    const old = new Map([0, 1, 2].map((position) => [position, { reps: 8, loadKg: 60 }]));
    expect(startOfSet(threeSets(62.5), 0, old, none)).toEqual({
      values: { reps: 8, loadKg: 60 },
      reason: null,
    });
  });

  it("goes back to last time's load and reps for the rest once a set was done with it", () => {
    const done = new Map([[0, { reps: 8, loadKg: 60 }]]);
    expect(startOfSet(threeSets(62.5), 1, lastTime([8, 7, 7], 60, 60), done)).toEqual({
      values: { reps: 7, loadKg: 60 },
      reason: null,
    });
  });

  it("goes back to each set's own load after a lighter first set", () => {
    const done = new Map([[0, { reps: 8, loadKg: 60 }]]);
    expect(startOfSet(threeSets(null), 1, pyramid(null), none).values.loadKg).toBe(72.5);
    for (const [target, asked] of [
      [null, null],
      [75, 60],
    ] as const) {
      expect(startOfSet(threeSets(target), 1, pyramid(asked), done)).toEqual({
        values: { reps: 8, loadKg: 70 },
        reason: null,
      });
    }
  });

  it("compares loads as the client sees them", () => {
    // 138 lb from the coach reads as the 62.5 kg the client already lifted.
    expect(startOfSet(threeSets(62.596), 0, lastTime([7, 7, 7], 62.5, 60), none)).toEqual({
      values: { reps: 7, loadKg: 62.5 },
      reason: null,
    });
  });

  it("counts a failed set the plan has dropped since", () => {
    expect(
      startOfSet(threeSets(null), 0, lastTime([8, 8, 8, 5], 60, null), none).reason,
    ).toBeNull();
  });

  it("never compares a working set with a warm-up that was in its place", () => {
    const last = new Map(lastTime([8, 8, 8], 70, 60));
    last.set(0, { reps: 8, loadKg: 40, setType: "warmup", prescribed: { ...ASKED, loadKg: 40 } });
    expect(startOfSet(threeSets(60), 0, last, none)).toEqual({
      values: { reps: 6, loadKg: 60 },
      reason: null,
    });
    expect(startOfSet(threeSets(null), 0, last, none).reason).toBeNull();
  });

  it("doesn't use the plan's load for an exercise done in its place", () => {
    const last = lastTime([7, 7, 7], 30, 40);
    expect(startOfSet(threeSets(62.5), 0, last, none, "kg", true)).toEqual({
      values: { reps: 7, loadKg: 30 },
      reason: null,
    });
    // Done as a swap last time: what the plan asked for then was for another exercise.
    const swapped = latestSetsByExercise([
      {
        ...set("bench", "s1", 0, 8, "2026-12-20T10:00:00.000Z"),
        prescribedLoadKg: 60,
        swappedFromExerciseId: "press",
      },
    ]).get("bench");
    expect(startOfSet(threeSets(50), 0, swapped, none)).toEqual({
      values: { reps: 8, loadKg: 16 },
      reason: null,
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

describe("restsAfterSet", () => {
  it("rests after a straight set", () => {
    expect(restsAfterSet([ex(null, 3, 1), ex(null, 3, 0)], 0, 0)).toBe(true);
  });

  it("goes through a superset round without rest, and rests when the round completes", () => {
    expect(restsAfterSet([ex(1, 3, 1), ex(1, 3, 0), ex(1, 3, 0), ex(null, 3, 0)], 0, 1)).toBe(
      false,
    );
    expect(restsAfterSet([ex(1, 3, 1), ex(1, 3, 1), ex(1, 3, 0), ex(null, 3, 0)], 1, 2)).toBe(
      false,
    );
    expect(restsAfterSet([ex(1, 3, 1), ex(1, 3, 1), ex(1, 3, 1), ex(null, 3, 0)], 2, 0)).toBe(true);
  });

  it("rests after finishing a superset round out of order (A2 then A1)", () => {
    // Doing A2 first goes straight into A1 for the rest of round 1.
    expect(restsAfterSet([ex(1, 3, 0), ex(1, 3, 1)], 1, 0)).toBe(false);
    // Completing A1 finishes round 1, so rest starts before round 2 on A2.
    expect(restsAfterSet([ex(1, 3, 1), ex(1, 3, 1)], 0, 1)).toBe(true);
  });

  it("rests when a superset ends and the next exercise starts", () => {
    expect(restsAfterSet([ex(1, 3, 3), ex(1, 3, 3), ex(2, 3, 0)], 1, 2)).toBe(true);
  });

  it("doesn't rest once every set is done", () => {
    expect(restsAfterSet([ex(null, 3, 3), ex(null, 3, 3)], 1, 1)).toBe(false);
  });
});

const exWithRest = (
  supersetGroup: number | null,
  setCount: number,
  doneCount: number,
  restSeconds: number,
) => ({ supersetGroup, setCount, doneCount, restSeconds });

describe("restSecondsAfterSet", () => {
  it("uses the exercise's restSeconds for straight sets and 0 when done", () => {
    expect(
      restSecondsAfterSet([exWithRest(null, 3, 1, 90), exWithRest(null, 3, 0, 60)], 0, 0),
    ).toBe(90);
    expect(restSecondsAfterSet([exWithRest(null, 3, 3, 90)], 0, 0)).toBe(0);
  });

  it("uses the superset's last-member rest even when a round ends on an earlier member", () => {
    // A1 has 0s rest and more sets than A2 (90s round rest): solo trailing sets of A1 and
    // leaving the superset from A1 still use the superset's 90s round rest.
    expect(restSecondsAfterSet([exWithRest(1, 4, 3, 0), exWithRest(1, 2, 2, 90)], 0, 0)).toBe(90);
    expect(
      restSecondsAfterSet(
        [exWithRest(1, 3, 3, 0), exWithRest(1, 2, 2, 90), exWithRest(null, 3, 0, 60)],
        0,
        2,
      ),
    ).toBe(90);
    // Out-of-order round completion (A2 then A1): finishing on A1 uses A2's 90s rest.
    expect(restSecondsAfterSet([exWithRest(1, 3, 1, 0), exWithRest(1, 3, 1, 90)], 0, 1)).toBe(90);
    // Mid-round inside a superset returns 0.
    expect(restSecondsAfterSet([exWithRest(1, 3, 1, 0), exWithRest(1, 3, 0, 90)], 0, 1)).toBe(0);
    // Non-adjacent runs sharing a group number are treated as separate supersets.
    expect(
      restSecondsAfterSet(
        [exWithRest(1, 3, 3, 60), exWithRest(null, 3, 0, 90), exWithRest(1, 3, 0, 120)],
        0,
        2,
      ),
    ).toBe(60);
  });
});

describe("restSecondsLeft", () => {
  it("counts from the stored end time and never goes below zero", () => {
    expect(restSecondsLeft(90_000, 0)).toBe(90);
    expect(restSecondsLeft(90_000, 60_500)).toBe(30);
    expect(restSecondsLeft(90_000, 95_000)).toBe(0);
  });
});

describe("swapSuggestions", () => {
  it("suggests exercises sharing primary muscles, most shared first", () => {
    const bench = named("1", "Bench Press", ["chest", "triceps"]);
    const pool = [
      bench,
      named("2", "Push-up", ["chest"]),
      named("3", "Dip", ["chest", "triceps"]),
      named("4", "Squat", ["quads"]),
      named("5", "Cable Fly", ["chest"]),
    ];
    expect(swapSuggestions(bench, pool).map((x) => x.name)).toEqual([
      "Dip",
      "Cable Fly",
      "Push-up",
    ]);
    expect(swapSuggestions(bench, pool, 1)).toHaveLength(1);
  });

  it("prefers same-category exercises so stretches and cardio don't crowd strength swaps", () => {
    const bench = named("1", "Barbell Bench Press", ["chest"], "strength");
    const pool = [
      bench,
      named("2", "Doorway Chest Stretch", ["chest"], "stretching"),
      named("3", "Dumbbell Bench Press", ["chest"], "strength"),
      named("4", "Arm Circles", ["chest"], "warmup"),
    ];
    expect(swapSuggestions(bench, pool).map((x) => x.name)).toEqual(["Dumbbell Bench Press"]);
  });

  it("falls back to other categories when no same-category swap shares a primary muscle", () => {
    const stretch = named("1", "Doorway Chest Stretch", ["chest"], "stretching");
    const pool = [stretch, named("2", "Push-up", ["chest"], "strength")];
    expect(swapSuggestions(stretch, pool).map((x) => x.name)).toEqual(["Push-up"]);
  });
});

function named(id: string, name: string, primaryMuscles: string[], category?: string) {
  return { id, name, primaryMuscles, ...(category ? { category } : {}) };
}

describe("bestPreviousSet", () => {
  it("picks the heaviest set, then the most reps, and never a warm-up", () => {
    expect(
      bestPreviousSet([
        { setType: "warmup", reps: 10, loadKg: 100 },
        { setType: "working", reps: 8, loadKg: 60 },
        { setType: "working", reps: 10, loadKg: 60 },
        { setType: "drop", reps: 12, loadKg: 40 },
      ]),
    ).toEqual({ setType: "working", reps: 10, loadKg: 60 });
  });

  it("ignores a bodyweight warm-up with more reps, and reads a missing type as working", () => {
    expect(
      bestPreviousSet([
        { setType: "warmup", reps: 15, loadKg: 0 },
        { reps: 10, loadKg: 0 },
      ]),
    ).toEqual({ reps: 10, loadKg: 0 });
  });

  it("is null without a working set", () => {
    expect(bestPreviousSet([])).toBeNull();
    expect(bestPreviousSet([{ setType: "warmup", reps: 5, loadKg: 20 }])).toBeNull();
  });
});

const groups = [null, 1, 1, null].map((supersetGroup) => ({ supersetGroup }));

describe("restSourceIndex", () => {
  it("is the exercise itself, or the last member of its superset", () => {
    expect(restSourceIndex(groups, 0)).toBe(0);
    expect(restSourceIndex(groups, 1)).toBe(2);
    expect(restSourceIndex(groups, 2)).toBe(2);
    expect(restSourceIndex(groups, 3)).toBe(3);
  });
});

const planned = (
  setType: "warmup" | "working",
  repMin: number,
  repMax: number,
  targetDurationSeconds: number | null = null,
) => ({ setType, repMin, repMax, targetDurationSeconds });

describe("setsInShort", () => {
  it("counts the working sets over their whole rep range", () => {
    expect(
      setsInShort([
        planned("warmup", 15, 15),
        planned("working", 8, 10),
        planned("working", 6, 12),
      ]),
    ).toEqual({ count: 2, reps: "6–12" });
  });

  it("falls back to the warm-up sets, and shows a time for a timed set", () => {
    expect(setsInShort([planned("warmup", 10, 10)])).toEqual({ count: 1, reps: "10" });
    expect(setsInShort([planned("working", 1, 1, 45)])?.reps).toMatch(/45/);
    expect(setsInShort([])).toBeNull();
  });
});
