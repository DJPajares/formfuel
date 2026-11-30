import { uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../create-app";
import {
  CLIENT_1,
  CLIENT_2,
  COACH_A,
  COACH_B,
  type MemoryExercise,
  memoryStore,
  testKeys,
} from "../test-support";

// Live workout mode (PRD §9) and its offline sync (PRD §20.1).

const EX_PRESS = "0193a8f0-0000-7000-8000-000000000101";
const EX_PRIVATE = "0193a8f0-0000-7000-8000-000000000102";
const EX_DB_PRESS = "0193a8f0-0000-7000-8000-000000000103";
const EXERCISES: MemoryExercise[] = [
  {
    id: EX_PRESS,
    name: "Overhead Press",
    primaryMuscles: ["frontDelts"],
    secondaryMuscles: [],
    equipment: "barbell",
    imagePath: "overhead-press.svg",
    videoUrl: null,
    defaultCues: ["Brace"],
    ownerCoachId: null,
  },
  {
    id: EX_PRIVATE,
    name: "Another coach's drill",
    primaryMuscles: ["frontDelts"],
    secondaryMuscles: [],
    equipment: "barbell",
    imagePath: null,
    videoUrl: null,
    defaultCues: [],
    ownerCoachId: COACH_B,
  },
  {
    id: EX_DB_PRESS,
    name: "Dumbbell Shoulder Press",
    primaryMuscles: ["frontDelts"],
    secondaryMuscles: [],
    equipment: "dumbbell",
    imagePath: null,
    videoUrl: null,
    defaultCues: [],
    ownerCoachId: null,
  },
];
const TODAY = "2026-11-30";

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore(
    [
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_A, clientId: CLIENT_2, status: "active" },
      // Coached Client 1 once: no access now.
      { coachId: COACH_B, clientId: CLIENT_1, status: "ended" },
    ],
    EXERCISES,
  );
  for (const [id, isCoach] of [
    [COACH_A, true],
    [COACH_B, true],
    [CLIENT_1, false],
    [CLIENT_2, false],
  ] as const) {
    mem.users.set(id, { id, displayName: id, unitPreference: "kg", isCoach });
  }
  const app = createApp({
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => new Date("2026-11-30T02:00:00Z"),
  });
  const call = async (method: string, path: string, as: string, body?: unknown) => {
    const headers: Record<string, string> = { Authorization: `Bearer ${await keys.sign(as)}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return app.request(path, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  };

  // A one-day plan with a warm-up and two working sets, assigned to Client 1.
  const created = await call("POST", "/plans", COACH_A, { title: "Press", weeklyTarget: 2 });
  const { id: planId } = (await created.json()) as { id: string };
  const saved = await call("PUT", `/plans/${planId}`, COACH_A, {
    title: "Press",
    description: null,
    weeklyTarget: 2,
    days: [
      {
        title: "Push",
        description: null,
        exercises: [
          {
            exerciseId: EX_PRESS,
            restSeconds: 90,
            cues: [],
            sets: [
              { setType: "warmup", repMin: 10, repMax: 10, targetLoadKg: 20, targetRir: null },
              { setType: "working", repMin: 6, repMax: 8, targetLoadKg: 40, targetRir: 2 },
              { setType: "working", repMin: 6, repMax: 8, targetLoadKg: 40, targetRir: 2 },
            ],
          },
        ],
      },
    ],
  });
  const plan = (await saved.json()) as { days: { id: string }[] };
  const assigned = await call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, { planId });
  const { id: assignmentId } = (await assigned.json()) as { id: string };
  const anonymous = (path: string) => app.request(path);
  return { mem, call, anonymous, dayId: plan.days[0]!.id, assignmentId };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

const dayPath = (clientId: string, dayId: string) => `/clients/${clientId}/workout-days/${dayId}`;

function session(overrides: Record<string, unknown> = {}) {
  return {
    kind: "workoutSession",
    id: "0193a8f0-5000-7000-8000-000000000001",
    localDate: TODAY,
    assignmentId: s.assignmentId,
    planDayId: s.dayId,
    planDayTitle: "Push",
    startedAt: "2026-11-30T01:00:00.000Z",
    completedAt: null,
    updatedAt: "2026-11-30T01:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

function loggedSet(position: number, overrides: Record<string, unknown> = {}) {
  return {
    kind: "loggedSet",
    id: `0193a8f0-6000-7000-8000-00000000000${position}`,
    sessionId: "0193a8f0-5000-7000-8000-000000000001",
    exerciseId: EX_PRESS,
    exercisePosition: 0,
    position,
    setType: position === 0 ? "warmup" : "working",
    reps: 8,
    loadKg: 42.5,
    prescribedRepMin: 6,
    prescribedRepMax: 8,
    prescribedLoadKg: 40,
    prescribedRir: 2,
    completedAt: `2026-11-30T01:0${position + 1}:00.000Z`,
    updatedAt: `2026-11-30T01:0${position + 1}:00.000Z`,
    deletedAt: null,
    ...overrides,
  };
}

const sync = (as: string, records: unknown[]) => s.call("POST", "/sync", as, { records });
const statuses = async (res: Response) =>
  ((await res.json()) as { results: { status: string }[] }).results.map((r) => r.status);

describe("GET /clients/{clientId}/workout-days/{dayId}", () => {
  it("gives the client the day with cues falling back to the library's", async () => {
    const res = await s.call("GET", dayPath(CLIENT_1, s.dayId), CLIENT_1);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      assignmentId: s.assignmentId,
      dayId: s.dayId,
      title: "Push",
      exercises: [
        {
          exerciseId: EX_PRESS,
          name: "Overhead Press",
          imagePath: "overhead-press.svg",
          cues: ["Brace"],
          sets: [{ setType: "warmup" }, { repMin: 6, targetLoadKg: 40 }, { position: 2 }],
        },
      ],
      previousSets: [],
      recordSets: [],
    });
  });

  it("suggests swaps sharing a primary muscle, never another coach's private exercise", async () => {
    const res = await s.call("GET", dayPath(CLIENT_1, s.dayId), CLIENT_1);
    const day = (await res.json()) as { exercises: { alternatives: { id: string }[] }[] };
    expect(day.exercises[0]!.alternatives.map((a) => a.id)).toEqual([EX_DB_PRESS]);
  });

  it("is only for the client, and only for a day of their active plan", async () => {
    expect((await s.call("GET", dayPath(CLIENT_1, s.dayId), COACH_A)).status).toBe(403);
    expect((await s.call("GET", dayPath(CLIENT_1, s.dayId), CLIENT_2)).status).toBe(403);
    // Client 2 has no plan with this day.
    expect((await s.call("GET", dayPath(CLIENT_2, s.dayId), CLIENT_2)).status).toBe(404);
    expect((await s.call("GET", dayPath(CLIENT_1, uuidv7()), CLIENT_1)).status).toBe(404);
  });

  it("returns the sets of the last finished session that logged each exercise", async () => {
    const older = "0193a8f0-5000-7000-8000-000000000002";
    const inProgress = "0193a8f0-5000-7000-8000-000000000003";
    const done = "2026-11-30T01:40:00.000Z";
    await sync(CLIENT_1, [
      session({ completedAt: done, updatedAt: done }),
      session({ id: older, startedAt: "2026-11-20T01:00:00.000Z", completedAt: done }),
      session({ id: inProgress, startedAt: "2026-11-30T02:00:00.000Z" }),
      loggedSet(1, {
        id: uuidv7(),
        sessionId: inProgress,
        reps: 3,
        completedAt: "2026-11-30T02:01:00.000Z",
      }),
      loggedSet(1),
      loggedSet(2, { reps: 7 }),
      loggedSet(1, {
        id: uuidv7(),
        sessionId: older,
        reps: 5,
        completedAt: "2026-11-20T01:05:00.000Z",
      }),
    ]);
    const res = await s.call("GET", dayPath(CLIENT_1, s.dayId), CLIENT_1);
    const { previousSets } = (await res.json()) as { previousSets: { reps: number }[] };
    expect(previousSets.map((set) => set.reps).toSorted()).toEqual([7, 8]);
  });

  it("returns the best working sets of finished sessions, for PRs", async () => {
    const inProgress = "0193a8f0-5000-7000-8000-000000000003";
    const done = "2026-11-30T01:40:00.000Z";
    await sync(CLIENT_1, [
      session({ completedAt: done, updatedAt: done }),
      session({ id: inProgress, startedAt: "2026-11-30T02:00:00.000Z" }),
      loggedSet(1, { reps: 8 }),
      loggedSet(2, { reps: 15 }),
      loggedSet(0, { setType: "warmup", reps: 20 }),
      loggedSet(1, { id: uuidv7(), sessionId: inProgress, reps: 30 }),
      // The swap candidate counts too.
      loggedSet(1, { id: uuidv7(), position: 3, exerciseId: EX_DB_PRESS, loadKg: 20, reps: 10 }),
    ]);
    // Another client's finished sets of the same exercise never count.
    const theirs = "0193a8f0-5000-7000-8000-000000000009";
    await sync(CLIENT_2, [
      session({ id: theirs, assignmentId: null, planDayId: null, completedAt: done }),
      loggedSet(1, { id: uuidv7(), sessionId: theirs, reps: 40 }),
    ]);
    const res = await s.call("GET", dayPath(CLIENT_1, s.dayId), CLIENT_1);
    const { recordSets } = (await res.json()) as {
      recordSets: { exerciseId: string; reps: number }[];
    };
    // Most reps at the load (15), and the most within the estimated-1RM range (8). Never the
    // warm-up or the session in progress.
    expect(
      recordSets
        .map((set) => `${set.exerciseId === EX_PRESS ? "press" : "db"}:${set.reps}`)
        .toSorted(),
    ).toEqual(["db:10", "press:15", "press:8"]);
  });
});

describe("syncing a workout", () => {
  it("keeps a swapped set on the performed exercise and records the plan's", async () => {
    await sync(CLIENT_1, [session()]);
    const swapped = loggedSet(1, { exerciseId: EX_DB_PRESS, swappedFromExerciseId: EX_PRESS });
    expect(await statuses(await sync(CLIENT_1, [swapped]))).toEqual(["applied"]);
    expect(s.mem.loggedSets.get(swapped.id)).toMatchObject({
      exerciseId: EX_DB_PRESS,
      swappedFromExerciseId: EX_PRESS,
    });
    // An older app that doesn't send the field logs an unswapped set.
    expect(await statuses(await sync(CLIENT_1, [loggedSet(2)]))).toEqual(["applied"]);
    expect([...s.mem.loggedSets.values()].at(-1)!.swappedFromExerciseId).toBeNull();
    // Neither side may be another coach's private exercise.
    const sneaky = loggedSet(0, { exerciseId: EX_DB_PRESS, swappedFromExerciseId: EX_PRIVATE });
    expect(await statuses(await sync(CLIENT_1, [sneaky]))).toEqual(["forbidden"]);
  });

  it("stores a session and its sets in one batch, sets listed first", async () => {
    const res = await sync(CLIENT_1, [loggedSet(0), loggedSet(1), session()]);
    expect(res.status).toBe(200);
    expect(await statuses(res)).toEqual(["applied", "applied", "applied"]);
    expect(s.mem.loggedSets.size).toBe(2);
  });

  it("is a no-op when the same batch is replayed", async () => {
    const batch = [session(), loggedSet(0), loggedSet(1), loggedSet(2)];
    await sync(CLIENT_1, batch);
    const before = structuredClone([...s.mem.loggedSets.values()]);
    const sessionsBefore = s.mem.sessions.length;

    const replay = await sync(CLIENT_1, batch);
    expect(await statuses(replay)).toEqual(["stale", "stale", "stale", "stale"]);
    expect([...s.mem.loggedSets.values()]).toEqual(before);
    expect(s.mem.sessions.length).toBe(sessionsBefore);
  });

  it("keeps the latest change of a set, and a finished session counts for the week", async () => {
    await sync(CLIENT_1, [session(), loggedSet(1)]);
    const edited = loggedSet(1, { reps: 6, updatedAt: "2026-11-30T01:30:00.000Z" });
    expect(await statuses(await sync(CLIENT_1, [edited]))).toEqual(["applied"]);
    expect(await statuses(await sync(CLIENT_1, [loggedSet(1)]))).toEqual(["stale"]);
    expect(s.mem.loggedSets.get(edited.id)!.reps).toBe(6);

    const done = "2026-11-30T01:40:00.000Z";
    await sync(CLIENT_1, [session({ completedAt: done, updatedAt: done })]);
    const overview = await s.call("GET", `/clients/${CLIENT_1}/assignment?date=${TODAY}`, CLIENT_1);
    expect(await overview.json()).toMatchObject({
      assignment: { week: { completed: 1, target: 2 } },
    });
  });

  it("asks the device to retry a set whose session hasn't arrived", async () => {
    expect(await statuses(await sync(CLIENT_1, [loggedSet(0)]))).toEqual(["retry"]);
    expect(s.mem.loggedSets.size).toBe(0);
  });

  it("refuses another client's session and sets in it", async () => {
    await sync(CLIENT_1, [session(), loggedSet(0)]);
    const hijack = await sync(CLIENT_2, [
      session({ updatedAt: "2026-11-30T03:00:00.000Z" }),
      loggedSet(0, { reps: 1, updatedAt: "2026-11-30T03:00:00.000Z" }),
      loggedSet(1, { id: uuidv7() }),
    ]);
    expect(await statuses(hijack)).toEqual(["forbidden", "forbidden", "forbidden"]);
    expect(s.mem.loggedSets.size).toBe(1);
    expect([...s.mem.loggedSets.values()][0]!.reps).toBe(8);
  });

  it("drops links to an assignment or day that isn't the client's", async () => {
    await sync(CLIENT_2, [session({ id: uuidv7() })]);
    const stored = s.mem.sessions.find((x) => x.clientId === CLIENT_2)!;
    expect(stored).toMatchObject({ assignmentId: null, planDayId: null });
  });

  it("refuses a set for an exercise that doesn't exist, and invalid values", async () => {
    await sync(CLIENT_1, [session()]);
    expect(await statuses(await sync(CLIENT_1, [loggedSet(0, { exerciseId: uuidv7() })]))).toEqual([
      "forbidden",
    ]);
    // Another coach's private exercise the client was never given.
    expect(
      await statuses(await sync(CLIENT_1, [loggedSet(0, { exerciseId: EX_PRIVATE })])),
    ).toEqual(["forbidden"]);
    expect((await sync(CLIENT_1, [loggedSet(0, { reps: -1 })])).status).toBe(422);
    expect((await sync(CLIENT_1, [loggedSet(0, { loadKg: 5000 })])).status).toBe(422);
    // The heaviest target a plan accepts still syncs once it's pre-filled and logged.
    expect(
      await statuses(
        await sync(CLIENT_1, [loggedSet(0, { loadKg: 2000, prescribedLoadKg: 2000 })]),
      ),
    ).toEqual(["applied"]);
    expect((await sync(CLIENT_1, [loggedSet(0, { clientId: CLIENT_2 })])).status).toBe(422);
    // Prescribed rep range must satisfy the DB check constraint (prescribedRepMax >= prescribedRepMin).
    expect(
      (await sync(CLIENT_1, [loggedSet(0, { prescribedRepMin: 10, prescribedRepMax: 8 })])).status,
    ).toBe(422);
  });
});

const food = (id: string, localDate: string) => ({
  kind: "foodEntry",
  id,
  localDate,
  name: "Oats",
  kcal: 389,
  proteinG: 16.9,
  carbsG: 66.3,
  fatG: 6.9,
  updatedAt: "2026-11-30T01:00:00.000Z",
  deletedAt: null,
});

describe("GET /coach/clients/activity", () => {
  it("gives the coach each client's week: sessions vs target, last session, food days", async () => {
    const done = "2026-11-30T01:40:00.000Z";
    await sync(CLIENT_1, [
      // Monday of the week holding 2026-12-03, and the Sunday before it (last week).
      session({ localDate: "2026-11-30", completedAt: done, updatedAt: done }),
      session({ id: uuidv7(), localDate: "2026-11-29", completedAt: done, updatedAt: done }),
      // Started, never finished: not counted.
      session({ id: uuidv7(), localDate: "2026-12-01" }),
      food(uuidv7(), "2026-11-30"),
      food(uuidv7(), "2026-11-30"),
      food(uuidv7(), "2026-12-02"),
      food(uuidv7(), "2026-11-29"),
    ]);
    const res = await s.call("GET", "/coach/clients/activity?date=2026-12-03", COACH_A);
    expect(res.status).toBe(200);
    const clients = (await res.json()) as { clientId: string }[];
    expect(clients.map((c) => c.clientId).toSorted()).toEqual([CLIENT_1, CLIENT_2].toSorted());
    expect(clients.find((c) => c.clientId === CLIENT_1)).toEqual({
      clientId: CLIENT_1,
      week: { completed: 1, target: 2 },
      lastSessionDate: "2026-11-30",
      foodLogDays: 2,
    });
    expect(clients.find((c) => c.clientId === CLIENT_2)).toEqual({
      clientId: CLIENT_2,
      week: { completed: 0, target: null },
      lastSessionDate: null,
      foodLogDays: 0,
    });
  });

  it("is only for coaches, and only lists their active clients", async () => {
    expect((await s.call("GET", "/coach/clients/activity?date=2026-12-03", CLIENT_1)).status).toBe(
      403,
    );
    expect((await s.anonymous("/coach/clients/activity?date=2026-12-03")).status).toBe(401);
    // Coach B's link to Client 1 has ended.
    const res = await s.call("GET", "/coach/clients/activity?date=2026-12-03", COACH_B);
    expect(await res.json()).toEqual([]);
    expect((await s.call("GET", "/coach/clients/activity?date=soon", COACH_A)).status).toBe(422);
  });
});

const history = (clientId: string, as: string, query = "") =>
  s.call("GET", `/clients/${clientId}/sessions${query}`, as);

async function twoSessions() {
  const second = "0193a8f0-5000-7000-8000-000000000004";
  await sync(CLIENT_1, [
    session({ completedAt: "2026-11-23T01:40:00.000Z", localDate: "2026-11-23" }),
    loggedSet(0),
    loggedSet(1, { reps: 8, loadKg: 40 }),
    session({
      id: second,
      localDate: "2026-11-30",
      startedAt: "2026-11-30T01:00:00.000Z",
      completedAt: "2026-11-30T01:45:00.000Z",
    }),
    loggedSet(1, { id: uuidv7(), sessionId: second, reps: 8, loadKg: 42.5 }),
    // Swapped in: performed the dumbbell press instead.
    loggedSet(2, {
      id: uuidv7(),
      sessionId: second,
      exerciseId: EX_DB_PRESS,
      swappedFromExerciseId: EX_PRESS,
      reps: 10,
      loadKg: 16,
    }),
  ]);
}

describe("GET /clients/{clientId}/sessions", () => {
  it("gives the coach finished sessions, newest first, logged vs prescribed, with PRs", async () => {
    await twoSessions();
    const res = await history(CLIENT_1, COACH_A);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      sessions: { localDate: string; volumeKg: number; prs: unknown[]; sets: unknown[] }[];
      nextBefore: string | null;
    };
    expect(body.nextBefore).toBeNull();
    expect(body.sessions.map((x) => x.localDate)).toEqual(["2026-11-30", "2026-11-23"]);
    const [latest, first] = body.sessions;
    expect(latest!.sets).toEqual([
      expect.objectContaining({
        exerciseName: "Overhead Press",
        swappedFromName: null,
        reps: 8,
        loadKg: 42.5,
        prescribedRepMin: 6,
        prescribedRepMax: 8,
        prescribedLoadKg: 40,
        prescribedRir: 2,
      }),
      expect.objectContaining({
        exerciseName: "Dumbbell Shoulder Press",
        swappedFromName: "Overhead Press",
      }),
    ]);
    expect(latest!.volumeKg).toBe(42.5 * 8 + 16 * 10);
    // Heavier than last week; the dumbbell press has no history yet. Warm-ups don't count.
    expect(latest!.prs).toEqual([
      expect.objectContaining({ exerciseId: EX_PRESS, kind: "load", value: 42.5, previous: 40 }),
      expect.objectContaining({ exerciseId: EX_PRESS, kind: "e1rm" }),
    ]);
    expect(first!.prs).toEqual([]);
    expect(first!.volumeKg).toBe(40 * 8);
  });

  it("is for the client and their active coach only", async () => {
    await twoSessions();
    expect((await s.anonymous(`/clients/${CLIENT_1}/sessions`)).status).toBe(401);
    expect((await history(CLIENT_1, CLIENT_1)).status).toBe(200);
    expect((await history(CLIENT_1, CLIENT_2)).status).toBe(403);
    // An ended relationship gives no access.
    expect((await history(CLIENT_1, COACH_B)).status).toBe(403);
    expect((await history(CLIENT_2, COACH_B)).status).toBe(403);
    expect((await history(CLIENT_1, COACH_A, "?before=yesterday")).status).toBe(422);
  });

  it("pages with before, and leaves out unfinished sessions", async () => {
    await twoSessions();
    await sync(CLIENT_1, [
      session({ id: uuidv7(), localDate: "2026-11-30", startedAt: "2026-11-30T03:00:00.000Z" }),
    ]);
    // A full page says where the next one starts.
    await sync(
      CLIENT_1,
      Array.from({ length: 4 }, (_, i) =>
        session({
          id: uuidv7(),
          localDate: `2026-11-1${i}`,
          startedAt: `2026-11-1${i}T01:00:00.000Z`,
          completedAt: `2026-11-1${i}T01:30:00.000Z`,
        }),
      ),
    );
    const first = (await (await history(CLIENT_1, COACH_A)).json()) as {
      sessions: unknown[];
      nextBefore: string | null;
    };
    expect(first.sessions).toHaveLength(5);
    expect(first.nextBefore).toBe("2026-11-11T01:30:00.000Z");
    const res = await history(CLIENT_1, COACH_A, "?before=2026-11-30T01:45:00.000Z");
    const body = (await res.json()) as { sessions: { localDate: string }[] };
    expect(body.sessions.map((x) => x.localDate)).toEqual([
      "2026-11-23",
      "2026-11-13",
      "2026-11-12",
      "2026-11-11",
      "2026-11-10",
    ]);
  });
});
