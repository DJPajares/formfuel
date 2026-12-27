import { DatabaseSync } from "node:sqlite";
import type { SwapOption, WorkoutDayRecord } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { createOutbox, type OutboxRecord } from "./outbox";
import { memoryDb } from "./test-db";
import { createWorkouts } from "./workouts";

const ME = "me";
const SET = {
  position: 0,
  setType: "working",
  repMin: 5,
  repMax: 5,
  targetLoadKg: 100,
  targetRir: null,
  targetDurationSeconds: null,
} as const;
const DAY = {
  assignmentId: "assignment",
  dayId: "day",
  title: "Legs",
  exercises: [{ exerciseId: "squat", category: "strength", position: 0, sets: [SET] }],
  recordSets: [{ exerciseId: "squat", loadKg: 100, reps: 5 }],
} as unknown as WorkoutDayRecord;
const START = { localDate: "2026-12-24", scheduledId: null, focus: 0 };
const SQUAT = { exerciseId: "squat", position: 0, swappedFromExerciseId: null };

let outbox: ReturnType<typeof createOutbox>;
let workouts: ReturnType<typeof createWorkouts>;
beforeEach(() => {
  const db = memoryDb(new DatabaseSync(":memory:"));
  outbox = createOutbox(db);
  workouts = createWorkouts(db, outbox);
});

/** The storage of a second device. */
let phoneOutbox: ReturnType<typeof createOutbox>;
const other = () => {
  const db = memoryDb(new DatabaseSync(":memory:"));
  phoneOutbox = createOutbox(db);
  return [db, phoneOutbox] as const;
};

const open = () => workouts.open(ME)!;
const log = (reps = 5, loadKg = 100) =>
  workouts.completeSet(ME, open().session.id, SQUAT, SET, { reps, loadKg });

/** Logs one set at a load in a new workout and finishes it. Returns the kinds of PR it set. */
const finishAt = (loadKg: number) => {
  workouts.start(ME, DAY, START);
  log(5, loadKg);
  const { id } = open().session;
  expect(workouts.finish(ME, id, DAY)).toBe(true);
  return workouts.get(ME, id)!.place.prs!.map((pr) => pr.kind);
};

/** Sends everything, as if the server took it all. Returns what was sent. */
async function sync(): Promise<OutboxRecord[]> {
  const sent: OutboxRecord[] = [];
  await outbox.flush(ME, async (records) => {
    sent.push(...records);
    return records.map(({ id }) => ({ id, status: "applied" }));
  });
  outbox.dropDeleted(ME);
  return sent;
}

/** Whether a pain flag written in a workout without sets outlives how the workout ends. */
const flagOutlives = async (end: (id: string) => void) => {
  workouts.start(ME, DAY, START);
  const { id } = open().session;
  workouts.addNote(ME, id, { position: null, name: "Legs", kind: "pain", body: "Back" });
  end(id);
  const note = (await sync()).find((record) => record.kind === "note");
  return note?.deletedAt === null;
};

