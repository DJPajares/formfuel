import { beforeAll, describe, expect, it } from "vitest";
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

const EX_PRESS = "0193a8f0-0000-7000-8000-000000000101";
const EXERCISES: MemoryExercise[] = [
  {
    id: EX_PRESS,
    name: "Overhead Press",
    primaryMuscles: ["frontDelts", "sideDelts"],
    secondaryMuscles: ["triceps"],
    equipment: "barbell",
    imagePath: null,
    videoUrl: null,
    animationClip: null,
    defaultCues: ["Brace"],
    ownerCoachId: null,
  },
];

const TODAY = "2026-11-26"; // a Thursday; the week is 2026-11-23 to 2026-11-29

const overviewPath = (clientId: string, date = TODAY) =>
  `/clients/${clientId}/assignment?date=${date}`;

describe("the client's active plan", () => {
  let keys: Awaited<ReturnType<typeof testKeys>>;

  beforeAll(async () => {
    keys = await testKeys();
  });

  async function setup() {
    const memory = memoryStore(
      [
        { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
        { coachId: COACH_A, clientId: CLIENT_2, status: "ended" },
        { coachId: COACH_B, clientId: CLIENT_2, status: "invited" },
      ],
      EXERCISES,
    );
    for (const [id, isCoach] of [
      [COACH_A, true],
      [COACH_B, true],
      [CLIENT_1, false],
      [CLIENT_2, false],
    ] as const) {
      memory.users.set(id, { id, displayName: id, unitPreference: "kg", isCoach });
    }
    const app = createApp({
      services: noServices,
      webOrigins: [],
      auth: { verifyToken: keys.verifyToken, store: memory.store },
      now: () => new Date("2026-11-26T02:00:00Z"),
    });
    const tokens = {
      coachA: await keys.sign(COACH_A),
      coachB: await keys.sign(COACH_B),
      client1: await keys.sign(CLIENT_1),
      client2: await keys.sign(CLIENT_2),
    };
    const call = (method: string, path: string, token?: string, body?: unknown) =>
      app.request(path, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });

    /** Creates a 4-day plan owned by Coach A, weekly target 3. */
    async function createPlan(title = "Upper Lower") {
      const created = await call("POST", "/plans", tokens.coachA, { title, weeklyTarget: 3 });
      const { id } = (await created.json()) as { id: string };
      const days = ["Day 1", "Day 2", "Day 3", "Day 4"].map((dayTitle) => ({
        title: dayTitle,
        description: null,
        exercises: [
          {
            exerciseId: EX_PRESS,
            restSeconds: 90,
            cues: [],
            sets: [
              { setType: "warmup", repMin: 10, repMax: 10, targetLoadKg: null, targetRir: null },
              { setType: "working", repMin: 6, repMax: 8, targetLoadKg: 40, targetRir: 2 },
              { setType: "working", repMin: 6, repMax: 8, targetLoadKg: 40, targetRir: 2 },
            ],
          },
        ],
      }));
      const saved = await call("PUT", `/plans/${id}`, tokens.coachA, {
        title,
        description: null,
        weeklyTarget: 3,
        days,
      });
      return (await saved.json()) as { id: string; days: { id: string }[] };
    }

    return {
      ...memory,
      call,
      tokens,
      createPlan,
    };
  }

  it("lists who trains on each plan: only active clients, never ended or other coaches' ones", async () => {
    const { call, tokens, createPlan, assignments, follow } = await setup();
    const plan = await createPlan();
    follow(CLIENT_1, plan.id);
    // An assignment left over for a client whose relationship ended stays hidden.
    assignments.push({
      id: "0193a8f0-0000-7000-8000-00000000a0a1",
      planId: plan.id,
      clientId: CLIENT_2,
      startedAt: new Date("2026-11-01T00:00:00Z"),
      endedAt: null,
    });
    const listed = (await (await call("GET", "/plans", tokens.coachA)).json()) as {
      plans: {
        id: string;
        dayCount: number;
        supersetCount: number;
        days: { title: string; exerciseCount: number; estimatedMinutes: number }[];
        assignees: { id: string; displayName: string; isSelf: boolean }[];
      }[];
    };
    const summary = listed.plans.find((p) => p.id === plan.id);
    expect(summary?.assignees).toEqual([{ id: CLIENT_1, displayName: CLIENT_1, isSelf: false }]);
    expect(summary?.dayCount).toBe(4);
    expect(summary?.supersetCount).toBe(0);
    // 60 s setup + 30 + 40 + 40 s of sets + 3 × 90 s rest = 440 s, about 5 minutes.
    expect(summary?.days[0]).toEqual({ title: "Day 1", exerciseCount: 1, estimatedMinutes: 5 });
    // Another coach never sees Coach A's plans or clients.
    const other = (await (await call("GET", "/plans", tokens.coachB)).json()) as {
      plans: unknown[];
    };
    expect(other.plans).toEqual([]);
  });

  it("lets only the client and their active coach read the assignment", async () => {
    const { call, tokens } = await setup();
    expect((await call("GET", overviewPath(CLIENT_1))).status).toBe(401);
    expect((await call("GET", overviewPath(CLIENT_1), tokens.client1)).status).toBe(200);
    expect((await call("GET", overviewPath(CLIENT_1), tokens.coachA)).status).toBe(200);
    // Another coach, another client, and an ended coach are refused.
    expect((await call("GET", overviewPath(CLIENT_1), tokens.coachB)).status).toBe(403);
    expect((await call("GET", overviewPath(CLIENT_1), tokens.client2)).status).toBe(403);
    expect((await call("GET", overviewPath(CLIENT_2), tokens.coachA)).status).toBe(403);
    // An invite that isn't accepted yet gives no access.
    expect((await call("GET", overviewPath(CLIENT_2), tokens.coachB)).status).toBe(403);
    // The date is required and must be a calendar date.
    expect((await call("GET", `/clients/${CLIENT_1}/assignment`, tokens.client1)).status).toBe(422);
    expect((await call("GET", overviewPath(CLIENT_1, "2026-13-01"), tokens.client1)).status).toBe(
      422,
    );
  });

  it("returns Next up, estimated duration and the week of a calendar", async () => {
    const { call, tokens, createPlan, follow, scheduled, sessions } = await setup();
    const empty = await call("GET", overviewPath(CLIENT_1), tokens.client1);
    expect(await empty.json()).toEqual({ assignment: null });

    const library = await createPlan();
    const { id, plan } = follow(CLIENT_1, library.id, new Date("2026-11-26T02:00:00Z"));
    const [d1, d2] = plan.days;
    const row = (n: number, day: typeof d1, localDate: string) => {
      const scheduledId = `0193a8f0-0000-7000-8000-00000000b00${n}`;
      scheduled.push({
        id: scheduledId,
        assignmentId: id,
        planDayId: day!.id,
        dayTitle: day!.title,
        localDate,
      });
      return scheduledId;
    };
    const monday = row(1, d1, "2026-11-23");
    row(2, d2, TODAY);
    sessions.push({
      id: "0193a8f0-0000-7000-8000-00000000c001",
      clientId: CLIENT_1,
      assignmentId: id,
      planDayId: d1!.id,
      scheduledWorkoutId: monday,
      localDate: "2026-11-23",
      completedAt: "2026-11-23T10:00:00Z",
    });

    const res = await call("GET", overviewPath(CLIENT_1), tokens.client1);
    const { assignment } = (await res.json()) as { assignment: Record<string, unknown> };
    expect(assignment).toMatchObject({
      planId: plan.id,
      sourcePlanId: library.id,
      scheduleMode: "calendar",
      startedAt: "2026-11-26T02:00:00.000Z",
      nextUp: {
        dayId: d2!.id,
        position: 1,
        title: "Day 2",
        muscleTags: ["frontDelts", "sideDelts"],
        // 60 + 30 + 2 × 40 + 3 × 90 = 440 s, rounds to 5 minutes
        estimatedMinutes: 5,
      },
      week: { weekStart: "2026-11-23", weekEnd: "2026-11-29", completed: 1, target: 2 },
    });
    // Only the days this week and next show, with the same header as Next up.
    const days = assignment.days as { dayId: string }[];
    expect(days.map((day) => day.dayId)).toEqual([d1!.id, d2!.id]);
    expect(days[1]).toEqual(assignment.nextUp);
  });

  it("ends the assignment when coaching ends, so the ex-coach can't steer it", async () => {
    const { call, tokens, createPlan, follow, sessions } = await setup();
    const { id: assignmentId, plan } = follow(CLIENT_1, (await createPlan()).id);
    sessions.push({
      clientId: CLIENT_1,
      assignmentId,
      planDayId: plan.days[0]!.id,
      localDate: TODAY,
      completedAt: "2026-11-26T03:00:00Z",
    });

    expect((await call("DELETE", `/coach/clients/${CLIENT_1}`, tokens.coachA)).status).toBe(204);
    const after = await call("GET", overviewPath(CLIENT_1), tokens.client1);
    expect(await after.json()).toEqual({ assignment: null });
    // The logged session is untouched.
    expect(sessions.find((s) => s.assignmentId === assignmentId)).toBeDefined();
  });
});
