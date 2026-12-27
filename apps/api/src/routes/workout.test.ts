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
  noServices,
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
    secondaryMuscles: ["triceps"],
    equipment: "barbell",
    imagePath: "overhead-press.svg",
    videoUrl: null,
    animationClip: null,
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
    animationClip: null,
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
    animationClip: null,
    defaultCues: [],
    ownerCoachId: null,
  },
];
const TODAY = "2026-11-30";

/** The server's clock; a test may move it. */
let clock = new Date("2026-11-30T02:00:00Z");

async function setup() {
  clock = new Date("2026-11-30T02:00:00Z");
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
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => clock,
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
        description: "Shoulders first, heavy and slow",
        exercises: [
          {
            exerciseId: EX_PRESS,
            restSeconds: 90,
            activeRest: true,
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
  expect(saved.status).toBe(200);
  const assigned = await call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, { planId });
  const { id: assignmentId, planId: copyId } = (await assigned.json()) as {
    id: string;
    planId: string;
  };
  // The client follows their own copy of the plan (PRD §8.5).
  const copy = await call("GET", `/plans/${copyId}`, COACH_A);
  const plan = (await copy.json()) as { days: { id: string }[] };
  const anonymous = (path: string) => app.request(path);
  return { mem, call, anonymous, dayId: plan.days[0]!.id, assignmentId, clientPlanId: copyId };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

const dayPath = (clientId: string, dayId: string) => `/clients/${clientId}/workout-days/${dayId}`;

/** What Client 1's workout day says of last time. */
const lastSets = async () => {
  const res = await s.call("GET", dayPath(CLIENT_1, s.dayId), CLIENT_1);
  return ((await res.json()) as { previousSets: object[] }).previousSets;
};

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
      description: "Shoulders first, heavy and slow",
      exercises: [
        {
          exerciseId: EX_PRESS,
          name: "Overhead Press",
          imagePath: "overhead-press.svg",
          secondaryMuscles: ["triceps"],
          cues: ["Brace"],
          activeRest: true,
          sets: [{ setType: "warmup" }, { repMin: 6, targetLoadKg: 40 }, { position: 2 }],
        },
      ],
      previousSets: [],
      recordSets: [],
    });
  });

  it("keeps active rest through the save and the client's copy of the plan", async () => {
    const copy = await s.call("GET", `/plans/${s.clientPlanId}`, COACH_A);
    const plan = (await copy.json()) as { days: { exercises: { activeRest: boolean }[] }[] };
    expect(plan.days[0]!.exercises[0]!.activeRest).toBe(true);
  });

  it("suggests swaps sharing a primary muscle, never another coach's private exercise", async () => {
    const res = await s.call("GET", dayPath(CLIENT_1, s.dayId), CLIENT_1);
    const day = (await res.json()) as {
      exercises: { alternatives: { id: string; equipment?: string }[] }[];
    };
    expect(
      day.exercises[0]!.alternatives.map((a) => ({ id: a.id, equipment: a.equipment })),
    ).toEqual([{ id: EX_DB_PRESS, equipment: "dumbbell" }]);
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
    const { previousSets } = (await res.json()) as {
      previousSets: { reps: number; setType: string }[];
    };
    expect(previousSets.map((set) => set.reps).toSorted()).toEqual([7, 8]);
    // The guide's "best set last time" skips warm-ups, so each set carries its type.
    expect(previousSets.every((set) => typeof set.setType === "string")).toBe(true);
  });

  it("sends what the plan asked for last time, and whether pain was flagged there", async () => {
    const done = "2026-11-30T01:40:00.000Z";
    await sync(CLIENT_1, [session({ completedAt: done, updatedAt: done }), loggedSet(1)]);
    expect(await lastSets()).toMatchObject([
      { prescribedLoadKg: 40, prescribedRepMin: 6, prescribedRepMax: 8, pain: false },
    ]);

    // Pain on another exercise, and a plain note, say nothing about this one.
    await sync(CLIENT_1, [painFlag({ subjectPosition: 1 }), note({ id: uuidv7() })]);
    expect(await lastSets()).toMatchObject([{ pain: false }]);
    await sync(CLIENT_1, [painFlag({ id: uuidv7() })]);
    const sets = await lastSets();
    expect(sets).toMatchObject([{ pain: true }]);
    // Only that there was pain, never what the client wrote.
    expect(JSON.stringify(sets)).not.toContain("shoulder");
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

const lastPath = (clientId: string) => `/clients/${clientId}/exercises/${EX_PRESS}/last`;

const openPath = (known = "") => `/clients/${CLIENT_1}/open-workouts${known && `?known=${known}`}`;

const openWorkouts = async (known?: string) =>
  (
    (await (await s.call("GET", openPath(known), CLIENT_1)).json()) as {
      workouts: { session: { id: string; completedAt: string | null }; sets: { id: string }[] }[];
    }
  ).workouts;

describe("GET /clients/{clientId}/open-workouts", () => {
  const ID = "0193a8f0-5000-7000-8000-000000000001";

  it("gives the workout in progress with its sets, undone ones too", async () => {
    await sync(CLIENT_1, [
      session(),
      loggedSet(0),
      loggedSet(1, { deletedAt: "2026-11-30T01:02:00.000Z" }),
    ]);
    const workouts = await openWorkouts();
    expect(workouts).toHaveLength(1);
    expect(workouts[0]).toMatchObject({
      session: { id: ID, planDayId: s.dayId, completedAt: null },
      sets: [{ position: 0, reps: 8, deletedAt: null }, { position: 1 }],
    });
  });

  it("tells a device what became of the one it has open, and offers nothing else closed", async () => {
    await sync(CLIENT_1, [session({ completedAt: "2026-11-30T01:30:00.000Z" })]);
    expect(await openWorkouts()).toEqual([]);
    expect((await openWorkouts(ID))[0]?.session.completedAt).toBe("2026-11-30T01:30:00.000Z");
  });

  it("leaves out one started more than a week ago", async () => {
    await sync(CLIENT_1, [session()]);
    clock = new Date("2026-12-08T02:00:00Z");
    expect(await openWorkouts()).toEqual([]);
  });

  it("is only for the client", async () => {
    await sync(CLIENT_1, [session()]);
    expect((await s.call("GET", openPath(), COACH_A)).status).toBe(403);
    expect((await s.call("GET", openPath(), CLIENT_2)).status).toBe(403);
    expect((await s.anonymous(openPath())).status).toBe(401);
    // Naming someone else's workout shows nothing.
    const other = await s.call("GET", `/clients/${CLIENT_2}/open-workouts?known=${ID}`, CLIENT_2);
    expect(await other.json()).toEqual({ workouts: [] });
  });
});

describe("GET /clients/{clientId}/exercises/{exerciseId}/last", () => {
  it("gives the coach the sets of the client's last finished session with the exercise", async () => {
    const older = "0193a8f0-5000-7000-8000-000000000002";
    const inProgress = "0193a8f0-5000-7000-8000-000000000003";
    const done = "2026-11-30T01:40:00.000Z";
    await sync(CLIENT_1, [
      session({ completedAt: done, updatedAt: done }),
      session({
        id: older,
        localDate: "2026-11-20",
        startedAt: "2026-11-20T01:00:00.000Z",
        completedAt: done,
      }),
      session({ id: inProgress, startedAt: "2026-11-30T02:00:00.000Z" }),
      loggedSet(2, { reps: 7 }),
      loggedSet(0),
      loggedSet(1, { id: uuidv7(), sessionId: older, reps: 5 }),
      loggedSet(1, {
        id: uuidv7(),
        sessionId: inProgress,
        completedAt: "2026-11-30T02:01:00.000Z",
      }),
    ]);
    const res = await s.call("GET", lastPath(CLIENT_1), COACH_A);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      last: {
        localDate: TODAY,
        sets: [
          { setType: "warmup", reps: 8, loadKg: 42.5, durationSeconds: null },
          { setType: "working", reps: 7, loadKg: 42.5, durationSeconds: null },
        ],
      },
    });
  });

  it("ignores deleted sessions and sets, and other clients' sessions", async () => {
    const deletedSession = "0193a8f0-5000-7000-8000-000000000004";
    const otherClient = "0193a8f0-5000-7000-8000-000000000005";
    const done = "2026-11-30T01:40:00.000Z";
    const later = "2026-11-30T03:00:00.000Z";
    await sync(CLIENT_1, [
      session({ completedAt: done, updatedAt: done }),
      loggedSet(1, { reps: 6 }),
      loggedSet(2, { reps: 9, deletedAt: done }),
      session({ id: deletedSession, startedAt: later, completedAt: later, deletedAt: later }),
      loggedSet(1, { id: uuidv7(), sessionId: deletedSession, reps: 1, completedAt: later }),
    ]);
    await sync(CLIENT_2, [
      session({ id: otherClient, startedAt: later, completedAt: later, updatedAt: later }),
      loggedSet(1, { id: uuidv7(), sessionId: otherClient, reps: 2, completedAt: later }),
    ]);
    const res = await s.call("GET", lastPath(CLIENT_1), COACH_A);
    const { last } = (await res.json()) as { last: { sets: { reps: number }[] } };
    expect(last.sets.map((set) => set.reps)).toEqual([6]);
  });

  it("is null when the client has never logged it", async () => {
    const res = await s.call("GET", lastPath(CLIENT_1), COACH_A);
    expect(await res.json()).toEqual({ last: null });
  });

  it("is only for the client's active coach", async () => {
    // A former coach, another coach, and the client themselves (not in solo mode).
    expect((await s.call("GET", lastPath(CLIENT_1), COACH_B)).status).toBe(403);
    expect((await s.call("GET", lastPath(CLIENT_1), CLIENT_2)).status).toBe(403);
    expect((await s.call("GET", lastPath(CLIENT_1), CLIENT_1)).status).toBe(403);
    expect((await s.anonymous(lastPath(CLIENT_1))).status).toBe(401);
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

  it("keeps a finished workout from a device that still shows it open", async () => {
    const done = "2026-11-30T02:00:00.000Z";
    const later = "2026-11-30T03:00:00.000Z";
    const pulse = { readinessEnergy: 4, readinessSoreness: 2 };
    await sync(CLIENT_1, [session(pulse), loggedSet(1)]);
    const finish = session({
      completedAt: done,
      updatedAt: done,
      readinessEnergy: null,
      readinessSoreness: null,
    });
    expect(await statuses(await sync(CLIENT_1, [finish]))).toEqual(["applied"]);
    const late = [
      session({ updatedAt: later }),
      session({ updatedAt: later, deletedAt: later }),
      loggedSet(1, { updatedAt: later, deletedAt: later }),
    ];
    expect(await statuses(await sync(CLIENT_1, late))).toEqual(["stale", "stale", "stale"]);
    expect((await openWorkouts(session().id))[0]).toMatchObject({
      session: { completedAt: done, deletedAt: null, ...pulse },
      sets: [{ deletedAt: null }],
    });
    // One of two sets logged for the same place still goes.
    const twin = loggedSet(1, { id: "0193a8f0-6000-7000-8000-000000000009" });
    const removed = { ...twin, updatedAt: later, deletedAt: later };
    await sync(CLIENT_1, [twin]);
    expect(await statuses(await sync(CLIENT_1, [removed]))).toEqual(["applied"]);
  });

  it("keeps a cancelled workout from a device that still shows it open, unless it finishes it", async () => {
    const cancelled = "2026-11-30T02:00:00.000Z";
    const later = "2026-11-30T03:00:00.000Z";
    await sync(CLIENT_1, [session(), session({ updatedAt: cancelled, deletedAt: cancelled })]);
    const tap = session({ updatedAt: later, readinessEnergy: 4 });
    expect(await statuses(await sync(CLIENT_1, [tap]))).toEqual(["stale"]);
    expect((await openWorkouts(session().id))[0]).toMatchObject({
      session: { deletedAt: cancelled, readinessEnergy: null },
    });
    const finish = session({ updatedAt: later, completedAt: later });
    expect(await statuses(await sync(CLIENT_1, [finish]))).toEqual(["applied"]);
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
      hasPlan: true,
      calendar: null,
      week: { completed: 1, target: 2 },
      lastSessionDate: "2026-11-30",
      foodLogDays: 2,
      openPainFlags: 0,
    });
    expect(clients.find((c) => c.clientId === CLIENT_2)).toEqual({
      clientId: CLIENT_2,
      hasPlan: false,
      calendar: null,
      week: { completed: 0, target: null },
      lastSessionDate: null,
      foodLogDays: 0,
      openPainFlags: 0,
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

  it("stays the same when the coach deletes the plan (PRD §5)", async () => {
    await twoSessions();
    const before = await (await history(CLIENT_1, CLIENT_1)).json();
    // Only its owner can.
    const path = `/plans/${s.clientPlanId}`;
    expect((await s.call("DELETE", path, COACH_B)).status).toBe(404);
    expect((await s.call("DELETE", path, COACH_A)).status).toBe(204);
    expect(await (await history(CLIENT_1, CLIENT_1)).json()).toEqual(before);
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

// In-context feedback (PRD §15) and the readiness pulse (PRD §16).

const SESSION_ID = "0193a8f0-5000-7000-8000-000000000001";

function note(overrides: Record<string, unknown> = {}) {
  return {
    kind: "note",
    id: "0193a8f0-7000-7000-8000-000000000001",
    subject: "loggedExercise",
    subjectId: SESSION_ID,
    subjectPosition: 0,
    noteKind: "note",
    body: "Left shoulder pinched on the last rep",
    updatedAt: "2026-11-30T01:10:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}
const painFlag = (overrides: Record<string, unknown> = {}) =>
  note({ noteKind: "pain", ...overrides });

const activityOf = async (clientId: string) => {
  const res = await s.call("GET", "/coach/clients/activity?date=2026-12-03", COACH_A);
  return ((await res.json()) as { clientId: string; openPainFlags: number }[]).find(
    (c) => c.clientId === clientId,
  )!;
};
const acknowledge = (clientId: string, noteId: string, as: string) =>
  s.call("POST", `/clients/${clientId}/notes/${noteId}/acknowledge`, as);

describe("syncing notes and pain flags", () => {
  it("stores a pain flag sent offline with its new session; a replay changes nothing", async () => {
    const batch = [painFlag(), session()];
    expect(await statuses(await sync(CLIENT_1, batch))).toEqual(["applied", "applied"]);
    expect(await statuses(await sync(CLIENT_1, batch))).toEqual(["stale", "stale"]);
    expect(s.mem.notes.size).toBe(1);
    expect([...s.mem.notes.values()][0]).toMatchObject({ authorId: CLIENT_1, noteKind: "pain" });
  });

  it("asks the device to retry a note whose session hasn't arrived", async () => {
    expect(await statuses(await sync(CLIENT_1, [note()]))).toEqual(["retry"]);
    expect(s.mem.notes.size).toBe(0);
  });

  it("refuses a note on another client's session, or taking over another's note", async () => {
    await sync(CLIENT_1, [session(), note()]);
    const later = "2026-11-30T03:00:00.000Z";
    const res = await sync(CLIENT_2, [
      note({ id: uuidv7(), updatedAt: later }),
      note({ body: "mine now", updatedAt: later }),
    ]);
    expect(await statuses(res)).toEqual(["forbidden", "forbidden"]);
    expect(s.mem.notes.size).toBe(1);
    expect([...s.mem.notes.values()][0]!.body).toBe("Left shoulder pinched on the last rep");
  });

  it("refuses a blank or too long note, and a position that doesn't match the subject", async () => {
    await sync(CLIENT_1, [session()]);
    for (const bad of [
      note({ body: "   " }),
      note({ body: "x".repeat(501) }),
      note({ subject: "session" }),
      note({ subjectPosition: null }),
      note({ noteKind: "checkIn" }),
    ]) {
      expect((await sync(CLIENT_1, [bad])).status).toBe(422);
    }
    expect(
      await statuses(await sync(CLIENT_1, [note({ subject: "session", subjectPosition: null })])),
    ).toEqual(["applied"]);
  });

  it("stores the readiness pulse on the session, 1 to 5", async () => {
    await sync(CLIENT_1, [session({ readinessEnergy: 4, readinessSoreness: 2 })]);
    expect(s.mem.sessions.find((x) => x.id === SESSION_ID)!.record).toMatchObject({
      readinessEnergy: 4,
      readinessSoreness: 2,
    });
    expect((await sync(CLIENT_1, [session({ readinessEnergy: 6 })])).status).toBe(422);
    expect((await sync(CLIENT_1, [session({ readinessSoreness: 0 })])).status).toBe(422);
  });
});

async function flagged() {
  const done = "2026-11-30T01:40:00.000Z";
  await sync(CLIENT_1, [
    session({ completedAt: done, updatedAt: done, readinessEnergy: 2, readinessSoreness: 4 }),
    loggedSet(1),
    painFlag(),
    note({ id: uuidv7(), subject: "session", subjectPosition: null, body: "Short on sleep" }),
  ]);
}

describe("pain flags for the coach", () => {
  it("counts unacknowledged pain flags on the client list until the coach acknowledges", async () => {
    await flagged();
    expect((await activityOf(CLIENT_1)).openPainFlags).toBe(1);
    expect((await activityOf(CLIENT_2)).openPainFlags).toBe(0);
    const id = painFlag().id;
    const res = await acknowledge(CLIENT_1, id, COACH_A);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ acknowledgedAt: "2026-11-30T02:00:00.000Z" });
    expect((await activityOf(CLIENT_1)).openPainFlags).toBe(0);
    // Again: no change. The client syncing the note again doesn't clear it either.
    expect((await acknowledge(CLIENT_1, id, COACH_A)).status).toBe(200);
    await sync(CLIENT_1, [painFlag({ updatedAt: "2026-11-30T04:00:00.000Z" })]);
    expect((await activityOf(CLIENT_1)).openPainFlags).toBe(0);
  });

  it("drops deleted flags, but keeps one from a workout left unfinished or dropped", async () => {
    await flagged();
    await sync(CLIENT_1, [
      painFlag({ updatedAt: "2026-11-30T05:00:00.000Z", deletedAt: "2026-11-30T05:00:00.000Z" }),
    ]);
    expect((await activityOf(CLIENT_1)).openPainFlags).toBe(0);
    // Flagged on an exercise, then the workout was dropped with nothing logged.
    const other = uuidv7();
    const flag = painFlag({ id: uuidv7(), subjectId: other, subjectName: "Back Squat" });
    const gone = "2026-11-30T06:00:00.000Z";
    await sync(CLIENT_1, [session({ id: other }), flag]);
    await sync(CLIENT_1, [session({ id: other, updatedAt: gone, deletedAt: gone })]);
    expect((await activityOf(CLIENT_1)).openPainFlags).toBe(1);
    const res = await s.call("GET", `/clients/${CLIENT_1}/pain-flags`, COACH_A);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      flags: [
        {
          id: flag.id,
          body: flag.body,
          createdAt: expect.any(String),
          wholeWorkout: false,
          subjectName: "Back Squat",
          localDate: TODAY,
          sessionTitle: "Push",
        },
      ],
    });
    expect((await acknowledge(CLIENT_1, flag.id, COACH_A)).status).toBe(200);
    const after = await s.call("GET", `/clients/${CLIENT_1}/pain-flags`, COACH_A);
    expect(await after.json()).toEqual({ flags: [] });
  });

  it("lists open pain flags for the active coach only", async () => {
    await flagged();
    const path = `/clients/${CLIENT_1}/pain-flags`;
    expect((await s.anonymous(path)).status).toBe(401);
    expect((await s.call("GET", path, CLIENT_2)).status).toBe(403);
    expect((await s.call("GET", path, COACH_B)).status).toBe(403);
    expect((await s.call("GET", path, CLIENT_1)).status).toBe(403);
    expect((await s.call("GET", `/clients/${CLIENT_2}/pain-flags`, COACH_A)).status).toBe(200);
  });

  it("keeps the pulse when a device on an older build sends the session without it", async () => {
    await sync(CLIENT_1, [session({ readinessEnergy: 3, readinessSoreness: 1 })]);
    const {
      readinessEnergy: _e,
      readinessSoreness: _s,
      ...old
    } = session({
      updatedAt: "2026-11-30T01:30:00.000Z",
    }) as Record<string, unknown>;
    expect(await statuses(await sync(CLIENT_1, [old]))).toEqual(["applied"]);
    expect(s.mem.sessions.find((x) => x.id === SESSION_ID)!.record).toMatchObject({
      readinessEnergy: 3,
      readinessSoreness: 1,
    });
  });

  it("shows readiness, notes and pain flags in session history", async () => {
    await flagged();
    const body = (await (await history(CLIENT_1, COACH_A)).json()) as {
      sessions: Record<string, unknown>[];
    };
    expect(body.sessions[0]).toMatchObject({
      readinessEnergy: 2,
      readinessSoreness: 4,
      notes: [
        expect.objectContaining({ exercisePosition: 0, kind: "pain", acknowledgedAt: null }),
        expect.objectContaining({ exercisePosition: null, kind: "note", body: "Short on sleep" }),
      ],
    });
  });

  it("lets only the active coach acknowledge (or a solo client their own)", async () => {
    await flagged();
    const id = painFlag().id;
    const anonymous = await s.anonymous(`/clients/${CLIENT_1}/notes/${id}/acknowledge`);
    expect(anonymous.status).toBe(401);
    expect((await acknowledge(CLIENT_1, id, CLIENT_2)).status).toBe(403);
    // Coach B's relationship has ended.
    expect((await acknowledge(CLIENT_1, id, COACH_B)).status).toBe(403);
    // A coached client doesn't acknowledge their own flags; their coach does.
    expect((await acknowledge(CLIENT_1, id, CLIENT_1)).status).toBe(403);
    // Another client's id in the path doesn't reach this note.
    expect((await acknowledge(CLIENT_2, id, COACH_A)).status).toBe(404);
    // A plain note isn't a pain flag.
    const plain = [...s.mem.notes.values()].find((n) => n.noteKind === "note")!.id;
    expect((await acknowledge(CLIENT_1, plain, COACH_A)).status).toBe(404);
    expect((await acknowledge(CLIENT_1, "nope", COACH_A)).status).toBe(422);
    expect((await activityOf(CLIENT_1)).openPainFlags).toBe(1);
  });
});

const digest = (clientId: string, as: string, week = "2026-12-02") =>
  s.call("GET", `/clients/${clientId}/digest?week=${week}`, as);
interface Digest {
  weekStart: string;
  weekEnd: string;
  completed: number;
  target: number | null;
  workouts: { localDate: string; completed: boolean; prCount: number; painFlags: number }[];
  prs: { exerciseName: string; kind: string; localDate: string }[];
  painFlags: { total: number; open: number };
  readiness: { energy: number | null; soreness: number | null; checks: number };
  previousReadiness: { energy: number | null; soreness: number | null; checks: number };
  foodLogDays: number;
}
const read = async (res: Response) => {
  expect(res.status).toBe(200);
  return (await res.json()) as Digest;
};
/** Saves the plan with a new weekly target, on the coach's `localDate`. */
const editTarget = async (
  weeklyTarget: number | null,
  localDate: string,
  serverDate: string = localDate,
) => {
  clock = new Date(`${serverDate}T02:00:00Z`);
  // The coach edits the client's own copy of the plan (PRD §8.5).
  const res = await s.call("PUT", `/plans/${s.clientPlanId}`, COACH_A, {
    title: "Press",
    description: null,
    weeklyTarget,
    days: [],
    localDate,
  });
  expect(res.status).toBe(200);
};

describe("GET /clients/{clientId}/digest", () => {
  it("gives the coach the week: workouts vs target, PRs, pain, readiness and food days", async () => {
    await twoSessions();
    await sync(CLIENT_1, [
      session({
        id: "0193a8f0-5000-7000-8000-000000000004",
        localDate: "2026-11-30",
        completedAt: "2026-11-30T01:45:00.000Z",
        readinessEnergy: 4,
        readinessSoreness: 2,
        updatedAt: "2026-11-30T02:00:00.000Z",
      }),
      painFlag({ subjectId: "0193a8f0-5000-7000-8000-000000000004" }),
      // Started on Wednesday, not finished: shown, but not counted.
      session({
        id: "0193a8f0-5000-7000-8000-000000000005",
        localDate: "2026-12-02",
        readinessEnergy: 3,
        readinessSoreness: null,
      }),
      { ...foodEntryRecord("2026-11-30") },
      { ...foodEntryRecord("2026-11-30"), id: uuidv7() },
      { ...foodEntryRecord("2026-12-01"), id: uuidv7() },
      // Next week's food doesn't count.
      { ...foodEntryRecord("2026-12-07"), id: uuidv7() },
    ]);
    const body = await read(await digest(CLIENT_1, COACH_A));
    expect(body).toMatchObject({
      weekStart: "2026-11-30",
      weekEnd: "2026-12-06",
      completed: 1,
      target: 2,
      painFlags: { total: 1, open: 1 },
      readiness: { energy: 3.5, soreness: 2, checks: 2 },
      previousReadiness: { energy: null, soreness: null, checks: 0 },
      foodLogDays: 2,
    });
    expect(body.workouts).toEqual([
      expect.objectContaining({
        localDate: "2026-11-30",
        completed: true,
        prCount: 2,
        painFlags: 1,
      }),
      expect.objectContaining({ localDate: "2026-12-02", completed: false, prCount: 0 }),
    ]);
    // Measured against last week's session, which is not in this week's PRs.
    expect(body.prs).toEqual([
      expect.objectContaining({
        exerciseName: "Overhead Press",
        kind: "load",
        localDate: "2026-11-30",
      }),
      expect.objectContaining({ exerciseName: "Overhead Press", kind: "e1rm" }),
    ]);

    const lastWeek = await read(await digest(CLIENT_1, COACH_A, "2026-11-23"));
    expect(lastWeek).toMatchObject({ completed: 1, prs: [], weekStart: "2026-11-23" });
    // Acknowledging the flag leaves it in the week's count, no longer open.
    const [flag] = s.mem.notes.keys();
    await s.call("POST", `/clients/${CLIENT_1}/notes/${flag}/acknowledge`, COACH_A);
    expect((await read(await digest(CLIENT_1, COACH_A))).painFlags).toEqual({ total: 1, open: 0 });
  });

  it("keeps a past week's target when the plan is edited later", async () => {
    // Assigned (target 2) on 2026-11-30. Raised to 4 on the following Wednesday.
    await editTarget(4, "2026-12-09");
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-12-01"))).target).toBe(2);
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-12-08"))).target).toBe(4);
    // Before the plan was assigned there was no target.
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-11-23"))).target).toBeNull();

    // Removing the target later changes neither past week; two edits on one day keep the last.
    await editTarget(null, "2026-12-16");
    await editTarget(5, "2026-12-16");
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-12-01"))).target).toBe(2);
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-12-08"))).target).toBe(4);
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-12-16"))).target).toBe(5);
  });

  it("gives a plan assigned right after another is deleted its target", async () => {
    const list = await s.call("GET", "/plans", COACH_A);
    const { plans } = (await list.json()) as { plans: { id: string }[] };
    expect((await s.call("DELETE", `/plans/${plans[0]!.id}`, COACH_A)).status).toBe(204);
    const created = await s.call("POST", "/plans", COACH_A, { title: "Pull", weeklyTarget: 4 });
    const { id } = (await created.json()) as { id: string };
    await s.call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, {
      planId: id,
      localDate: "2026-11-30",
    });
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-11-30"))).target).toBe(4);
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-12-14"))).target).toBe(4);
  });

  it("never lets a far-off device date rewrite a past week's target", async () => {
    // The server's today is 2026-11-30: a date more than a day away counts as that.
    await editTarget(4, "2026-11-01", "2026-11-30");
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-11-02"))).target).toBeNull();
    expect((await read(await digest(CLIENT_1, COACH_A, "2026-11-30"))).target).toBe(4);
  });

  it("is for the client and their active coach only", async () => {
    expect((await s.anonymous(`/clients/${CLIENT_1}/digest?week=2026-12-02`)).status).toBe(401);
    expect((await digest(CLIENT_1, CLIENT_1)).status).toBe(200);
    expect((await digest(CLIENT_1, CLIENT_2)).status).toBe(403);
    // An ended relationship gives no access.
    expect((await digest(CLIENT_1, COACH_B)).status).toBe(403);
    expect((await digest(CLIENT_1, COACH_A, "this-week")).status).toBe(422);
    expect((await s.call("GET", `/clients/${CLIENT_1}/digest`, COACH_A)).status).toBe(422);
  });
});

describe("timed sets (duration tracking mode)", () => {
  it("persists targetDurationSeconds on plan sets, syncs durationSeconds, and excludes timed sets from PRs", async () => {
    const { dayId } = s;
    const created = await s.call("POST", "/plans", COACH_A, {
      title: "Timed plan",
      description: null,
      weeklyTarget: 3,
    });
    const plan = (await created.json()) as { id: string };
    const saved = await s.call("PUT", `/plans/${plan.id}`, COACH_A, {
      title: "Timed plan",
      description: null,
      weeklyTarget: 3,
      days: [
        {
          title: "Mobility",
          description: null,
          exercises: [
            {
              exerciseId: EX_PRESS,
              restSeconds: 30,
              cues: [],
              sets: [
                {
                  setType: "working",
                  repMin: 0,
                  repMax: 0,
                  targetLoadKg: null,
                  targetRir: null,
                  targetDurationSeconds: 45,
                },
              ],
            },
          ],
        },
      ],
    });
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as {
      days: { exercises: { sets: { targetDurationSeconds: number | null }[] }[] }[];
    };
    expect(savedBody.days[0]!.exercises[0]!.sets[0]!.targetDurationSeconds).toBe(45);

    const sid = uuidv7();
    const setId = uuidv7();
    const timedSet = loggedSet(0, {
      id: setId,
      sessionId: sid,
      reps: 0,
      loadKg: 0,
      durationSeconds: 60,
      prescribedRepMin: 0,
      prescribedRepMax: 0,
      prescribedLoadKg: null,
      prescribedRir: null,
      prescribedDurationSeconds: 45,
    });
    const synced = await sync(CLIENT_1, [
      session({ id: sid, completedAt: "2026-11-30T02:00:00.000Z" }),
      timedSet,
    ]);
    expect(synced.status).toBe(200);

    // Replaying the same timed set is idempotent.
    expect((await sync(CLIENT_1, [timedSet])).status).toBe(200);

    const hist = (await (await history(CLIENT_1, COACH_A)).json()) as {
      sessions: {
        volumeKg: number;
        prs: unknown[];
        sets: { durationSeconds: number | null; prescribedDurationSeconds: number | null }[];
      }[];
    };
    expect(hist.sessions[0]!.volumeKg).toBe(0);
    expect(hist.sessions[0]!.prs).toEqual([]);
    expect(hist.sessions[0]!.sets[0]).toMatchObject({
      durationSeconds: 60,
      prescribedDurationSeconds: 45,
    });

    const dayRes = await s.call("GET", `/clients/${CLIENT_1}/workout-days/${dayId}`, CLIENT_1);
    const dayBody = (await dayRes.json()) as {
      previousSets: { durationSeconds: number | null }[];
      recordSets: unknown[];
    };
    expect(dayBody.previousSets[0]!.durationSeconds).toBe(60);
    expect(dayBody.recordSets).toEqual([]);
  });
});

function foodEntryRecord(localDate: string) {
  return {
    kind: "foodEntry",
    id: uuidv7(),
    localDate,
    name: "Oats",
    kcal: 389,
    proteinG: 16.9,
    carbsG: 66.3,
    fatG: 6.9,
    updatedAt: "2026-11-30T01:00:00.000Z",
    deletedAt: null,
  };
}

const reply = (as: string, body = "Go lighter next time", clientId = CLIENT_1) =>
  s.call("PUT", `/clients/${clientId}/notes/${painFlag().id}/reply`, as, { body });
const removeReply = (as: string) =>
  s.call("DELETE", `/clients/${CLIENT_1}/notes/${painFlag().id}/reply`, as);
const openFlagCount = async () => {
  const res = await s.call("GET", `/clients/${CLIENT_1}/pain-flags`, COACH_A);
  return ((await res.json()) as { flags: unknown[] }).flags.length;
};
const sessionPath = () => `/clients/${CLIENT_1}/sessions/${session().id}`;
const repliesIn = async (as: string) => {
  const { notes } = (await (await s.call("GET", sessionPath(), as)).json()) as {
    notes: { replies: { body: string; coachId: string }[] }[];
  };
  return notes.flatMap((n) => n.replies.map(({ body, coachId }) => [body, coachId]));
};
const unseen = async (as: string) =>
  ((await (await s.call("GET", "/me/replies", as)).json()) as { replies: { id: string }[] })
    .replies;

describe("a coach's replies to notes (PRD §15)", () => {
  beforeEach(() => sync(CLIENT_1, [session(), painFlag()]));

  it("reaches the client, acknowledges the flag, and a new one replaces it", async () => {
    const res = await reply(COACH_A);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      reply: { body: "Go lighter next time", coachId: COACH_A },
      acknowledgedAt: "2026-11-30T02:00:00.000Z",
    });
    const flags = await s.call("GET", `/clients/${CLIENT_1}/pain-flags`, COACH_A);
    expect(await flags.json()).toEqual({ flags: [] });
    expect((await reply(COACH_A, "Skip it")).status).toBe(200);
    expect(await repliesIn(CLIENT_1)).toEqual([["Skip it", COACH_A]]);
    expect(await unseen(CLIENT_1)).toMatchObject([
      { body: "Skip it", note: { kind: "pain" }, session: { id: session().id } },
    ]);
  });

  it("is put away by the client only, and can be taken back by its coach only", async () => {
    await reply(COACH_A);
    const [mine] = await unseen(CLIENT_1);
    const seen = (as: string) => s.call("POST", `/me/replies/${mine!.id}/seen`, as);
    expect(await unseen(CLIENT_2)).toEqual([]);
    expect((await seen(CLIENT_2)).status).toBe(404);
    expect((await seen(COACH_A)).status).toBe(404);
    expect((await seen(CLIENT_1)).status).toBe(204);
    expect(await unseen(CLIENT_1)).toEqual([]);
    // Put away on Today, it stays with the workout.
    expect(await repliesIn(CLIENT_1)).toHaveLength(1);
    expect((await removeReply(COACH_B)).status).toBe(403);
    expect((await removeReply(CLIENT_1)).status).toBe(403);
    expect((await removeReply(COACH_A)).status).toBe(200);
    expect(await repliesIn(CLIENT_1)).toEqual([]);
  });

  it("is for the client's active coaches, each seeing only their own", async () => {
    for (const as of [COACH_B, CLIENT_1, CLIENT_2]) expect((await reply(as)).status).toBe(403);
    expect((await s.call("GET", sessionPath(), COACH_B)).status).toBe(403);
    expect((await s.call("GET", sessionPath(), CLIENT_2)).status).toBe(403);
    expect((await s.anonymous(sessionPath())).status).toBe(401);
    expect((await s.anonymous("/me/replies")).status).toBe(401);
    expect((await reply(COACH_A, "  ")).status).toBe(422);
    s.mem.links.push({ coachId: COACH_B, clientId: CLIENT_1, status: "active" });
    await reply(COACH_A, "From A");
    await reply(COACH_B, "From B");
    expect(await repliesIn(COACH_B)).toEqual([["From B", COACH_B]]);
    expect(await repliesIn(CLIENT_1)).toHaveLength(2);
    // Another client's workout under this client's id.
    const other = `/clients/${CLIENT_2}/sessions/${session().id}`;
    expect((await s.call("GET", other, CLIENT_2)).status).toBe(404);
  });

  it("points the client's inbox to the workout, never with the text", async () => {
    await reply(COACH_A);
    const text = await (await s.call("GET", "/me/inbox", CLIENT_1)).text();
    expect(JSON.parse(text).items).toMatchObject([
      { kind: "coachReplied", view: "client", personId: COACH_A, sessionId: session().id },
    ]);
    expect(text).not.toContain("lighter");
  });

  it("shows again when changed, also to a client who puts the old text away", async () => {
    await reply(COACH_A);
    const [old] = await unseen(CLIENT_1);
    await reply(COACH_A, "Stop, see a physio");
    const seen = await s.call("POST", `/me/replies/${old!.id}/seen`, CLIENT_1);
    expect(seen.status).toBe(404);
    expect(await unseen(CLIENT_1)).toMatchObject([{ body: "Stop, see a physio" }]);
  });

  it("opens the pain flag again when taken back, unless it was reviewed on its own", async () => {
    await reply(COACH_A);
    await reply(COACH_A, "Skip it");
    expect(await (await removeReply(COACH_A)).json()).toEqual({ acknowledgedAt: null });
    expect(await openFlagCount()).toBe(1);
    await s.call("POST", `/clients/${CLIENT_1}/notes/${painFlag().id}/acknowledge`, COACH_A);
    clock = new Date("2026-11-30T03:00:00Z");
    await reply(COACH_A);
    await removeReply(COACH_A);
    expect(await openFlagCount()).toBe(0);
  });

  it("shows a coach only their own in the history too", async () => {
    s.mem.links.push({ coachId: COACH_B, clientId: CLIENT_1, status: "active" });
    const at = "2026-11-30T05:00:00.000Z";
    await sync(CLIENT_1, [session({ completedAt: at, updatedAt: at })]);
    await reply(COACH_A, "From A");
    await reply(COACH_B, "From B");
    const inHistory = async (as: string) => {
      const res = await s.call("GET", `/clients/${CLIENT_1}/sessions`, as);
      const { sessions } = (await res.json()) as {
        sessions: { notes: { replies: { body: string }[] }[] }[];
      };
      return sessions.flatMap((x) => x.notes.flatMap((n) => n.replies.map((r) => r.body)));
    };
    expect(await inHistory(COACH_B)).toEqual(["From B"]);
    expect(await inHistory(CLIENT_1)).toHaveLength(2);
  });

  it("can't reach a client's note through another client", async () => {
    s.mem.links.push({ coachId: COACH_A, clientId: CLIENT_2, status: "active" });
    const other = `/clients/${CLIENT_2}/notes/${painFlag().id}/reply`;
    expect((await s.call("PUT", other, COACH_A, { body: "Hi" })).status).toBe(404);
    await reply(COACH_A);
    await s.call("DELETE", other, COACH_A);
    expect(await repliesIn(CLIENT_1)).toHaveLength(1);
  });

  it("goes when the client removes the note", async () => {
    await reply(COACH_A);
    const at = "2026-11-30T05:00:00.000Z";
    await sync(CLIENT_1, [painFlag({ updatedAt: at, deletedAt: at })]);
    expect(await unseen(CLIENT_1)).toEqual([]);
    expect((await reply(COACH_A)).status).toBe(404);
  });
});
