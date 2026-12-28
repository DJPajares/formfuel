import { uuidv7 } from "@formfuel/shared";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// The coach's library: plans and templates (PRD §6).

const { calendar, exercise, link, models, person, signedOut } = useTestApp();

interface PlanDetail {
  id: string;
  title: string;
  isTemplate: boolean;
  days: {
    id: string;
    title: string;
    position: number;
    exercises: {
      id: string;
      restSeconds: number;
      supersetGroup: number | null;
      activeRest: boolean;
      sets: {
        setType: string;
        targetLoadKg: number | null;
        targetDurationSeconds: number | null;
      }[];
    }[];
  }[];
}

const SET = { setType: "working", repMin: 5, repMax: 5, targetLoadKg: 100, targetRir: 2 };

const day = (title: string, exercises: unknown[] = [], id?: string) => ({
  ...(id && { id }),
  title,
  description: null,
  exercises,
});

const lift = (exerciseId: string, more: object = {}) => ({
  exerciseId,
  restSeconds: 90,
  cues: [],
  sets: [SET],
  ...more,
});

const body = (title: string, days: unknown[]) => ({
  title,
  description: null,
  weeklyTarget: 3,
  days,
});

async function setup() {
  const [coach, other, client] = [
    await person({ isCoach: true }),
    await person({ isCoach: true }),
    await person(),
  ];
  const [squat, bench] = [await exercise("Back Squat"), await exercise("Bench Press")];
  /** Creates a plan of the coach's and saves these days to it. */
  const create = async (title: string, days: unknown[] = []) => {
    const created = await coach.call("POST", "/plans", { title });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as PlanDetail;
    const saved = await coach.call("PUT", `/plans/${id}`, body(title, days));
    expect(saved.status).toBe(200);
    return (await saved.json()) as PlanDetail;
  };
  const read = async (id: string) =>
    (await (await coach.call("GET", `/plans/${id}`)).json()) as PlanDetail;
  return { coach, other, client, squat, bench, create, read };
}