describe("workouts on the phone", () => {
  it("starts once and logs a set once, however often they are tapped", () => {
    workouts.start(ME, DAY, START);
    const { id } = open().session;
    workouts.start(ME, DAY, START);
    expect(open().session.id).toBe(id);
    expect([log(), log()]).toEqual([true, false]);
    expect(open().sets).toHaveLength(1);
  });

  it("sends the workout before its sets", async () => {
    workouts.start(ME, DAY, START);
    log();
    expect((await sync()).map((record) => record.kind)).toEqual(["workoutSession", "loggedSet"]);
  });

  it("logs an undone set again as the same record, with a later time", () => {
    workouts.start(ME, DAY, START);
    log();
    const [first] = open().sets;
    workouts.undoSet(ME, first!);
    expect(open().sets).toEqual([]);
    log(6);
    const [again] = open().sets;
    expect(again).toMatchObject({ id: first!.id, reps: 6, deletedAt: null });
    expect(again!.updatedAt > first!.updatedAt).toBe(true);
  });

  it("removes a workout with nothing logged instead of finishing it", async () => {
    workouts.start(ME, DAY, START);
    await sync();
    expect(workouts.finish(ME, open().session.id, DAY)).toBe(false);
    expect(workouts.open(ME)).toBeNull();
    expect(workouts.finishedHere(ME)).toEqual([]);
    expect((await sync())[0]).toMatchObject({ kind: "workoutSession", completedAt: null });
  });

  it("finds PRs against the server's best sets and this phone's own workouts", () => {
    expect(finishAt(105)).toEqual(["load", "e1rm"]);
    // A tie with the first, which the server may not have yet.
    expect(finishAt(105)).toEqual([]);
  });

  it("counts a finished workout here only until it syncs", async () => {
    workouts.start(ME, DAY, { ...START, scheduledId: "date" });
    log();
    workouts.finish(ME, open().session.id, DAY);
    expect(workouts.finishedHere(ME)).toEqual([
      { localDate: "2026-12-24", scheduledWorkoutId: "date" },
    ]);
    await sync();
    expect(workouts.finishedHere(ME)).toEqual([]);
    expect(workouts.previousSets(ME, ["squat"])).toHaveLength(1);
  });

  it("knows where pain was flagged last time", () => {
    workouts.start(ME, DAY, START);
    log();
    const { id } = open().session;
    workouts.addNote(ME, id, { position: 0, name: "Squat", kind: "note", body: "Good" });
    workouts.finish(ME, id, DAY);
    expect(workouts.previousSets(ME, ["squat"])).toMatchObject([{ pain: false }]);
    workouts.addNote(ME, id, { position: 0, name: "Squat", kind: "pain", body: "Left knee" });
    expect(workouts.previousSets(ME, ["squat"])).toMatchObject([{ pain: true }]);
  });

  it("restarts as a new workout for the same day and date, without the old sets", async () => {
    workouts.start(ME, DAY, { ...START, scheduledId: "date" });
    log();
    const { id } = open().session;
    workouts.setPlace(id, { swaps: { 0: { id: "lunge" } as SwapOption } });
    workouts.restart(ME, id, "2026-12-25");
    expect(open().session).toMatchObject({ planDayId: "day", scheduledWorkoutId: "date" });
    expect(open().session.id).not.toBe(id);
    expect(open()).toMatchObject({ sets: [], place: { focus: 0, swaps: {} } });
    const removed = (await sync()).filter((record) => "deletedAt" in record && record.deletedAt);
    expect(removed).toHaveLength(2);
  });

  it("never changes a finished workout", () => {
    workouts.start(ME, DAY, START);
    log();
    const { id } = open().session;
    workouts.finish(ME, id, DAY);
    workouts.discard(ME, id);
    workouts.restart(ME, id, "2026-12-25");
    expect(workouts.open(ME)).toBeNull();
    expect(workouts.get(ME, id)).toMatchObject({ session: { deletedAt: null }, sets: [{}] });
  });

  it("goes on with a workout from another device, and sends only what changes here", async () => {
    workouts.start(ME, DAY, START);
    log();
    const { session, sets } = open();
    const phone = createWorkouts(...other());
    phone.take(ME, { session, sets });
    expect(phone.open(ME)).toMatchObject({ session: { id: session.id }, sets });
    expect(phoneOutbox.pendingCount(ME)).toBe(0);
    phone.undoSet(ME, sets[0]!);
    // An older answer from the server doesn't bring the set back.
    phone.take(ME, { session, sets });
    expect(phone.open(ME)!.sets).toEqual([]);
    expect(phoneOutbox.pendingCount(ME)).toBe(1);
  });

  it("logs a place once, whichever of its two records was deleted", () => {
    workouts.start(ME, DAY, START);
    log();
    const { session, sets } = open();
    const at = new Date(Date.parse(sets[0]!.updatedAt) + 1).toISOString();
    for (const id of ["0", "f"]) {
      const gone = { ...sets[0]!, id, updatedAt: at, deletedAt: at };
      workouts.take(ME, { session, sets: [...sets, gone] });
    }
    expect(open().sets).toHaveLength(1);
    expect(log()).toBe(false);
  });

  it("closes the workout here once it is finished on another device", () => {
    workouts.start(ME, DAY, START);
    log();
    const { session, sets } = open();
    const later = new Date(Date.parse(session.updatedAt) + 1).toISOString();
    workouts.take(ME, { session: { ...session, completedAt: later, updatedAt: later }, sets });
    expect(workouts.open(ME)).toBeNull();
    expect(workouts.previousSets(ME, ["squat"])).toHaveLength(1);
  });

  it("keeps each person's workouts apart", () => {
    workouts.start(ME, DAY, START);
    log();
    const { id } = open().session;
    expect(workouts.open("someone-else")).toBeNull();
    expect(workouts.get("someone-else", id)).toBeNull();
    expect(workouts.completeSet("someone-else", id, SQUAT, SET, { reps: 1, loadKg: 1 })).toBe(
      false,
    );
  });

  it("sends notes after their workout, and brings a removed one back as a newer change", async () => {
    workouts.start(ME, DAY, START);
    const { id } = open().session;
    const note = { position: 0, name: "Squat", kind: "pain", body: "Left knee" } as const;
    workouts.addNote(ME, id, note);
    expect((await sync()).map((record) => record.kind)).toEqual(["workoutSession", "note"]);
    const [flag] = open().notes;
    const removed = workouts.removeNote(ME, flag!);
    expect(open().notes).toEqual([]);
    await sync();
    workouts.restoreNote(ME, removed);
    expect(open().notes).toMatchObject([{ id: flag!.id, body: "Left knee", deletedAt: null }]);
    expect(open().notes[0]!.updatedAt > removed.updatedAt).toBe(true);
  });

  it("keeps a pain flag when an empty workout is removed, but not when it is cancelled", async () => {
    expect(await flagOutlives((id) => workouts.finish(ME, id, DAY))).toBe(true);
    expect(await flagOutlives((id) => workouts.discard(ME, id))).toBe(false);
  });

  it("keeps both readiness answers, and asks again after a restart", () => {
    workouts.start(ME, DAY, START);
    const { id } = open().session;
    workouts.setReadiness(ME, id, "readinessEnergy", 4);
    workouts.setReadiness(ME, id, "readinessSoreness", 2);
    expect(open().session).toMatchObject({ readinessEnergy: 4, readinessSoreness: 2 });
    workouts.restart(ME, id, "2026-12-24");
    expect(open().session).toMatchObject({ readinessEnergy: null, readinessSoreness: null });
  });

  it("starts with what was answered before, and restarts at the same gym", () => {
    const before = { gymId: "home", readinessEnergy: 4, readinessSoreness: null };
    workouts.start(ME, DAY, { ...START, before });
    expect(open()).toMatchObject({
      session: { readinessEnergy: 4, readinessSoreness: null },
      place: { gymId: "home" },
    });
    workouts.restart(ME, open().session.id, "2026-12-24");
    expect(open()).toMatchObject({ session: { readinessEnergy: null }, place: { gymId: "home" } });
  });
});
