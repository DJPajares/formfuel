import { describe, expect, it } from "vitest";
import {
  categoriesOf,
  lastExerciseOf,
  mergeWorkout,
  setNumbersOf,
  setsBefore,
  stepAfterSet,
  swapsIn,
  withCategories,
} from "./live";
import type { LoggedSetRecord, PreviousSet, SwapOption, WorkoutSessionRecord } from "./workout";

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

const at = (minute: number) => `2026-12-24T03:0${minute}:00.000Z`;
const session = (over: Partial<WorkoutSessionRecord> = {}) =>
  ({
    id: "w",
    completedAt: null,
    updatedAt: at(0),
    deletedAt: null,
    ...over,
  }) as WorkoutSessionRecord;
const set = (id: string, position: number, minute: number, over: Partial<LoggedSetRecord> = {}) =>
  ({
    id,
    exercisePosition: 0,
    position,
    completedAt: at(minute),
    updatedAt: at(minute),
    deletedAt: null,
    ...over,
  }) as LoggedSetRecord;

const drop = (local: LoggedSetRecord, remote: LoggedSetRecord) =>
  mergeWorkout(
    { session: session(), sets: [local] },
    { session: session(), sets: [remote] },
  ).duplicates.map(({ id }) => id);

describe("mergeWorkout", () => {
  it("takes over an unfinished workout with its sets, but not a closed one", () => {
    const remote = { session: session(), sets: [set("a", 0, 1)] };
    expect(mergeWorkout(null, remote)).toEqual({ ...remote, duplicates: [] });
    const closed = { ...remote, session: session({ completedAt: at(2) }) };
    expect(mergeWorkout(null, closed)).toEqual({ session: null, sets: [], duplicates: [] });
  });

  it("keeps this device's later changes and takes the server's later ones", () => {
    const undone = set("b", 1, 1, { updatedAt: at(3), deletedAt: at(3) });
    const merged = mergeWorkout(
      { session: session(), sets: [set("a", 0, 5), set("b", 1, 1)] },
      {
        session: session({ completedAt: at(4), updatedAt: at(4) }),
        sets: [set("a", 0, 1), undone],
      },
    );
    expect(merged.session?.completedAt).toBe(at(4));
    expect(merged.sets).toEqual([undone]);
  });

  it("drops the same one of two sets logged for one place, on either device", () => {
    const [mine, theirs] = [set("b", 0, 1), set("a", 0, 2)];
    expect(drop(mine, theirs)).toEqual(["b"]);
    expect(drop(theirs, mine)).toEqual(["b"]);
  });

  it("closes a workout finished elsewhere, even after a later change here", () => {
    const local = { session: session({ updatedAt: at(9) }), sets: [] };
    const finished = session({ completedAt: at(4), updatedAt: at(4) });
    expect(mergeWorkout(local, { session: finished, sets: [] }).session).toEqual(finished);
  });

  it("opens on the exercise of the last set done", () => {
    const sets = [set("a", 0, 1), set("b", 0, 3, { exercisePosition: 2 }), set("c", 0, 2)];
    expect(lastExerciseOf(sets)).toBe(2);
    expect(lastExerciseOf([])).toBe(0);
  });
});

describe("swapsIn", () => {
  const press = { id: "press", name: "Dumbbell Press" } as SwapOption;
  const day = [{ exerciseId: "bench", position: 0, alternatives: [press] }];
  const benched = set("a", 0, 1, { exerciseId: "bench" });
  const pressed = set("b", 1, 2, { exerciseId: "press" });

  it("goes on with a swap made on another device, from the last set done", () => {
    expect(swapsIn(day, [benched, pressed])).toEqual({ 0: press });
    expect(swapsIn(day, [pressed, { ...benched, completedAt: at(5) }])).toEqual({});
    expect(swapsIn(day, [benched, { ...pressed, deletedAt: at(3) }])).toEqual({});
  });

  it("follows what was chosen on this device", () => {
    expect(swapsIn(day, [pressed], { 0: null })).toEqual({});
    expect(swapsIn(day, [benched], { 0: press })).toEqual({ 0: press });
  });
});