describe("the plan library", () => {
  it("is for signed-in coaches, each with their own plans", async () => {
    const { coach, other, client, create } = await setup();
    const { id } = await create("Mine", [day("A")]);
    const requests = [
      ["GET", "/plans"],
      ["POST", "/plans", { title: "Nope" }],
      ["GET", `/plans/${id}`],
      ["PUT", `/plans/${id}`, body("Nope", [])],
      ["DELETE", `/plans/${id}`],
      ["POST", `/plans/${id}/copy`, { asTemplate: true }],
    ] as const;
    for (const [method, path, input] of requests) {
      expect((await signedOut(method, path, input)).status).toBe(401);
      expect((await client.call(method, path, input)).status).toBe(403);
    }
    const onPlan = requests.filter(([, path]) => path !== "/plans");
    for (const [method, path, input] of onPlan) {
      expect((await other.call(method, path, input)).status).toBe(404);
    }
    expect(await (await other.call("GET", "/plans")).json()).toEqual({ plans: [] });
    expect(await (await coach.call("GET", `/plans/${id}`)).json()).toMatchObject({ title: "Mine" });
  });

  it("creates, saves, reorders and deletes a plan", async () => {
    const { coach, squat, bench, create, read } = await setup();
    const saved = await create("Upper / Lower", [
      day("Lower A", [
        lift(squat, {
          activeRest: true,
          sets: [
            { ...SET, setType: "warmup", targetLoadKg: 42.5, targetRir: null },
            SET,
            { ...SET, setType: "drop" },
          ],
        }),
      ]),
      day("Upper A", [
        lift(bench, {
          sets: [{ ...SET, repMin: 0, repMax: 0, targetLoadKg: null, targetDurationSeconds: 45 }],
        }),
      ]),
    ]);
    expect(saved.days.map((d) => [d.title, d.position])).toEqual([
      ["Lower A", 0],
      ["Upper A", 1],
    ]);
    const [lower, upper] = saved.days;
    expect(lower!.exercises[0]).toMatchObject({ exerciseId: squat, activeRest: true });
    expect(lower!.exercises[0]!.sets.map((s) => [s.setType, s.targetLoadKg])).toEqual([
      ["warmup", 42.5],
      ["working", 100],
      ["drop", 100],
    ]);
    expect(upper!.exercises[0]!.sets[0]!.targetDurationSeconds).toBe(45);

    // Kept days keep their id in any order, a new one goes between them, and one left out goes.
    const reorder = async (days: unknown[]) => {
      const res = await coach.call("PUT", `/plans/${saved.id}`, body("Upper / Lower", days));
      expect(res.status).toBe(200);
      return ((await res.json()) as PlanDetail).days.map((d) => [d.title, d.position]);
    };
    expect(
      await reorder([day("Upper B", [], upper!.id), day("New"), day("Lower B", [], lower!.id)]),
    ).toEqual([
      ["Upper B", 0],
      ["New", 1],
      ["Lower B", 2],
    ]);
    const after = await read(saved.id);
    expect([after.days[0]!.id, after.days[2]!.id]).toEqual([upper!.id, lower!.id]);
    expect(await reorder([day("Lower", [], lower!.id)])).toEqual([["Lower", 0]]);

    expect(await (await coach.call("GET", "/plans")).json()).toMatchObject({
      plans: [{ id: saved.id, dayCount: 1 }],
    });
    expect((await coach.call("DELETE", `/plans/${saved.id}`)).status).toBe(204);
    expect((await coach.call("GET", `/plans/${saved.id}`)).status).toBe(404);
  });

  it("keeps the plan whole when two saves overlap", async () => {
    const { coach, squat, create, read } = await setup();
    const { id } = await create("Plan");
    const save = async (days: unknown[]) =>
      (await coach.call("PUT", `/plans/${id}`, body("Plan", days))).status;
    const days = [day("A", [lift(squat)]), day("B")];
    expect(await Promise.all([save(days), save(days), save(days)])).toEqual([200, 200, 200]);
    const { days: stored } = await read(id);
    expect(stored.map((d) => [d.title, d.position])).toEqual([
      ["A", 0],
      ["B", 1],
    ]);
    expect(await save(stored.map((d) => day(d.title, [], d.id)))).toBe(200);
  });

  it("keeps every detail through a copy and onto a client's calendar", async () => {
    const { coach, client, squat, create, read } = await setup();
    await link(coach, client, "active");
    const detail = {
      exerciseId: squat,
      supersetGroup: null,
      restSeconds: 75,
      trackingMode: "duration",
      section: "cooldown",
      activeRest: true,
      cues: ["Brace", "Slow down"],
    };
    const set = { ...SET, repMin: 0, targetLoadKg: 42.5, targetDurationSeconds: 45 };
    const source = await create("Source", [day("A", [{ ...detail, sets: [set] }])]);
    const expected = [{ title: "A", exercises: [{ ...detail, sets: [set] }] }];
    expect(source.days).toMatchObject(expected);

    const copied = await coach.call("POST", `/plans/${source.id}/copy`, { asTemplate: false });
    expect(((await copied.json()) as PlanDetail).days).toMatchObject(expected);

    const added = await coach.call("POST", `/clients/${client.id}/calendar`, {
      entries: [{ id: uuidv7(), localDate: "2026-12-01", dayId: source.days[0]!.id }],
      calendarTitle: "Training",
      localDate: "2026-12-01",
    });
    const { planId } = (await added.json()) as { planId: string };
    expect((await read(planId)).days).toMatchObject(expected);
  });

  it("keeps the weekly frequency when a save leaves it out, and lists the last saved first", async () => {
    const { coach, create } = await setup();
    const first = await create("First");
    const second = await create("Second");
    const save = async (input: object) =>
      (await coach.call("PUT", `/plans/${first.id}`, { ...body("First", []), ...input })).json();
    const flexible = { frequency: "flexible", weeklyTargetMax: 5, suggestedWeekdays: [2, 4, 6] };
    expect(await save(flexible)).toMatchObject(flexible);
    expect(await save({})).toMatchObject(flexible);
    expect(await save({ frequency: "strict" })).toMatchObject({ weeklyTargetMax: null });
    const { plans } = (await (await coach.call("GET", "/plans")).json()) as { plans: PlanDetail[] };
    expect(plans.map((plan) => plan.id)).toEqual([first.id, second.id]);
  });

  it("gives a day id of another plan a new one, leaving that plan alone", async () => {
    const { create, read } = await setup();
    const first = await create("First", [day("A")]);
    const second = await create("Second", [day("B", [], first.days[0]!.id)]);
    expect(second.days[0]!.id).not.toBe(first.days[0]!.id);
    expect((await read(first.id)).days.map((d) => d.title)).toEqual(["A"]);
  });

  it("refuses bad rep ranges, too many days and exercises the coach can't use", async () => {
    const { coach, other, squat, create, read } = await setup();
    const { id } = await create("Plan", [day("Kept")]);
    const secret = await exercise("Secret Press", other.id);
    const status = async (days: unknown[]) =>
      (await coach.call("PUT", `/plans/${id}`, body("Changed", days))).status;
    expect(await status([day("A", [lift(squat, { sets: [{ ...SET, repMin: 12 }] })])])).toBe(422);
    expect(await status([day("A", [lift(secret)])])).toBe(422);
    expect(await status(Array.from({ length: 15 }, () => day("A")))).toBe(422);
    expect(await read(id)).toMatchObject({ title: "Plan", days: [{ title: "Kept" }] });
  });

  it("saves supersets as adjacent runs and renumbers stray groups", async () => {
    const { squat, bench, create } = await setup();
    // 7,7 is a superset; the lone 7 after a gap and the lone 3 are not.
    const { days } = await create("Supersets", [
      day("A", [
        lift(squat, { supersetGroup: 7 }),
        lift(bench, { supersetGroup: 7 }),
        lift(squat),
        lift(bench, { supersetGroup: 7 }),
        lift(squat, { supersetGroup: 3 }),
      ]),
    ]);
    expect(days[0]!.exercises.map((e) => e.supersetGroup)).toEqual([1, 1, null, null, null]);
  });

  it("copies plans and templates, each copy independent", async () => {
    const { coach, squat, bench, create, read } = await setup();
    const days = (restSeconds: number) => [
      day("A", [
        lift(squat, { supersetGroup: 1, restSeconds }),
        lift(bench, { supersetGroup: 1, restSeconds }),
      ]),
    ];
    const source = await create("Source", days(90));
    const copy = async (id: string, input: object) => {
      const res = await coach.call("POST", `/plans/${id}/copy`, input);
      expect(res.status).toBe(201);
      return (await res.json()) as PlanDetail;
    };
    const template = await copy(source.id, { asTemplate: true });
    expect(template).toMatchObject({ title: "Source", isTemplate: true });
    expect(template.days[0]!.exercises.map((e) => e.supersetGroup)).toEqual([1, 1]);
    const p1 = await copy(template.id, { asTemplate: false });
    const p2 = await copy(template.id, { asTemplate: false, title: "Source (Copy)" });

    const ids = [source, template, p1, p2].flatMap((p) => [
      p.id,
      ...p.days.flatMap((d) => [d.id, ...d.exercises.map((e) => e.id)]),
    ]);
    expect(new Set(ids).size).toBe(ids.length);

    // Editing one changes no other.
    await coach.call("PUT", `/plans/${p1.id}`, body("P1", days(30)));
    await coach.call("PUT", `/plans/${template.id}`, body("Template v2", days(150)));
    const all = await Promise.all([source, template, p1, p2].map((p) => read(p.id)));
    expect(all.map((p) => [p.title, p.days[0]!.exercises[0]!.restSeconds, p.isTemplate])).toEqual([
      ["Source", 90, false],
      ["Template v2", 150, true],
      ["P1", 30, false],
      ["Source (Copy)", 90, false],
    ]);

    // Deleting the template leaves its plans.
    expect((await coach.call("DELETE", `/plans/${template.id}`)).status).toBe(204);
    expect((await read(p2.id)).days).toHaveLength(1);

    for (const title of ["", "   ", "x".repeat(121)]) {
      const bad = await coach.call("POST", `/plans/${source.id}/copy`, {
        asTemplate: false,
        title,
      });
      expect(bad.status).toBe(422);
    }
    expect((await coach.call("POST", "/plans/nope/copy", { asTemplate: true })).status).toBe(422);
  });

  it("lists who trains on each plan: only active clients of this coach", async () => {
    const { coach, other, squat, create } = await setup();
    const plan = await create("Upper Lower", [day("Day 1", [lift(squat, { sets: [SET, SET] })])]);
    const theirs = async (displayName: string, status: "active" | "ended", coachId = coach.id) => {
      const client = await person({ displayName });
      await link({ id: coachId }, client, status);
      const { plan: copy } = await calendar(client.id, coachId, ["Day 1"], squat);
      await models.Plan.where({ id: copy.id }).updateFirst({ sourcePlanId: plan.id });
      return client;
    };
    const zoe = await theirs("Zoe", "active");
    const abe = await theirs("Abe", "active");
    // Calendars left over for a client who left, and another coach's.
    await theirs("Gone", "ended");
    await theirs("Elsewhere", "active", other.id);

    const { plans } = (await (await coach.call("GET", "/plans")).json()) as { plans: unknown[] };
    // The clients' calendars are plans too, but not in the library.
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({
      id: plan.id,
      dayCount: 1,
      supersetCount: 0,
      // 60 s setup + 2 × 40 s of sets + 90 s rest = 230 s.
      days: [{ title: "Day 1", exerciseCount: 1, estimatedMinutes: 5 }],
      assignees: [
        { id: abe.id, displayName: "Abe", isSelf: false },
        { id: zoe.id, displayName: "Zoe", isSelf: false },
      ],
    });
  });
});

