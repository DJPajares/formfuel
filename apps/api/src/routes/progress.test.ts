import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../create-app";
import {
  CLIENT_1,
  CLIENT_2,
  COACH_A,
  COACH_B,
  memoryStore,
  testKeys,
  noServices,
} from "../test-support";

// GET /clients/:clientId/progress: client's own workout progress (PRD §3.6, §11).

const TODAY = "2026-12-10"; // Thursday of week 2026-12-07..13
const SESSION_1 = "0193a8f0-0000-7000-8000-000000000201";
const SESSION_2 = "0193a8f0-0000-7000-8000-000000000202";
const SET_1 = "0193a8f0-0000-7000-8000-000000000301";
const SET_2 = "0193a8f0-0000-7000-8000-000000000302";
const SET_3 = "0193a8f0-0000-7000-8000-000000000303";

const BENCH_ID = "0193a8f0-0000-7000-8000-000000000101";

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore(
    [
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_B, clientId: CLIENT_2, status: "active" },
      { coachId: COACH_A, clientId: CLIENT_2, status: "ended" },
    ],
    [
      {
        id: BENCH_ID,
        name: "Barbell Bench Press",
        primaryMuscles: ["chest"],
        secondaryMuscles: ["triceps"],
        equipment: "barbell",
        category: "strength",
        imagePath: null,
        videoUrl: null,
        animationClip: null,
        defaultCues: [],
        ownerCoachId: null,
      },
    ],
  );
  await mem.store.ensureUser(COACH_A, { displayName: "Ana" });
  await mem.store.updateUser(COACH_A, { isCoach: true });
  await mem.store.ensureUser(COACH_B, { displayName: "Ben" });
  await mem.store.updateUser(COACH_B, { isCoach: true });
  await mem.store.ensureUser(CLIENT_1, { displayName: "Cam" });
  await mem.store.ensureUser(CLIENT_2, { displayName: "Dee" });

  const bench = { id: BENCH_ID };

  // Sync two finished sessions across two consecutive weeks for CLIENT_1.
  await mem.store.syncWorkoutSession(CLIENT_1, {
    id: SESSION_1,
    localDate: "2026-12-03",
    assignmentId: null,
    planDayId: null,
    planDayTitle: "Push A",
    startedAt: "2026-12-03T08:00:00.000Z",
    completedAt: "2026-12-03T08:45:00.000Z",
    updatedAt: "2026-12-03T08:45:00.000Z",
    deletedAt: null,
  });
  await mem.store.syncLoggedSet(CLIENT_1, {
    id: SET_1,
    sessionId: SESSION_1,
    exerciseId: bench.id,
    exercisePosition: 0,
    position: 0,
    setType: "working",
    reps: 8,
    loadKg: 80,
    durationSeconds: null,
    prescribedRepMin: 8,
    prescribedRepMax: 10,
    prescribedLoadKg: 80,
    prescribedRir: 2,
    prescribedDurationSeconds: null,
    swappedFromExerciseId: null,
    completedAt: "2026-12-03T08:10:00.000Z",
    updatedAt: "2026-12-03T08:10:00.000Z",
    deletedAt: null,
  });

  await mem.store.syncWorkoutSession(CLIENT_1, {
    id: SESSION_2,
    localDate: "2026-12-09",
    assignmentId: null,
    planDayId: null,
    planDayTitle: "Push A",
    startedAt: "2026-12-09T08:00:00.000Z",
    completedAt: "2026-12-09T08:50:00.000Z",
    updatedAt: "2026-12-09T08:50:00.000Z",
    deletedAt: null,
  });
  await mem.store.syncLoggedSet(CLIENT_1, {
    id: SET_2,
    sessionId: SESSION_2,
    exerciseId: bench.id,
    exercisePosition: 0,
    position: 0,
    setType: "warmup",
    reps: 10,
    loadKg: 40,
    durationSeconds: null,
    prescribedRepMin: 10,
    prescribedRepMax: 10,
    prescribedLoadKg: 40,
    prescribedRir: null,
    prescribedDurationSeconds: null,
    swappedFromExerciseId: null,
    completedAt: "2026-12-09T08:05:00.000Z",
    updatedAt: "2026-12-09T08:05:00.000Z",
    deletedAt: null,
  });
  await mem.store.syncLoggedSet(CLIENT_1, {
    id: SET_3,
    sessionId: SESSION_2,
    exerciseId: bench.id,
    exercisePosition: 0,
    position: 1,
    setType: "working",
    reps: 8,
    loadKg: 85,
    durationSeconds: null,
    prescribedRepMin: 8,
    prescribedRepMax: 10,
    prescribedLoadKg: 82.5,
    prescribedRir: 2,
    prescribedDurationSeconds: null,
    swappedFromExerciseId: null,
    completedAt: "2026-12-09T08:15:00.000Z",
    updatedAt: "2026-12-09T08:15:00.000Z",
    deletedAt: null,
  });

  const app = createApp({
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => new Date("2026-12-10T02:00:00.000Z"),
  });

  const get = async (as: string | null, clientId = CLIENT_1, date = TODAY) =>
    app.request(`/clients/${clientId}/progress?date=${date}`, {
      headers: as ? { Authorization: `Bearer ${await keys.sign(as)}` } : {},
    });

  return { bench, get };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("GET /clients/:clientId/progress", () => {
  it("requires authentication", async () => {
    expect((await s.get(null)).status).toBe(401);
  });

  it("rejects an invalid date query param", async () => {
    expect((await s.get(CLIENT_1, CLIENT_1, "not-a-date")).status).toBe(422);
  });

  it("denies another client, another coach, and an ended coach relationship", async () => {
    expect((await s.get(CLIENT_2, CLIENT_1)).status).toBe(403);
    expect((await s.get(COACH_B, CLIENT_1)).status).toBe(403);
    // COACH_A's link with CLIENT_2 is ended.
    expect((await s.get(COACH_A, CLIENT_2)).status).toBe(403);
  });

  it("returns streaks, 12-week rhythm, muscle focus, recent PR, and exercise trends for client and active coach", async () => {
    const clientRes = await s.get(CLIENT_1, CLIENT_1);
    expect(clientRes.status).toBe(200);
    const body = (await clientRes.json()) as {
      totalWorkouts: number;
      streak: { current: number; best: number };
      weeks: unknown[];
      muscleSetsThisWeek: { muscle: string; sets: number }[];
      recentPr: { exerciseId: string; kind: string; loadKg: number; previous: number } | null;
      exercises: {
        exerciseId: string;
        bestLoadKg: number;
        sessionCount: number;
        points: unknown[];
      }[];
    };

    expect(body.totalWorkouts).toBe(2);
    expect(body.streak).toEqual({ current: 2, best: 2 });
    expect(body.weeks).toHaveLength(12);
    // Warm-up set excluded: only 1 working chest set this week.
    expect(body.muscleSetsThisWeek).toEqual([{ muscle: "chest", sets: 1 }]);
    expect(body.recentPr).toMatchObject({
      exerciseId: s.bench.id,
      kind: "load",
      loadKg: 85,
      previous: 80,
    });
    expect(body.exercises).toHaveLength(1);
    expect(body.exercises[0]).toMatchObject({
      exerciseId: s.bench.id,
      bestLoadKg: 85,
      sessionCount: 2,
    });
    expect(body.exercises[0]?.points).toHaveLength(2);

    // Active coach can read the same progress.
    const coachRes = await s.get(COACH_A, CLIENT_1);
    expect(coachRes.status).toBe(200);
  });
});
