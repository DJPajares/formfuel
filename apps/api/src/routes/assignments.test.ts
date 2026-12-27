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

describe("plan assignment and rotation API", () => {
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
    let clock = new Date("2026-11-26T02:00:00Z");
    const app = createApp({
      services: noServices,
      webOrigins: [],
      auth: { verifyToken: keys.verifyToken, store: memory.store },
      now: () => clock,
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

    /** The client's copy of an assigned plan, as its coach reads it. */
    async function clientPlan(planId: string) {
      const res = await call("GET", `/plans/${planId}`, tokens.coachA);
      return (await res.json()) as { id: string; days: { id: string }[] };
    }

    return {
      ...memory,
      call,
      tokens,
      createPlan,
      clientPlan,
      setClock: (iso: string) => (clock = new Date(iso)),
    };
  }

  it("lists who trains on each plan: only active clients, never ended or other coaches' ones", async () => {
    const { call, tokens, createPlan, assignments } = await setup();
    const plan = await createPlan();
    expect(
      (await call("PUT", `/clients/${CLIENT_1}/assignment`, tokens.coachA, { planId: plan.id }))
        .status,
    ).toBe(200);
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

  it("lets only the client's active coach assign, and only their own plan", async () => {
    const { call, tokens, createPlan } = await setup();
    const plan = await createPlan();
    const path = `/clients/${CLIENT_1}/assignment`;
    const body = { planId: plan.id };

    expect((await call("PUT", path, undefined, body)).status).toBe(401);
    expect((await call("PUT", path, tokens.client1, body)).status).toBe(403);
    expect((await call("PUT", path, tokens.coachB, body)).status).toBe(403);
    expect((await call("PUT", `/clients/${CLIENT_2}/assignment`, tokens.coachA, body)).status).toBe(
      403,
    );

    // Coach B's plan can't be assigned by Coach A, even to Coach A's client.
    const otherPlan = await call("POST", "/plans", tokens.coachB, { title: "B's plan" });
    const { id: otherPlanId } = (await otherPlan.json()) as { id: string };
    expect((await call("PUT", path, tokens.coachA, { planId: otherPlanId })).status).toBe(404);

    expect((await call("PUT", path, tokens.coachA, { planId: "nope" })).status).toBe(422);
    expect((await call("PUT", path, tokens.coachA, { ...body, extra: 1 })).status).toBe(422);
  });

  it("returns Next up, estimated duration and weekly progress", async () => {
    const { call, tokens, createPlan, clientPlan } = await setup();
    const empty = await call("GET", overviewPath(CLIENT_1), tokens.client1);
    expect(await empty.json()).toEqual({ assignment: null });

    const library = await createPlan();
    const assigned = await call("PUT", `/clients/${CLIENT_1}/assignment`, tokens.coachA, {
      planId: library.id,
    });
    expect(assigned.status).toBe(200);
    // The client follows their own copy of the plan (PRD §8.5).
    const { planId } = (await assigned.clone().json()) as { planId: string };
    expect(planId).not.toBe(library.id);
    const plan = await clientPlan(planId);
    expect(await assigned.json()).toMatchObject({
      planId: plan.id,
      planTitle: "Upper Lower",
      startedAt: "2026-11-26T02:00:00.000Z",
    });

    const res = await call("GET", overviewPath(CLIENT_1), tokens.client1);
    const { assignment } = (await res.json()) as { assignment: Record<string, unknown> };
    expect(assignment).toMatchObject({
      planId: plan.id,
      dayCount: 4,
      nextUp: {
        dayId: plan.days[0]!.id,
        position: 0,
        title: "Day 1",
        muscleTags: ["frontDelts", "sideDelts"],
        // 60 + 30 + 2 × 40 + 3 × 90 = 440 s, rounds to 5 minutes
        estimatedMinutes: 5,
      },
      week: { weekStart: "2026-11-23", weekEnd: "2026-11-29", completed: 0, target: 3 },
    });
    // Every day in plan order, with the same header as Next up, for the Plan screen.
    const days = assignment.days as { dayId: string; position: number; title: string }[];
    expect(days.map((day) => [day.dayId, day.position, day.title])).toEqual(
      plan.days.map((day, i) => [day.id, i, `Day ${i + 1}`]),
    );
    expect(days[0]).toEqual(assignment.nextUp);
  });

  it("rotates by completion, wrapping and following out-of-order days", async () => {
    const { call, tokens, createPlan, clientPlan, sessions } = await setup();
    const res = await call("PUT", `/clients/${CLIENT_1}/assignment`, tokens.coachA, {
      planId: (await createPlan()).id,
    });
    const { id: assignmentId, planId } = (await res.json()) as { id: string; planId: string };
    const plan = await clientPlan(planId);
    const [d1, d2, , d4] = plan.days.map((d) => d.id) as [string, string, string, string];
    const nextUp = async (date = TODAY) => {
      const body = (await (
        await call("GET", overviewPath(CLIENT_1, date), tokens.client1)
      ).json()) as {
        assignment: { nextUp: { position: number }; week: { completed: number } };
      };
      return body.assignment;
    };
    const log = (planDayId: string | null, localDate: string, completedAt: string | null) =>
      sessions.push({ clientId: CLIENT_1, assignmentId, planDayId, localDate, completedAt });

    log(d1, "2026-11-23", "2026-11-23T10:00:00Z");
    log(d2, "2026-11-24", "2026-11-24T10:00:00Z");
    expect((await nextUp()).nextUp.position).toBe(2);
    expect((await nextUp()).week.completed).toBe(2);

    // An unfinished session moves nothing and doesn't count toward the week.
    log(d4, "2026-11-25", null);
    expect((await nextUp()).nextUp.position).toBe(2);
    expect((await nextUp()).week.completed).toBe(2);

    // Day 4 out of order, then Next up wraps to day 1.
    log(d4, "2026-11-26", "2026-11-26T10:00:00Z");
    expect((await nextUp()).nextUp.position).toBe(0);

    // Sunday late-night session completed after midnight counts on Sunday, not next week.
    log(d1, "2026-11-29", "2026-11-29T16:30:00Z");
    expect((await nextUp("2026-11-29")).week.completed).toBe(4);
    expect((await nextUp("2026-11-30")).week.completed).toBe(0);
    expect((await nextUp()).nextUp.position).toBe(1);
  });

  it("replaces the active assignment, which restarts rotation; re-assigning is a no-op", async () => {
    const { call, tokens, createPlan, clientPlan, sessions, assignments, setClock } = await setup();
    const first = await createPlan("First");
    const second = await createPlan("Second");
    const path = `/clients/${CLIENT_1}/assignment`;

    const a1 = (await (await call("PUT", path, tokens.coachA, { planId: first.id })).json()) as {
      id: string;
      planId: string;
    };
    sessions.push({
      clientId: CLIENT_1,
      assignmentId: a1.id,
      planDayId: (await clientPlan(a1.planId)).days[0]!.id,
      localDate: TODAY,
      completedAt: "2026-11-26T03:00:00Z",
    });

    setClock("2026-11-26T05:00:00Z");
    const again = (await (await call("PUT", path, tokens.coachA, { planId: first.id })).json()) as {
      id: string;
    };
    expect(again.id).toBe(a1.id);
    // So is assigning the client's own copy.
    const copy = (await (await call("PUT", path, tokens.coachA, { planId: a1.planId })).json()) as {
      id: string;
    };
    expect(copy.id).toBe(a1.id);

    const a2 = (await (await call("PUT", path, tokens.coachA, { planId: second.id })).json()) as {
      id: string;
    };
    expect(a2.id).not.toBe(a1.id);
    expect(assignments.filter((a) => a.clientId === CLIENT_1 && a.endedAt === null)).toHaveLength(
      1,
    );
    expect(assignments.find((a) => a.id === a1.id)?.endedAt?.toISOString()).toBe(
      "2026-11-26T05:00:00.000Z",
    );
    // The session logged under the old plan stays and still counts for the week.
    const { assignment } = (await (
      await call("GET", overviewPath(CLIENT_1), tokens.coachA)
    ).json()) as {
      assignment: { planTitle: string; nextUp: { position: number }; week: { completed: number } };
    };
    expect(assignment).toMatchObject({ planTitle: "Second", nextUp: { position: 0 } });
    expect(assignment.week.completed).toBe(1);
  });

  it("copies a template for each client, so copies are independent", async () => {
    const memory = await setup();
    const { call, tokens, createPlan, plans, links } = memory;
    links.push({ coachId: COACH_A, clientId: CLIENT_2, status: "active" });
    const template = await createPlan("Template");
    plans.get(template.id)!.isTemplate = true;

    const r1 = await call("PUT", `/clients/${CLIENT_1}/assignment`, tokens.coachA, {
      planId: template.id,
    });
    const r2 = await call("PUT", `/clients/${CLIENT_2}/assignment`, tokens.coachA, {
      planId: template.id,
    });
    const c1 = (await r1.json()) as { planId: string; planTitle: string };
    const c2 = (await r2.json()) as { planId: string };
    expect(c1.planTitle).toBe("Template");
    expect(new Set([template.id, c1.planId, c2.planId]).size).toBe(3);
    expect(plans.get(c1.planId)?.isTemplate).toBeFalsy();
    expect(plans.get(c1.planId)?.detail.days[0]?.id).not.toBe(template.days[0]!.id);
  });

  it("ends the assignment when coaching ends, so the ex-coach can't steer it", async () => {
    const { call, tokens, createPlan, sessions } = await setup();
    const plan = await createPlan();
    const res = await call("PUT", `/clients/${CLIENT_1}/assignment`, tokens.coachA, {
      planId: plan.id,
    });
    const { id: assignmentId } = (await res.json()) as { id: string };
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
