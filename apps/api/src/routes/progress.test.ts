import { uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// GET /clients/:clientId/progress: client's own workout progress (PRD §3.6, §11).

const TODAY = "2026-12-10"; // Thursday of week 2026-12-07..13

const { callAs, link, models, person } = useTestApp({
  now: () => new Date(`${TODAY}T02:00:00.000Z`),
});

async function setup() {
  const [coachA, coachB] = [await person({ isCoach: true }), await person({ isCoach: true })];
  const [client1, client2] = [await person(), await person()];
  await link(coachA, client1, "active");
  await link(coachB, client2, "active");
  await link(coachA, client2, "ended");
  const bench = await models.Exercise.select("id").create({
    name: "Barbell Bench Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps"],
    equipment: "barbell",
    defaultCues: [],
  });

  // Two finished workouts in consecutive weeks for Client 1.
  const workout = (
    localDate: string,
    sets: { setType: string; reps: number; loadKg: number }[],
  ) => {
    const sessionId = uuidv7();
    const at = `${localDate}T08:45:00.000Z`;
    const stamps = { completedAt: at, updatedAt: at, deletedAt: null };
    return [
      {
        kind: "workoutSession",
        id: sessionId,
        localDate,
        assignmentId: null,
        planDayId: null,
        planDayTitle: "Push A",
        startedAt: `${localDate}T08:00:00.000Z`,
        ...stamps,
      },
      ...sets.map((set, position) => ({
        kind: "loggedSet",
        id: uuidv7(),
        sessionId,
        exerciseId: bench.id,
        exercisePosition: 0,
        position,
        prescribedRepMin: 8,
        prescribedRepMax: 10,
        prescribedLoadKg: 80,
        prescribedRir: 2,
        ...set,
        ...stamps,
      })),
    ];
  };
  const synced = await client1.call("POST", "/sync", {
    records: [
      ...workout("2026-12-03", [{ setType: "working", reps: 8, loadKg: 80 }]),
      ...workout("2026-12-09", [
        { setType: "warmup", reps: 10, loadKg: 40 },
        { setType: "working", reps: 8, loadKg: 85 },
      ]),
    ],
  });
  expect(synced.status).toBe(200);
  return {
    bench,
    client1: client1.id,
    client2: client2.id,
    coachA: coachA.id,
    coachB: coachB.id,
  };
}

const get = (as: string | undefined, clientId = s.client1, date = TODAY) =>
  callAs("GET", `/clients/${clientId}/progress?date=${date}`, as);

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("GET /clients/:clientId/progress", () => {
  it("requires authentication", async () => {
    expect((await get(undefined)).status).toBe(401);
  });

  it("rejects an invalid date query param", async () => {
    expect((await get(s.client1, s.client1, "not-a-date")).status).toBe(422);
  });

  it("denies another client, another coach, and an ended coach relationship", async () => {
    expect((await get(s.client2, s.client1)).status).toBe(403);
    expect((await get(s.coachB, s.client1)).status).toBe(403);
    // s.coachA's link with s.client2 is ended.
    expect((await get(s.coachA, s.client2)).status).toBe(403);
  });

  it("stays open to the client after their coaching ended", async () => {
    await callAs("DELETE", `/me/coaches/${s.coachA}`, s.client1);
    const res = await get(s.client1, s.client1);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ totalWorkouts: 2 });
    const past = await callAs("GET", `/clients/${s.client1}/sessions`, s.client1);
    expect(past.status).toBe(200);
  });

  it("returns streaks, 12-week rhythm, muscle focus, recent PR, and exercise trends for client and active coach", async () => {
    const clientRes = await get(s.client1, s.client1);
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
    const coachRes = await get(s.coachA, s.client1);
    expect(coachRes.status).toBe(200);
  });
});
