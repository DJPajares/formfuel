import { uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// Live workout mode (PRD §9) and its offline sync (PRD §20.1).

const TODAY = "2026-11-30";

/** The server's clock; a test may move it. */
let clock = new Date("2026-11-30T02:00:00Z");

const { calendar, callAs, link, models, person, signedOut } = useTestApp({ now: () => clock });

async function setup() {
  clock = new Date("2026-11-30T02:00:00Z");
  const [coachA, coachB] = [await person({ isCoach: true }), await person({ isCoach: true })];
  const [client1, client2] = [await person(), await person()];
  await link(coachA, client1, "active");
  await link(coachA, client2, "active");
  // Coached Client 1 once: no access now.
  await link(coachB, client1, "ended");

  // Its own muscle, so other tests' exercises are never suggested as swaps.
  const tag = uuidv7().slice(-8);
  const exercise = async (name: string, equipment: string, ownerCoachId: string | null = null) => {
    const { id } = await models.Exercise.select("id").create({
      name,
      primaryMuscles: [`frontDelts-${tag}`],
      secondaryMuscles: ["triceps"],
      equipment,
      imagePath: "exercise.svg",
      defaultCues: ["Brace"],
      ownerCoachId,
    });
    return id;
  };
  const press = await exercise("Overhead Press", "barbell");
  const privateDrill = await exercise("Another coach's drill", "barbell", coachB.id);
  const dumbbellPress = await exercise("Dumbbell Shoulder Press", "dumbbell");

  // A one-day plan with a warm-up and two working sets, on Client 1's calendar.
  const working = { setType: "working" as const, repMin: 6, repMax: 8, targetRir: 2 };
  const { assignmentId, plan } = await calendar(client1.id, coachA.id, ["Push"], press, {
    description: "Shoulders first, heavy and slow",
    exercises: [
      {
        exerciseId: press,
        restSeconds: 90,
        activeRest: true,
        cues: [],
        sets: [
          { setType: "warmup", repMin: 10, repMax: 10, targetLoadKg: 20, targetRir: null },
          { ...working, targetLoadKg: 40 },
          { ...working, targetLoadKg: 40 },
        ],
      },
    ],
  });
  return {
    coachA: coachA.id,
    coachB: coachB.id,
    client1: client1.id,
    client2: client2.id,
    press,
    privateDrill,
    dumbbellPress,
    assignmentId,
    dayId: plan.days[0]!.id,
    /** This test's nth workout, set or note, older than any uuidv7(). */
    id: (n: number, kind: "workout" | "set" | "note" = "workout") =>
      `0193a8f0-${{ workout: 5000, set: 6000, note: 7000 }[kind]}-7000-8000-${tag}000${n}`,
  };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

/** What the database has of Client 1's workouts. */
const storedSets = () =>
  models.LoggedSet.where((set) => set.session.some({ clientId: s.client1 }))
    .orderBy((set) => set.id.asc())
    .all();
const storedSessions = (clientId = s.client1) =>
  models.WorkoutSession.where({ clientId })
    .orderBy((row) => row.id.asc())
    .all();
const storedNotes = () =>
  models.Note.where({ authorId: s.client1 })
    .orderBy((row) => row.id.asc())
    .all();
const schedule = (localDate: string, id = uuidv7()) =>
  models.ScheduledWorkout.select("id").create({
    id,
    assignmentId: s.assignmentId,
    planDayId: s.dayId,
    dayTitle: "Push",
    localDate,
  });
/** Client 1's weekly target, kept from before the calendar. */
const recordTarget = (weeklyTarget: number | null, effectiveFrom: string) =>
  models.WeeklyTargetChange.create({
    clientId: s.client1,
    coachId: s.coachA,
    weeklyTarget,
    effectiveFrom,
  });
/** Coach B coaches Client 1 again. */
const relinkCoachB = () =>
  models.CoachClient.where({ coachId: s.coachB, clientId: s.client1 }).updateAndCount({
    status: "active",
    endedAt: null,
  });

const dayPath = (clientId: string, dayId: string) => `/clients/${clientId}/workout-days/${dayId}`;

/** What Client 1's workout day says of last time. */
const lastSets = async () => {
  const res = await callAs("GET", dayPath(s.client1, s.dayId), s.client1);
  return ((await res.json()) as { previousSets: object[] }).previousSets;
};

function session(overrides: Record<string, unknown> = {}) {
  return {
    kind: "workoutSession",
    id: s.id(1),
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
    id: s.id(position, "set"),
    sessionId: s.id(1),
    exerciseId: s.press,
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

const sync = (as: string, records: unknown[]) => callAs("POST", "/sync", as, { records });
const statuses = async (res: Response) =>
  ((await res.json()) as { results: { status: string }[] }).results.map((r) => r.status);

describe("GET /clients/{clientId}/workout-days/{dayId}", () => {
  it("gives the client the day with cues falling back to the library's", async () => {
    const res = await callAs("GET", dayPath(s.client1, s.dayId), s.client1);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      assignmentId: s.assignmentId,
      dayId: s.dayId,
      title: "Push",
      description: "Shoulders first, heavy and slow",
      exercises: [
        {
          exerciseId: s.press,
          name: "Overhead Press",
          imagePath: "exercise.svg",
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

  it("suggests swaps sharing a primary muscle, never another coach's private exercise", async () => {
    const res = await callAs("GET", dayPath(s.client1, s.dayId), s.client1);
    const day = (await res.json()) as {
      exercises: { alternatives: { id: string; equipment?: string }[] }[];
    };
    expect(
      day.exercises[0]!.alternatives.map((a) => ({ id: a.id, equipment: a.equipment })),
    ).toEqual([{ id: s.dumbbellPress, equipment: "dumbbell" }]);
  });

  it("is only for the client, and only for a day of their active plan", async () => {
    expect((await callAs("GET", dayPath(s.client1, s.dayId), s.coachA)).status).toBe(403);
    expect((await callAs("GET", dayPath(s.client1, s.dayId), s.client2)).status).toBe(403);
    // Client 2 has no plan with this day.
    expect((await callAs("GET", dayPath(s.client2, s.dayId), s.client2)).status).toBe(404);
    expect((await callAs("GET", dayPath(s.client1, uuidv7()), s.client1)).status).toBe(404);
  });

  it("returns the sets of the last finished session that logged each exercise", async () => {
    const older = s.id(2);
    const inProgress = s.id(3);
    const done = "2026-11-30T01:40:00.000Z";
    await sync(s.client1, [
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
    const res = await callAs("GET", dayPath(s.client1, s.dayId), s.client1);
    const { previousSets } = (await res.json()) as {
      previousSets: { reps: number; setType: string }[];
    };
    expect(previousSets.map((set) => set.reps).toSorted()).toEqual([7, 8]);
    // The guide's "best set last time" skips warm-ups, so each set carries its type.
    expect(previousSets.every((set) => typeof set.setType === "string")).toBe(true);
  });

  it("sends what the plan asked for last time, and whether pain was flagged there", async () => {
    const done = "2026-11-30T01:40:00.000Z";
    await sync(s.client1, [session({ completedAt: done, updatedAt: done }), loggedSet(1)]);
    expect(await lastSets()).toMatchObject([
      { prescribedLoadKg: 40, prescribedRepMin: 6, prescribedRepMax: 8, pain: false },
    ]);

    // Pain on another exercise, and a plain note, say nothing about this one.
    await sync(s.client1, [painFlag({ subjectPosition: 1 }), note({ id: uuidv7() })]);
    expect(await lastSets()).toMatchObject([{ pain: false }]);
    await sync(s.client1, [painFlag({ id: uuidv7() })]);
    const sets = await lastSets();
    expect(sets).toMatchObject([{ pain: true }]);
    // Only that there was pain, never what the client wrote.
    expect(JSON.stringify(sets)).not.toContain("shoulder");
  });

  it("returns the best working sets of finished sessions, for PRs", async () => {
    const inProgress = s.id(3);
    const done = "2026-11-30T01:40:00.000Z";
    await sync(s.client1, [
      session({ completedAt: done, updatedAt: done }),
      session({ id: inProgress, startedAt: "2026-11-30T02:00:00.000Z" }),
      loggedSet(1, { reps: 8 }),
      loggedSet(2, { reps: 15 }),
      loggedSet(0, { setType: "warmup", reps: 20 }),
      loggedSet(1, { id: uuidv7(), sessionId: inProgress, reps: 30 }),
      // The swap candidate counts too.
      loggedSet(1, {
        id: uuidv7(),
        position: 3,
        exerciseId: s.dumbbellPress,
        loadKg: 20,
        reps: 10,
      }),
    ]);
    // Another client's finished sets of the same exercise never count.
    const theirs = s.id(9);
    await sync(s.client2, [
      session({ id: theirs, assignmentId: null, planDayId: null, completedAt: done }),
      loggedSet(1, { id: uuidv7(), sessionId: theirs, reps: 40 }),
    ]);
    const res = await callAs("GET", dayPath(s.client1, s.dayId), s.client1);
    const { recordSets } = (await res.json()) as {
      recordSets: { exerciseId: string; reps: number }[];
    };
    // Most reps at the load (15), and the most within the estimated-1RM range (8). Never the
    // warm-up or the session in progress.
    expect(
      recordSets
        .map((set) => `${set.exerciseId === s.press ? "press" : "db"}:${set.reps}`)
        .toSorted(),
    ).toEqual(["db:10", "press:15", "press:8"]);
  });
});

const openPath = (known = "") => `/clients/${s.client1}/open-workouts${known && `?known=${known}`}`;

const openWorkouts = async (known?: string) =>
  (
    (await (await callAs("GET", openPath(known), s.client1)).json()) as {
      workouts: { session: { id: string; completedAt: string | null }; sets: { id: string }[] }[];
    }
  ).workouts;

describe("GET /clients/{clientId}/open-workouts", () => {
  it("gives the workout in progress with its sets, undone ones too", async () => {
    await sync(s.client1, [
      session(),
      loggedSet(0),
      loggedSet(1, { deletedAt: "2026-11-30T01:02:00.000Z" }),
    ]);
    const workouts = await openWorkouts();
    expect(workouts).toHaveLength(1);
    expect(workouts[0]).toMatchObject({
      session: { id: s.id(1), planDayId: s.dayId, completedAt: null },
      sets: [{ position: 0, reps: 8, deletedAt: null }, { position: 1 }],
    });
  });

  it("tells a device what became of the one it has open, and offers nothing else closed", async () => {
    await sync(s.client1, [session({ completedAt: "2026-11-30T01:30:00.000Z" })]);
    expect(await openWorkouts()).toEqual([]);
    expect((await openWorkouts(s.id(1)))[0]?.session.completedAt).toBe("2026-11-30T01:30:00.000Z");
  });

  it("leaves out one started more than a week ago", async () => {
    await sync(s.client1, [session()]);
    clock = new Date("2026-12-08T02:00:00Z");
    expect(await openWorkouts()).toEqual([]);
  });

  it("is only for the client", async () => {
    await sync(s.client1, [session()]);
    expect((await callAs("GET", openPath(), s.coachA)).status).toBe(403);
    expect((await callAs("GET", openPath(), s.client2)).status).toBe(403);
    expect((await signedOut("GET", openPath())).status).toBe(401);
    // Naming someone else's workout shows nothing.
    const other = await callAs(
      "GET",
      `/clients/${s.client2}/open-workouts?known=${s.id(1)}`,
      s.client2,
    );
    expect(await other.json()).toEqual({ workouts: [] });
  });
});

describe("syncing a workout", () => {
  it("keeps a swapped set on the performed exercise and records the plan's", async () => {
    await sync(s.client1, [session()]);
    const swapped = loggedSet(1, { exerciseId: s.dumbbellPress, swappedFromExerciseId: s.press });
    expect(await statuses(await sync(s.client1, [swapped]))).toEqual(["applied"]);
    expect(await storedSets()).toMatchObject([
      { exerciseId: s.dumbbellPress, swappedFromExerciseId: s.press },
    ]);
    // An older app that doesn't send the field logs an unswapped set.
    expect(await statuses(await sync(s.client1, [loggedSet(2)]))).toEqual(["applied"]);
    expect((await storedSets()).at(-1)!.swappedFromExerciseId).toBeNull();
    // Neither side may be another coach's private exercise.
    const sneaky = loggedSet(0, {
      exerciseId: s.dumbbellPress,
      swappedFromExerciseId: s.privateDrill,
    });
    expect(await statuses(await sync(s.client1, [sneaky]))).toEqual(["forbidden"]);
  });

  it("stores a session and its sets in one batch, sets listed first", async () => {
    const res = await sync(s.client1, [loggedSet(0), loggedSet(1), session()]);
    expect(res.status).toBe(200);
    expect(await statuses(res)).toEqual(["applied", "applied", "applied"]);
    expect(await storedSets()).toHaveLength(2);
  });

  it("is a no-op when the same batch is replayed", async () => {
    const batch = [session(), loggedSet(0), loggedSet(1), loggedSet(2)];
    await sync(s.client1, batch);
    const before = [await storedSessions(), await storedSets()];

    const replay = await sync(s.client1, batch);
    expect(await statuses(replay)).toEqual(["stale", "stale", "stale", "stale"]);
    expect([await storedSessions(), await storedSets()]).toEqual(before);
  });

  it("keeps the latest change of a set, and a finished session counts for the week", async () => {
    await sync(s.client1, [session(), loggedSet(1)]);
    const edited = loggedSet(1, { reps: 6, updatedAt: "2026-11-30T01:30:00.000Z" });
    expect(await statuses(await sync(s.client1, [edited]))).toEqual(["applied"]);
    expect(await statuses(await sync(s.client1, [loggedSet(1)]))).toEqual(["stale"]);
    expect((await storedSets())[0]!.reps).toBe(6);

    const done = "2026-11-30T01:40:00.000Z";
    const { id: scheduledWorkoutId } = await schedule(TODAY);
    await sync(s.client1, [session({ scheduledWorkoutId, completedAt: done, updatedAt: done })]);
    const stats = await callAs("GET", `/me/stats?date=${TODAY}`, s.client1);
    expect(await stats.json()).toMatchObject({ client: { week: { completed: 1, target: 1 } } });
  });

  it("asks the device to retry a set whose session hasn't arrived", async () => {
    expect(await statuses(await sync(s.client1, [loggedSet(0)]))).toEqual(["retry"]);
    expect(await storedSets()).toHaveLength(0);
  });

  it("refuses another client's session and sets in it", async () => {
    await sync(s.client1, [session(), loggedSet(0)]);
    const hijack = await sync(s.client2, [
      session({ updatedAt: "2026-11-30T03:00:00.000Z" }),
      loggedSet(0, { reps: 1, updatedAt: "2026-11-30T03:00:00.000Z" }),
      loggedSet(1, { id: uuidv7() }),
    ]);
    expect(await statuses(hijack)).toEqual(["forbidden", "forbidden", "forbidden"]);
    expect(await storedSets()).toHaveLength(1);
    expect((await storedSets())[0]!.reps).toBe(8);
  });

  it("drops links to an assignment or day that isn't the client's", async () => {
    await sync(s.client2, [session({ id: uuidv7() })]);
    expect(await storedSessions(s.client2)).toMatchObject([
      { assignmentId: null, planDayId: null },
    ]);
  });

  it("keeps a finished workout from a device that still shows it open", async () => {
    const done = "2026-11-30T02:00:00.000Z";
    const later = "2026-11-30T03:00:00.000Z";
    const pulse = { readinessEnergy: 4, readinessSoreness: 2 };
    await sync(s.client1, [session(pulse), loggedSet(1)]);
    const finish = session({
      completedAt: done,
      updatedAt: done,
      readinessEnergy: null,
      readinessSoreness: null,
    });
    expect(await statuses(await sync(s.client1, [finish]))).toEqual(["applied"]);
    const late = [
      session({ updatedAt: later }),
      session({ updatedAt: later, deletedAt: later }),
      loggedSet(1, { updatedAt: later, deletedAt: later }),
    ];
    expect(await statuses(await sync(s.client1, late))).toEqual(["stale", "stale", "stale"]);
    expect((await openWorkouts(s.id(1)))[0]).toMatchObject({
      session: { completedAt: done, deletedAt: null, ...pulse },
      sets: [{ deletedAt: null }],
    });
    // One of two sets logged for the same place still goes.
    const twin = loggedSet(1, { id: s.id(9, "set") });
    const removed = { ...twin, updatedAt: later, deletedAt: later };
    await sync(s.client1, [twin]);
    expect(await statuses(await sync(s.client1, [removed]))).toEqual(["applied"]);
  });

  it("keeps a cancelled workout from a device that still shows it open, unless it finishes it", async () => {
    const cancelled = "2026-11-30T02:00:00.000Z";
    const later = "2026-11-30T03:00:00.000Z";
    await sync(s.client1, [session(), session({ updatedAt: cancelled, deletedAt: cancelled })]);
    const tap = session({ updatedAt: later, readinessEnergy: 4 });
    expect(await statuses(await sync(s.client1, [tap]))).toEqual(["stale"]);
    expect((await openWorkouts(s.id(1)))[0]).toMatchObject({
      session: { deletedAt: cancelled, readinessEnergy: null },
    });
    const finish = session({ updatedAt: later, completedAt: later });
    expect(await statuses(await sync(s.client1, [finish]))).toEqual(["applied"]);
  });

  it("moves a scheduled workout to the date it is trained on, and back when cancelled", async () => {
    const { id: scheduledWorkoutId } = await schedule("2026-12-03");
    const dates = () =>
      models.ScheduledWorkout.select("localDate", "originalLocalDate").first({
        id: scheduledWorkoutId,
      });
    const first = session({ scheduledWorkoutId });
    const second = session({
      id: s.id(2),
      scheduledWorkoutId,
      localDate: "2026-12-01",
      startedAt: "2026-12-01T01:00:00.000Z",
    });
    await sync(s.client1, [second]);
    expect(await dates()).toEqual({ localDate: "2026-12-01", originalLocalDate: "2026-12-03" });
    // Trained twice: the first one counts, and its own date is still the coach's.
    await sync(s.client1, [first]);
    expect(await dates()).toEqual({ localDate: TODAY, originalLocalDate: "2026-12-03" });
    const gone = { updatedAt: "2026-12-02T01:00:00.000Z", deletedAt: "2026-12-02T01:00:00.000Z" };
    await sync(s.client1, [
      { ...first, ...gone },
      { ...second, ...gone },
    ]);
    expect(await dates()).toEqual({ localDate: "2026-12-03", originalLocalDate: null });
  });

  it("keeps the earlier date when two workouts of a scheduled one sync at once", async () => {
    // A few times: one run may miss the race.
    for (let run = 0; run < 8; run++) {
      const { id: scheduledWorkoutId } = await schedule("2026-12-03");
      const started = (localDate: string) =>
        session({
          id: uuidv7(),
          scheduledWorkoutId,
          localDate,
          startedAt: `${localDate}T01:00:00.000Z`,
        });
      await Promise.all([
        sync(s.client1, [started("2026-12-01")]),
        sync(s.client1, [started(TODAY)]),
      ]);
      const stored = await models.ScheduledWorkout.first({ id: scheduledWorkoutId });
      expect(stored).toMatchObject({ localDate: TODAY, originalLocalDate: "2026-12-03" });
    }
  });

  it("refuses a set for an exercise that doesn't exist, and invalid values", async () => {
    await sync(s.client1, [session()]);
    expect(await statuses(await sync(s.client1, [loggedSet(0, { exerciseId: uuidv7() })]))).toEqual(
      ["forbidden"],
    );
    // Another coach's private exercise the client was never given.
    expect(
      await statuses(await sync(s.client1, [loggedSet(0, { exerciseId: s.privateDrill })])),
    ).toEqual(["forbidden"]);
    expect((await sync(s.client1, [loggedSet(0, { reps: -1 })])).status).toBe(422);
    expect((await sync(s.client1, [loggedSet(0, { loadKg: 5000 })])).status).toBe(422);
    // The heaviest target a plan accepts still syncs once it's pre-filled and logged.
    expect(
      await statuses(
        await sync(s.client1, [loggedSet(0, { loadKg: 2000, prescribedLoadKg: 2000 })]),
      ),
    ).toEqual(["applied"]);
    expect((await sync(s.client1, [loggedSet(0, { clientId: s.client2 })])).status).toBe(422);
    // Prescribed rep range must satisfy the DB check constraint (prescribedRepMax >= prescribedRepMin).
    expect(
      (await sync(s.client1, [loggedSet(0, { prescribedRepMin: 10, prescribedRepMax: 8 })])).status,
    ).toBe(422);
  });
});

describe("GET /coach/clients/activity", () => {
  it("gives the coach each client's week: done vs scheduled, last session", async () => {
    const done = "2026-11-30T01:40:00.000Z";
    const { id: monday } = await schedule("2026-11-30");
    await schedule("2026-12-03");
    await sync(s.client1, [
      // Monday of the week holding 2026-12-03, and the Sunday before it (last week).
      session({
        localDate: "2026-11-30",
        scheduledWorkoutId: monday,
        completedAt: done,
        updatedAt: done,
      }),
      session({ id: uuidv7(), localDate: "2026-11-29", completedAt: done, updatedAt: done }),
      // Started, never finished: not counted.
      session({ id: uuidv7(), localDate: "2026-12-01" }),
    ]);
    const res = await callAs("GET", "/coach/clients/activity?date=2026-12-03", s.coachA);
    expect(res.status).toBe(200);
    const clients = (await res.json()) as { clientId: string }[];
    expect(clients.map((c) => c.clientId).toSorted()).toEqual([s.client1, s.client2].toSorted());
    expect(clients.find((c) => c.clientId === s.client1)).toEqual({
      clientId: s.client1,
      hasPlan: true,
      calendar: { lastDate: "2026-12-03" },
      week: { completed: 1, target: 2 },
      lastSessionDate: "2026-11-30",
      foodLogDays: 0,
      openPainFlags: 0,
    });
    expect(clients.find((c) => c.clientId === s.client2)).toEqual({
      clientId: s.client2,
      hasPlan: false,
      calendar: null,
      week: { completed: 0, target: null },
      lastSessionDate: null,
      foodLogDays: 0,
      openPainFlags: 0,
    });
  });

  it("is only for coaches, and only lists their active clients", async () => {
    expect((await callAs("GET", "/coach/clients/activity?date=2026-12-03", s.client1)).status).toBe(
      403,
    );
    expect((await signedOut("GET", "/coach/clients/activity?date=2026-12-03")).status).toBe(401);
    // Coach B's link to Client 1 has ended.
    const res = await callAs("GET", "/coach/clients/activity?date=2026-12-03", s.coachB);
    expect(await res.json()).toEqual([]);
    expect((await callAs("GET", "/coach/clients/activity?date=soon", s.coachA)).status).toBe(422);
  });
});

const history = (clientId: string, as: string, query = "") =>
  callAs("GET", `/clients/${clientId}/sessions${query}`, as);

async function twoSessions() {
  const second = s.id(4);
  await sync(s.client1, [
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
      exerciseId: s.dumbbellPress,
      swappedFromExerciseId: s.press,
      reps: 10,
      loadKg: 16,
    }),
  ]);
}

describe("GET /clients/{clientId}/sessions", () => {
  it("gives the coach finished sessions, newest first, logged vs prescribed, with PRs", async () => {
    await twoSessions();
    const res = await history(s.client1, s.coachA);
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
      expect.objectContaining({ exerciseId: s.press, kind: "load", value: 42.5, previous: 40 }),
      expect.objectContaining({ exerciseId: s.press, kind: "e1rm" }),
    ]);
    expect(first!.prs).toEqual([]);
    expect(first!.volumeKg).toBe(40 * 8);
  });

  it("is for the client and their active coach only", async () => {
    await twoSessions();
    expect((await signedOut("GET", `/clients/${s.client1}/sessions`)).status).toBe(401);
    expect((await history(s.client1, s.client1)).status).toBe(200);
    expect((await history(s.client1, s.client2)).status).toBe(403);
    // An ended relationship gives no access.
    expect((await history(s.client1, s.coachB)).status).toBe(403);
    expect((await history(s.client2, s.coachB)).status).toBe(403);
    expect((await history(s.client1, s.coachA, "?before=yesterday")).status).toBe(422);
  });

  it("pages with before, and leaves out unfinished sessions", async () => {
    await twoSessions();
    await sync(s.client1, [
      session({ id: uuidv7(), localDate: "2026-11-30", startedAt: "2026-11-30T03:00:00.000Z" }),
    ]);
    // A full page says where the next one starts.
    await sync(
      s.client1,
      Array.from({ length: 4 }, (_, i) =>
        session({
          id: uuidv7(),
          localDate: `2026-11-1${i}`,
          startedAt: `2026-11-1${i}T01:00:00.000Z`,
          completedAt: `2026-11-1${i}T01:30:00.000Z`,
        }),
      ),
    );
    const first = (await (await history(s.client1, s.coachA)).json()) as {
      sessions: unknown[];
      nextBefore: string | null;
    };
    expect(first.sessions).toHaveLength(5);
    expect(first.nextBefore).toBe("2026-11-11T01:30:00.000Z");
    const res = await history(s.client1, s.coachA, "?before=2026-11-30T01:45:00.000Z");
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

function note(overrides: Record<string, unknown> = {}) {
  return {
    kind: "note",
    id: s.id(1, "note"),
    subject: "loggedExercise",
    subjectId: s.id(1),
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
  const res = await callAs("GET", "/coach/clients/activity?date=2026-12-03", s.coachA);
  return ((await res.json()) as { clientId: string; openPainFlags: number }[]).find(
    (c) => c.clientId === clientId,
  )!;
};
const acknowledge = (clientId: string, noteId: string, as: string) =>
  callAs("POST", `/clients/${clientId}/notes/${noteId}/acknowledge`, as);

describe("syncing notes and pain flags", () => {
  it("stores a pain flag sent offline with its new session; a replay changes nothing", async () => {
    const batch = [painFlag(), session()];
    expect(await statuses(await sync(s.client1, batch))).toEqual(["applied", "applied"]);
    expect(await statuses(await sync(s.client1, batch))).toEqual(["stale", "stale"]);
    expect(await storedNotes()).toHaveLength(1);
    expect(await storedNotes()).toMatchObject([{ kind: "pain" }]);
  });

  it("asks the device to retry a note whose session hasn't arrived", async () => {
    expect(await statuses(await sync(s.client1, [note()]))).toEqual(["retry"]);
    expect(await storedNotes()).toHaveLength(0);
  });

  it("refuses a note on another client's session, or taking over another's note", async () => {
    await sync(s.client1, [session(), note()]);
    const later = "2026-11-30T03:00:00.000Z";
    const res = await sync(s.client2, [
      note({ id: uuidv7(), updatedAt: later }),
      note({ body: "mine now", updatedAt: later }),
    ]);
    expect(await statuses(res)).toEqual(["forbidden", "forbidden"]);
    expect(await storedNotes()).toHaveLength(1);
    expect((await storedNotes())[0]!.body).toBe("Left shoulder pinched on the last rep");
  });

  it("refuses a blank or too long note, and a position that doesn't match the subject", async () => {
    await sync(s.client1, [session()]);
    for (const bad of [
      note({ body: "   " }),
      note({ body: "x".repeat(501) }),
      note({ subject: "session" }),
      note({ subjectPosition: null }),
      note({ noteKind: "checkIn" }),
    ]) {
      expect((await sync(s.client1, [bad])).status).toBe(422);
    }
    expect(
      await statuses(await sync(s.client1, [note({ subject: "session", subjectPosition: null })])),
    ).toEqual(["applied"]);
  });

  it("stores the readiness pulse on the session, 1 to 5", async () => {
    await sync(s.client1, [session({ readinessEnergy: 4, readinessSoreness: 2 })]);
    expect((await storedSessions())[0]).toMatchObject({
      readinessEnergy: 4,
      readinessSoreness: 2,
    });
    expect((await sync(s.client1, [session({ readinessEnergy: 6 })])).status).toBe(422);
    expect((await sync(s.client1, [session({ readinessSoreness: 0 })])).status).toBe(422);
  });
});

async function flagged() {
  const done = "2026-11-30T01:40:00.000Z";
  await sync(s.client1, [
    session({ completedAt: done, updatedAt: done, readinessEnergy: 2, readinessSoreness: 4 }),
    loggedSet(1),
    painFlag(),
    note({ id: uuidv7(), subject: "session", subjectPosition: null, body: "Short on sleep" }),
  ]);
}

describe("pain flags for the coach", () => {
  it("counts unacknowledged pain flags on the client list until the coach acknowledges", async () => {
    await flagged();
    expect((await activityOf(s.client1)).openPainFlags).toBe(1);
    expect((await activityOf(s.client2)).openPainFlags).toBe(0);
    const id = painFlag().id;
    const res = await acknowledge(s.client1, id, s.coachA);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ acknowledgedAt: "2026-11-30T02:00:00.000Z" });
    expect((await activityOf(s.client1)).openPainFlags).toBe(0);
    // Again: no change. The client syncing the note again doesn't clear it either.
    expect((await acknowledge(s.client1, id, s.coachA)).status).toBe(200);
    await sync(s.client1, [painFlag({ updatedAt: "2026-11-30T04:00:00.000Z" })]);
    expect((await activityOf(s.client1)).openPainFlags).toBe(0);
  });

  it("drops deleted flags, but keeps one from a workout left unfinished or dropped", async () => {
    await flagged();
    await sync(s.client1, [
      painFlag({ updatedAt: "2026-11-30T05:00:00.000Z", deletedAt: "2026-11-30T05:00:00.000Z" }),
    ]);
    expect((await activityOf(s.client1)).openPainFlags).toBe(0);
    // Flagged on an exercise, then the workout was dropped with nothing logged.
    const other = uuidv7();
    const flag = painFlag({ id: uuidv7(), subjectId: other, subjectName: "Back Squat" });
    const gone = "2026-11-30T06:00:00.000Z";
    await sync(s.client1, [session({ id: other }), flag]);
    await sync(s.client1, [session({ id: other, updatedAt: gone, deletedAt: gone })]);
    expect((await activityOf(s.client1)).openPainFlags).toBe(1);
    const res = await callAs("GET", `/clients/${s.client1}/pain-flags`, s.coachA);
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
    expect((await acknowledge(s.client1, flag.id, s.coachA)).status).toBe(200);
    const after = await callAs("GET", `/clients/${s.client1}/pain-flags`, s.coachA);
    expect(await after.json()).toEqual({ flags: [] });
  });

  it("lists open pain flags for the active coach only", async () => {
    await flagged();
    const path = `/clients/${s.client1}/pain-flags`;
    expect((await signedOut("GET", path)).status).toBe(401);
    expect((await callAs("GET", path, s.client2)).status).toBe(403);
    expect((await callAs("GET", path, s.coachB)).status).toBe(403);
    expect((await callAs("GET", path, s.client1)).status).toBe(403);
    expect((await callAs("GET", `/clients/${s.client2}/pain-flags`, s.coachA)).status).toBe(200);
  });

  it("keeps the pulse when a device on an older build sends the session without it", async () => {
    await sync(s.client1, [session({ readinessEnergy: 3, readinessSoreness: 1 })]);
    const {
      readinessEnergy: _e,
      readinessSoreness: _s,
      ...old
    } = session({
      updatedAt: "2026-11-30T01:30:00.000Z",
    }) as Record<string, unknown>;
    expect(await statuses(await sync(s.client1, [old]))).toEqual(["applied"]);
    expect((await storedSessions())[0]).toMatchObject({
      readinessEnergy: 3,
      readinessSoreness: 1,
    });
  });

  it("shows readiness, notes and pain flags in session history", async () => {
    await flagged();
    const body = (await (await history(s.client1, s.coachA)).json()) as {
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
    const anonymous = await signedOut("GET", `/clients/${s.client1}/notes/${id}/acknowledge`);
    expect(anonymous.status).toBe(401);
    expect((await acknowledge(s.client1, id, s.client2)).status).toBe(403);
    // Coach B's relationship has ended.
    expect((await acknowledge(s.client1, id, s.coachB)).status).toBe(403);
    // A coached client doesn't acknowledge their own flags; their coach does.
    expect((await acknowledge(s.client1, id, s.client1)).status).toBe(403);
    // Another client's id in the path doesn't reach this note.
    expect((await acknowledge(s.client2, id, s.coachA)).status).toBe(404);
    // A plain note isn't a pain flag.
    const plain = (await storedNotes()).find((n) => n.kind === "note")!.id;
    expect((await acknowledge(s.client1, plain, s.coachA)).status).toBe(404);
    expect((await acknowledge(s.client1, "nope", s.coachA)).status).toBe(422);
    expect((await activityOf(s.client1)).openPainFlags).toBe(1);
  });
});

const digest = (clientId: string, as: string, week = "2026-12-02") =>
  callAs("GET", `/clients/${clientId}/digest?week=${week}`, as);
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
}
const read = async (res: Response) => {
  expect(res.status).toBe(200);
  return (await res.json()) as Digest;
};
describe("GET /clients/{clientId}/digest", () => {
  it("gives the coach the week: workouts vs target, PRs, pain and readiness", async () => {
    await twoSessions();
    await recordTarget(2, "2026-11-30");
    await sync(s.client1, [
      session({
        id: s.id(4),
        localDate: "2026-11-30",
        completedAt: "2026-11-30T01:45:00.000Z",
        readinessEnergy: 4,
        readinessSoreness: 2,
        updatedAt: "2026-11-30T02:00:00.000Z",
      }),
      painFlag({ subjectId: s.id(4) }),
      // Started on Wednesday, not finished: shown, but not counted.
      session({
        id: s.id(5),
        localDate: "2026-12-02",
        readinessEnergy: 3,
        readinessSoreness: null,
      }),
    ]);
    const body = await read(await digest(s.client1, s.coachA));
    expect(body).toMatchObject({
      weekStart: "2026-11-30",
      weekEnd: "2026-12-06",
      completed: 1,
      target: 2,
      painFlags: { total: 1, open: 1 },
      readiness: { energy: 3.5, soreness: 2, checks: 2 },
      previousReadiness: { energy: null, soreness: null, checks: 0 },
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

    const lastWeek = await read(await digest(s.client1, s.coachA, "2026-11-23"));
    expect(lastWeek).toMatchObject({ completed: 1, prs: [], weekStart: "2026-11-23" });
    // Acknowledging the flag leaves it in the week's count, no longer open.
    await callAs("POST", `/clients/${s.client1}/notes/${painFlag().id}/acknowledge`, s.coachA);
    expect((await read(await digest(s.client1, s.coachA))).painFlags).toEqual({
      total: 1,
      open: 0,
    });
  });

  it("reads each past week against the target it had then", async () => {
    // Kept from before the calendar: 2 a week from 2026-11-30, then 4, then none.
    await recordTarget(2, "2026-11-30");
    await recordTarget(4, "2026-12-09");
    await recordTarget(null, "2026-12-16");
    for (const [week, target] of [
      ["2026-11-23", null],
      ["2026-12-01", 2],
      ["2026-12-08", 4],
      ["2026-12-16", null],
    ] as const) {
      expect((await read(await digest(s.client1, s.coachA, week))).target).toBe(target);
    }
  });

  it("is for the client and their active coach only", async () => {
    expect((await signedOut("GET", `/clients/${s.client1}/digest?week=2026-12-02`)).status).toBe(
      401,
    );
    expect((await digest(s.client1, s.client1)).status).toBe(200);
    expect((await digest(s.client1, s.client2)).status).toBe(403);
    // An ended relationship gives no access.
    expect((await digest(s.client1, s.coachB)).status).toBe(403);
    expect((await digest(s.client1, s.coachA, "this-week")).status).toBe(422);
    expect((await callAs("GET", `/clients/${s.client1}/digest`, s.coachA)).status).toBe(422);
  });
});

describe("timed sets (duration tracking mode)", () => {
  it("syncs durationSeconds, and excludes timed sets from PRs", async () => {
    const { dayId } = s;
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
    const synced = await sync(s.client1, [
      session({ id: sid, completedAt: "2026-11-30T02:00:00.000Z" }),
      timedSet,
    ]);
    expect(synced.status).toBe(200);

    // Replaying the same timed set is idempotent.
    expect((await sync(s.client1, [timedSet])).status).toBe(200);

    const hist = (await (await history(s.client1, s.coachA)).json()) as {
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

    const dayRes = await callAs("GET", `/clients/${s.client1}/workout-days/${dayId}`, s.client1);
    const dayBody = (await dayRes.json()) as {
      previousSets: { durationSeconds: number | null }[];
      recordSets: unknown[];
    };
    expect(dayBody.previousSets[0]!.durationSeconds).toBe(60);
    expect(dayBody.recordSets).toEqual([]);
  });
});

const reply = (as: string, body = "Go lighter next time", clientId = s.client1) =>
  callAs("PUT", `/clients/${clientId}/notes/${painFlag().id}/reply`, as, { body });
const removeReply = (as: string) =>
  callAs("DELETE", `/clients/${s.client1}/notes/${painFlag().id}/reply`, as);
const openFlagCount = async () => {
  const res = await callAs("GET", `/clients/${s.client1}/pain-flags`, s.coachA);
  return ((await res.json()) as { flags: unknown[] }).flags.length;
};
const sessionPath = () => `/clients/${s.client1}/sessions/${session().id}`;
const repliesIn = async (as: string) => {
  const { notes } = (await (await callAs("GET", sessionPath(), as)).json()) as {
    notes: { replies: { body: string; coachId: string }[] }[];
  };
  return notes.flatMap((n) => n.replies.map(({ body, coachId }) => [body, coachId]));
};
const unseen = async (as: string) =>
  ((await (await callAs("GET", "/me/replies", as)).json()) as { replies: { id: string }[] })
    .replies;

describe("a coach's replies to notes (PRD §15)", () => {
  beforeEach(() => sync(s.client1, [session(), painFlag()]));

  it("reaches the client, acknowledges the flag, and a new one replaces it", async () => {
    const res = await reply(s.coachA);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      reply: { body: "Go lighter next time", coachId: s.coachA },
      acknowledgedAt: "2026-11-30T02:00:00.000Z",
    });
    const flags = await callAs("GET", `/clients/${s.client1}/pain-flags`, s.coachA);
    expect(await flags.json()).toEqual({ flags: [] });
    expect((await reply(s.coachA, "Skip it")).status).toBe(200);
    expect(await repliesIn(s.client1)).toEqual([["Skip it", s.coachA]]);
    expect(await unseen(s.client1)).toMatchObject([
      { body: "Skip it", note: { kind: "pain" }, session: { id: session().id } },
    ]);
  });

  it("is put away by the client only, and can be taken back by its coach only", async () => {
    await reply(s.coachA);
    const [mine] = await unseen(s.client1);
    const seen = (as: string) => callAs("POST", `/me/replies/${mine!.id}/seen`, as);
    expect(await unseen(s.client2)).toEqual([]);
    expect((await seen(s.client2)).status).toBe(404);
    expect((await seen(s.coachA)).status).toBe(404);
    expect((await seen(s.client1)).status).toBe(204);
    expect(await unseen(s.client1)).toEqual([]);
    // Put away on Today, it stays with the workout.
    expect(await repliesIn(s.client1)).toHaveLength(1);
    expect((await removeReply(s.coachB)).status).toBe(403);
    expect((await removeReply(s.client1)).status).toBe(403);
    expect((await removeReply(s.coachA)).status).toBe(200);
    expect(await repliesIn(s.client1)).toEqual([]);
  });

  it("is for the client's active coaches, each seeing only their own", async () => {
    for (const as of [s.coachB, s.client1, s.client2]) expect((await reply(as)).status).toBe(403);
    expect((await callAs("GET", sessionPath(), s.coachB)).status).toBe(403);
    expect((await callAs("GET", sessionPath(), s.client2)).status).toBe(403);
    expect((await signedOut("GET", sessionPath())).status).toBe(401);
    expect((await signedOut("GET", "/me/replies")).status).toBe(401);
    expect((await reply(s.coachA, "  ")).status).toBe(422);
    await relinkCoachB();
    await reply(s.coachA, "From A");
    await reply(s.coachB, "From B");
    expect(await repliesIn(s.coachB)).toEqual([["From B", s.coachB]]);
    expect(await repliesIn(s.client1)).toHaveLength(2);
    // Another client's workout under this client's id.
    const other = `/clients/${s.client2}/sessions/${session().id}`;
    expect((await callAs("GET", other, s.client2)).status).toBe(404);
  });

  it("shows again when changed, also to a client who puts the old text away", async () => {
    await reply(s.coachA);
    const [old] = await unseen(s.client1);
    await reply(s.coachA, "Stop, see a physio");
    const seen = await callAs("POST", `/me/replies/${old!.id}/seen`, s.client1);
    expect(seen.status).toBe(404);
    expect(await unseen(s.client1)).toMatchObject([{ body: "Stop, see a physio" }]);
  });

  it("opens the pain flag again when taken back, unless it was reviewed on its own", async () => {
    await reply(s.coachA);
    await reply(s.coachA, "Skip it");
    expect(await (await removeReply(s.coachA)).json()).toEqual({ acknowledgedAt: null });
    expect(await openFlagCount()).toBe(1);
    await callAs("POST", `/clients/${s.client1}/notes/${painFlag().id}/acknowledge`, s.coachA);
    clock = new Date("2026-11-30T03:00:00Z");
    await reply(s.coachA);
    await removeReply(s.coachA);
    expect(await openFlagCount()).toBe(0);
  });

  it("shows a coach only their own in the history too", async () => {
    await relinkCoachB();
    const at = "2026-11-30T05:00:00.000Z";
    await sync(s.client1, [session({ completedAt: at, updatedAt: at })]);
    await reply(s.coachA, "From A");
    await reply(s.coachB, "From B");
    const inHistory = async (as: string) => {
      const res = await callAs("GET", `/clients/${s.client1}/sessions`, as);
      const { sessions } = (await res.json()) as {
        sessions: { notes: { replies: { body: string }[] }[] }[];
      };
      return sessions.flatMap((x) => x.notes.flatMap((n) => n.replies.map((r) => r.body)));
    };
    expect(await inHistory(s.coachB)).toEqual(["From B"]);
    expect(await inHistory(s.client1)).toHaveLength(2);
  });

  it("can't reach a client's note through another client", async () => {
    const other = `/clients/${s.client2}/notes/${painFlag().id}/reply`;
    expect((await callAs("PUT", other, s.coachA, { body: "Hi" })).status).toBe(404);
    await reply(s.coachA);
    await callAs("DELETE", other, s.coachA);
    expect(await repliesIn(s.client1)).toHaveLength(1);
  });

  it("goes when the client removes the note", async () => {
    await reply(s.coachA);
    const at = "2026-11-30T05:00:00.000Z";
    await sync(s.client1, [painFlag({ updatedAt: at, deletedAt: at })]);
    expect(await unseen(s.client1)).toEqual([]);
    expect((await reply(s.coachA)).status).toBe(404);
  });
});