describe("a client's calendar as a plan", () => {
  it("can be read but not saved as one", async () => {
    const { coach, client, squat, read } = await setup();
    await link(coach, client, "active");
    const { plan } = await calendar(client.id, coach.id, ["A", "B"], squat);
    expect((await coach.call("PUT", `/plans/${plan.id}`, body("Changed", []))).status).toBe(409);
    expect(await read(plan.id)).toMatchObject({ title: "Training", days: [{}, {}] });
  });

  it("goes when the coach deletes it, and the client's logged history stays (PRD §5)", async () => {
    const { coach, client, squat } = await setup();
    await link(coach, client, "active");
    const { assignmentId, plan } = await calendar(client.id, coach.id, ["A"], squat);
    const [scheduledId, sessionId] = [uuidv7(), uuidv7()];
    const localDate = "2026-12-01";
    await models.ScheduledWorkout.create({
      id: scheduledId,
      assignmentId,
      planDayId: plan.days[0]!.id,
      dayTitle: "A",
      localDate,
    });
    const at = new Date(`${localDate}T09:00:00Z`);
    await models.WorkoutSession.create({
      id: sessionId,
      clientId: client.id,
      assignmentId,
      planDayId: plan.days[0]!.id,
      planDayTitle: "A",
      scheduledWorkoutId: scheduledId,
      localDate,
      startedAt: at,
      completedAt: at,
      updatedAt: at,
    });
    expect((await coach.call("DELETE", `/plans/${plan.id}`)).status).toBe(204);
    expect(await models.Assignment.first({ id: assignmentId })).toBeNull();
    expect(await models.WorkoutSession.first({ id: sessionId })).toMatchObject({
      planDayTitle: "A",
      completedAt: at,
      assignmentId: null,
      planDayId: null,
      scheduledWorkoutId: null,
    });
  });
});
