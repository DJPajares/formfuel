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

// The simple planning model (PRD §8.3): a coach puts workouts on a client's calendar, a plan's
// workouts spread over dates or one session at a time. Library days are copied in.

const EX_PRESS = "0193a8f0-0000-7000-8000-000000000101";
const EXERCISES: MemoryExercise[] = [
  {
    id: EX_PRESS,
    name: "Overhead Press",
    primaryMuscles: ["frontDelts"],
    secondaryMuscles: [],
    equipment: "barbell",
    imagePath: null,
    videoUrl: null,
    animationClip: null,
    defaultCues: [],
    ownerCoachId: null,
  },
];

// A Wednesday.
const TODAY = "2026-12-02";
const SOLO = "0193a8f0-0000-7000-8000-0000000000d9";
const CLIENT_3 = "0193a8f0-0000-7000-8000-0000000000c3";
let nextId = 1;
const newId = () =>
  `0193a8f0-0000-7000-8000-${(0xe0000000000 + nextId++).toString(16).padStart(12, "0")}`;

interface Entry {
  id: string;
  dayId: string | null;
  title: string;
  localDate: string;
}

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore(
    [
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_A, clientId: CLIENT_2, status: "ended" },
      { coachId: COACH_A, clientId: CLIENT_3, status: "active" },
    ],
    EXERCISES,
  );
  for (const [id, isCoach] of [
    [COACH_A, true],
    [COACH_B, true],
    [CLIENT_1, false],
    [CLIENT_2, false],
    [CLIENT_3, false],
  ] as const) {
    mem.users.set(id, { id, displayName: id, unitPreference: "kg", isCoach });
  }
  mem.users.set(SOLO, {
    id: SOLO,
    displayName: "Solo",
    unitPreference: "kg",
    isCoach: true,
    selfCoached: true,
  });
  const app = createApp({
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => new Date(`${TODAY}T02:00:00Z`),
  });
  const call = async (method: string, path: string, as?: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: {
        ...(as ? { Authorization: `Bearer ${await keys.sign(as)}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  /** A plan of `owner`'s with the given day titles, one exercise each. */
  async function createPlan(title: string, dayTitles = ["Upper", "Lower"], owner = COACH_A) {
    const created = await call("POST", "/plans", owner, { title });
    const { id } = (await created.json()) as { id: string };
    const saved = await call("PUT", `/plans/${id}`, owner, {
      title,
      description: null,
      weeklyTarget: null,
      days: dayTitles.map((dayTitle) => ({
        title: dayTitle,
        description: null,
        exercises: [
          {
            exerciseId: EX_PRESS,
            restSeconds: 90,
            cues: [],
            sets: [{ setType: "working", repMin: 5, repMax: 5, targetLoadKg: 50, targetRir: 2 }],
          },
        ],
      })),
    });
    expect(saved.status).toBe(200);
    return (await saved.json()) as { id: string; days: { id: string; title: string }[] };
  }

  const add = (entries: object[], extra: object = {}, as = COACH_A, clientId = CLIENT_1) =>
    call("POST", `/clients/${clientId}/calendar`, as, {
      entries,
      calendarTitle: "Training",
      localDate: TODAY,
      ...extra,
    });

  const schedule = async (clientId = CLIENT_1, as = CLIENT_1) => {
    const res = await call(
      "GET",
      `/clients/${clientId}/schedule?from=2026-11-30&to=2026-12-31`,
      as,
    );
    expect(res.status).toBe(200);
    return (await res.json()) as { scheduleMode: string | null; entries: Entry[] };
  };

  return { mem, call, createPlan, add, schedule };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("POST /clients/{clientId}/calendar", () => {
  it("lets only the client's coach, or a solo user for themselves, plan the calendar", async () => {
    const plan = await s.createPlan("Split");
    const entry = () => [{ id: newId(), localDate: TODAY, dayId: plan.days[0]!.id }];
    expect((await s.call("POST", `/clients/${CLIENT_1}/calendar`, undefined, {})).status).toBe(401);
    expect((await s.add(entry(), {}, CLIENT_1)).status).toBe(403);
    expect((await s.add(entry(), {}, COACH_B)).status).toBe(403);
    // Coaching ended.
    expect((await s.add(entry(), {}, COACH_A, CLIENT_2)).status).toBe(403);
    expect((await s.add(entry())).status).toBe(201);

    const own = await s.createPlan("Mine", ["Full body"], SOLO);
    const solo = await s.add(
      [{ id: newId(), localDate: TODAY, dayId: own.days[0]!.id }],
      {},
      SOLO,
      SOLO,
    );
    expect(solo.status).toBe(201);
    expect((await s.schedule(SOLO, SOLO)).entries.map((e) => e.title)).toEqual(["Full body"]);
  });

  it("spreads a plan's workouts on the calendar, each date its own copy of the workout", async () => {
    const plan = await s.createPlan("Split");
    const [upper, lower] = plan.days;
    const res = await s.add([
      { id: newId(), localDate: "2026-12-02", dayId: upper!.id },
      { id: newId(), localDate: "2026-12-04", dayId: lower!.id },
      { id: newId(), localDate: "2026-12-07", dayId: upper!.id },
    ]);
    expect(res.status).toBe(201);
    const { planId } = (await res.json()) as { planId: string };
    expect(planId).not.toBe(plan.id);

    const { scheduleMode, entries } = await s.schedule();
    expect(scheduleMode).toBe("calendar");
    expect(entries.map((e) => [e.localDate, e.title])).toEqual([
      ["2026-12-02", "Upper"],
      ["2026-12-04", "Lower"],
      ["2026-12-07", "Upper"],
    ]);
    // Each date is its own session: the two Upper dates don't share a copy.
    expect(new Set(entries.map((e) => e.dayId)).size).toBe(3);
    expect([upper!.id, lower!.id]).not.toContain(entries[0]!.dayId);

    // Editing a session on the calendar leaves the library plan as it was.
    const renamed = await s.call(
      "PUT",
      `/clients/${CLIENT_1}/schedule/${entries[0]!.id}/session`,
      COACH_A,
      { title: "Upper (client)", description: null, exercises: [] },
    );
    expect(renamed.status).toBe(200);
    const library = (await (await s.call("GET", `/plans/${plan.id}`, COACH_A)).json()) as {
      days: { title: string; exercises: unknown[] }[];
    };
    expect(library.days.map((d) => [d.title, d.exercises.length])).toEqual([
      ["Upper", 1],
      ["Lower", 1],
    ]);
    // The calendar stays out of the coach's plan list.
    const list = (await (await s.call("GET", "/plans", COACH_A)).json()) as {
      plans: { id: string; assignees: { id: string }[] }[];
    };
    expect(list.plans.map((p) => p.id)).toEqual([plan.id]);
    // Without naming the plan being spread, it shows no one training on it.
    expect(list.plans[0]!.assignees).toEqual([]);
    const named = await s.add([{ id: newId(), localDate: "2026-12-09", dayId: upper!.id }], {
      planId: plan.id,
    });
    expect(named.status).toBe(201);
    const after = (await (await s.call("GET", "/plans", COACH_A)).json()) as {
      plans: { assignees: { id: string }[] }[];
    };
    expect(after.plans[0]!.assignees.map((a) => a.id)).toEqual([CLIENT_1]);
  });

  it("edits one session only: other dates of the same workout and the plan stay as they are", async () => {
    const plan = await s.createPlan("Split");
    const [upper] = plan.days;
    expect(
      (
        await s.add([
          { id: newId(), localDate: "2026-12-02", dayId: upper!.id },
          { id: newId(), localDate: "2026-12-09", dayId: upper!.id },
        ])
      ).status,
    ).toBe(201);
    const [first, second] = (await s.schedule()).entries;
    const path = `/clients/${CLIENT_1}/schedule/${first!.id}/session`;

    const opened = await s.call("GET", path, COACH_A);
    expect(opened.status).toBe(200);
    const session = (await opened.json()) as {
      localDate: string;
      locked: boolean;
      day: { title: string; exercises: unknown[] };
    };
    expect([session.localDate, session.locked, session.day.title]).toEqual([
      "2026-12-02",
      false,
      "Upper",
    ]);
    expect(session.day.exercises).toHaveLength(1);

    const saved = await s.call("PUT", path, COACH_A, {
      title: "Upper (light)",
      description: null,
      exercises: [],
    });
    expect(saved.status).toBe(200);
    const after = (await s.schedule()).entries;
    expect(after.map((e) => [e.localDate, e.title])).toEqual([
      ["2026-12-02", "Upper (light)"],
      ["2026-12-09", "Upper"],
    ]);
    const other = (await (
      await s.call("GET", `/clients/${CLIENT_1}/schedule/${second!.id}/session`, COACH_A)
    ).json()) as { day: { exercises: unknown[] } };
    expect(other.day.exercises).toHaveLength(1);
    const library = (await (await s.call("GET", `/plans/${plan.id}`, COACH_A)).json()) as {
      days: { title: string; exercises: unknown[] }[];
    };
    expect(library.days[0]!.title).toBe("Upper");
    expect(library.days[0]!.exercises).toHaveLength(1);
  });

  it("splits a workout an older calendar shares between dates before editing one of them", async () => {
    const plan = await s.createPlan("Split");
    await s.add([{ id: newId(), localDate: "2026-12-02", dayId: plan.days[0]!.id }]);
    const [first] = (await s.schedule()).entries;
    // Placing a calendar day on another date by id shares it, as older calendars did.
    const placed = await s.call("POST", `/clients/${CLIENT_1}/schedule`, COACH_A, {
      entries: [{ id: newId(), dayId: first!.dayId, localDate: "2026-12-09" }],
    });
    expect(placed.status).toBe(204);
    const saved = await s.call(
      "PUT",
      `/clients/${CLIENT_1}/schedule/${first!.id}/session`,
      COACH_A,
      {
        title: "Upper (light)",
        description: null,
        exercises: [],
      },
    );
    expect(saved.status).toBe(200);
    const entries = (await s.schedule()).entries;
    expect(entries.map((e) => e.title)).toEqual(["Upper (light)", "Upper"]);
    expect(entries[0]!.dayId).not.toBe(entries[1]!.dayId);
    expect(entries[1]!.dayId).toBe(first!.dayId);
  });

  it("lets only the calendar's planner open or edit a session", async () => {
    const plan = await s.createPlan("Split");
    await s.add([{ id: newId(), localDate: TODAY, dayId: plan.days[0]!.id }]);
    const [entry] = (await s.schedule()).entries;
    const path = `/clients/${CLIENT_1}/schedule/${entry!.id}/session`;
    const body = { title: "Changed", description: null, exercises: [] };
    expect((await s.call("GET", path, COACH_B)).status).toBe(403);
    expect((await s.call("PUT", path, COACH_B, body)).status).toBe(403);
    // The client sees their calendar, but only the coach plans it.
    expect((await s.call("GET", path, CLIENT_1)).status).toBe(403);
    expect((await s.call("PUT", path, CLIENT_1, body)).status).toBe(403);
    expect(
      (await s.call("GET", `/clients/${CLIENT_2}/schedule/${entry!.id}/session`, COACH_A)).status,
    ).toBe(403);
    const missing = `/clients/${CLIENT_1}/schedule/${newId()}/session`;
    expect((await s.call("GET", missing, COACH_A)).status).toBe(404);
    expect((await s.call("PUT", missing, COACH_A, body)).status).toBe(404);
    expect((await s.schedule()).entries.map((e) => e.title)).toEqual(["Upper"]);
  });

  it("keeps two coaches of one client to their own calendars; the client sees the one they pick", async () => {
    s.mem.links.push({
      coachId: COACH_B,
      clientId: CLIENT_1,
      status: "active",
      createdAt: new Date(),
    });
    const planA = await s.createPlan("Ana's split", ["Ana upper"]);
    const planB = await s.createPlan("Ben's split", ["Ben legs"], COACH_B);
    await s.add([{ id: newId(), localDate: TODAY, dayId: planA.days[0]!.id }]);
    const [entryA] = (await s.schedule(CLIENT_1, COACH_A)).entries;
    // Coach B is the client's coach too, but can't see or change coach A's sessions.
    expect((await s.schedule(CLIENT_1, COACH_B)).entries).toEqual([]);
    const path = `/clients/${CLIENT_1}/schedule/${entryA!.id}`;
    const body = { title: "Changed", description: null, exercises: [] };
    for (const res of [
      await s.call("GET", `${path}/session`, COACH_B),
      await s.call("PUT", `${path}/session`, COACH_B, body),
      await s.call("PATCH", path, COACH_B, { localDate: "2026-12-03" }),
      await s.call("DELETE", path, COACH_B),
    ]) {
      expect([404, 409]).toContain(res.status);
    }
    // Coach A's days can't go on coach B's calendar either.
    expect(
      (await s.add([{ id: newId(), localDate: TODAY, dayId: planA.days[0]!.id }], {}, COACH_B))
        .status,
    ).toBe(404);
    await s.add([{ id: newId(), localDate: TODAY, dayId: planB.days[0]!.id }], {}, COACH_B);
    expect((await s.schedule(CLIENT_1, COACH_A)).entries.map((e) => e.title)).toEqual([
      "Ana upper",
    ]);
    expect((await s.schedule(CLIENT_1, COACH_B)).entries.map((e) => e.title)).toEqual(["Ben legs"]);
    // The client follows the oldest coach until they pick, then the one they picked.
    expect((await s.schedule()).entries.map((e) => e.title)).toEqual(["Ana upper"]);
    expect((await s.call("PUT", "/me/training-with", CLIENT_1, { coachId: COACH_B })).status).toBe(
      204,
    );
    expect((await s.schedule()).entries.map((e) => e.title)).toEqual(["Ben legs"]);
    expect((await s.schedule(CLIENT_1, COACH_A)).entries.map((e) => e.title)).toEqual([
      "Ana upper",
    ]);
  });

  it("adds a template straight to the calendar, with no new plan and no change to the template", async () => {
    const plan = await s.createPlan("Split");
    const copied = await s.call("POST", `/plans/${plan.id}/copy`, COACH_A, { asTemplate: true });
    expect(copied.status).toBe(201);
    const template = (await copied.json()) as { id: string; days: { id: string }[] };
    const res = await s.add(
      [{ id: newId(), localDate: "2026-12-02", dayId: template.days[0]!.id }],
      { planId: template.id },
    );
    expect(res.status).toBe(201);

    // Editing the client's session changes only their copy.
    const [first] = (await s.schedule()).entries;
    const edited = await s.call(
      "PUT",
      `/clients/${CLIENT_1}/schedule/${first!.id}/session`,
      COACH_A,
      { title: "Upper (client)", description: null, exercises: [] },
    );
    expect(edited.status).toBe(200);
    const after = (await (await s.call("GET", `/plans/${template.id}`, COACH_A)).json()) as {
      isTemplate: boolean;
      days: { title: string; exercises: unknown[] }[];
    };
    expect(after.isTemplate).toBe(true);
    expect(after.days.map((d) => [d.title, d.exercises.length])).toEqual([
      ["Upper", 1],
      ["Lower", 1],
    ]);
    // The coach's library holds the plan and the template only: no plan made for the client.
    const list = (await (await s.call("GET", "/plans", COACH_A)).json()) as {
      plans: { id: string }[];
    };
    expect(list.plans.map((p) => p.id).toSorted()).toEqual([plan.id, template.id].toSorted());
  });

  it("adds a new empty session, or copies a workout already on the calendar", async () => {
    const blank = await s.add([{ id: newId(), localDate: "2026-12-03", title: "Mobility" }]);
    expect(blank.status).toBe(201);
    const { planId } = (await blank.json()) as { planId: string };
    const [mobility] = (await s.schedule()).entries;
    expect(mobility!.title).toBe("Mobility");

    const again = await s.add([{ id: newId(), localDate: "2026-12-05", dayId: mobility!.dayId }]);
    expect(again.status).toBe(201);
    const { entries } = await s.schedule();
    expect(entries.map((e) => [e.localDate, e.title])).toEqual([
      ["2026-12-03", "Mobility"],
      ["2026-12-05", "Mobility"],
    ]);
    expect(entries[1]!.dayId).not.toBe(mobility!.dayId);
    const detail = (await (await s.call("GET", `/plans/${planId}`, COACH_A)).json()) as {
      days: unknown[];
    };
    expect(detail.days).toHaveLength(2);
  });

  it("refuses days of another coach's plan or another client's calendar, writing nothing", async () => {
    const theirs = await s.createPlan("Theirs", ["Push"], COACH_B);
    const res = await s.add([{ id: newId(), localDate: TODAY, dayId: theirs.days[0]!.id }]);
    expect(res.status).toBe(404);
    expect((await s.schedule()).entries).toEqual([]);

    const mine = await s.createPlan("Mine");
    const named = await s.add([{ id: newId(), localDate: TODAY, dayId: mine.days[0]!.id }], {
      planId: theirs.id,
    });
    expect(named.status).toBe(404);
    expect((await s.schedule()).entries).toEqual([]);

    const unknown = await s.add([{ id: newId(), localDate: TODAY, dayId: newId() }]);
    expect(unknown.status).toBe(404);
    expect((await s.add([{ id: newId(), localDate: TODAY }])).status).toBe(422);
  });

  it("replaces the workouts in a range, keeps a retry from duplicating, and tidies unused days", async () => {
    const plan = await s.createPlan("Split");
    const first = { id: newId(), localDate: "2026-12-03", dayId: plan.days[0]!.id };
    expect((await s.add([first])).status).toBe(201);
    // The same id again changes nothing.
    expect((await s.add([first])).status).toBe(201);
    expect((await s.schedule()).entries).toHaveLength(1);

    const res = await s.add([{ id: newId(), localDate: "2026-12-04", dayId: plan.days[1]!.id }], {
      replace: { from: "2026-12-03", to: "2026-12-10" },
    });
    const { planId } = (await res.json()) as { planId: string };
    const { entries } = await s.schedule();
    expect(entries.map((e) => [e.localDate, e.title])).toEqual([["2026-12-04", "Lower"]]);
    // Upper has nothing left ahead of it, so the calendar holds only Lower.
    const detail = (await (await s.call("GET", `/plans/${planId}`, COACH_A)).json()) as {
      days: { title: string; position: number }[];
    };
    // Numbered from 0 again, so the client reads "Day 1 of 1".
    expect(detail.days.map((d) => [d.title, d.position])).toEqual([["Lower", 0]]);
  });

  it("keeps a missed workout's day, so the client can still do it late", async () => {
    // Planned on Thursday; the coach adds another session the next week.
    const res = await s.add([{ id: newId(), localDate: "2026-12-03", title: "Intervals" }]);
    expect(res.status).toBe(201);
    const later = await s.add([{ id: newId(), localDate: "2026-12-08", title: "Mobility" }], {
      localDate: "2026-12-07",
    });
    expect(later.status).toBe(201);
    const { entries } = await s.schedule();
    const intervals = entries.find((e) => e.title === "Intervals")!;
    expect(intervals.dayId).not.toBeNull();
  });

  it("keeps a finished workout's day for some weeks, so the coach can repeat it", async () => {
    const plan = await s.createPlan("Split");
    await s.add([{ id: newId(), localDate: TODAY, dayId: plan.days[0]!.id }]);
    const [entry] = (await s.schedule()).entries;
    const overview = await s.call("GET", `/clients/${CLIENT_1}/assignment?date=${TODAY}`, CLIENT_1);
    const { assignment } = (await overview.json()) as { assignment: { id: string } };
    // Planned for today, done tomorrow.
    const late = "2026-12-03";
    const at = `${late}T01:00:00.000Z`;
    const record = {
      kind: "workoutSession",
      id: newId(),
      localDate: late,
      assignmentId: assignment.id,
      planDayId: entry!.dayId,
      planDayTitle: "Upper",
      scheduledWorkoutId: entry!.id,
      startedAt: at,
      completedAt: at,
      updatedAt: at,
      deletedAt: null,
    };
    await s.call("POST", "/sync", CLIENT_1, { records: [record] });
    const listed = await s.call(
      "GET",
      `/clients/${CLIENT_1}/calendar/workouts?date=${late}`,
      COACH_A,
    );
    expect(await listed.json()).toMatchObject({
      lastDate: late,
      lastWeeks: [{ id: entry!.id, localDate: TODAY, dayId: entry!.dayId, title: "Upper" }],
    });
    const dayAfterAdding = async (localDate: string) => {
      const res = await s.add([{ id: newId(), localDate, title: "Mobility" }], { localDate });
      expect(res.status).toBe(201);
      return (await s.schedule()).entries.find(({ id }) => id === entry!.id)!.dayId;
    };
    const dayId = await dayAfterAdding("2026-12-28");
    expect(dayId).toBe(entry!.dayId);
    const repeated = await s.add([{ id: newId(), localDate: "2026-12-30", dayId: dayId! }]);
    expect(repeated.status).toBe(201);
    expect(await dayAfterAdding("2027-02-15")).toBeNull();
  });

  it("refuses past dates and another client's workouts", async () => {
    const past = await s.add([{ id: newId(), localDate: "2026-12-01", title: "Late" }]);
    expect(past.status).toBe(422);
    const pastReplace = await s.add([{ id: newId(), localDate: TODAY, title: "Today" }], {
      replace: { from: "2026-11-30", to: "2026-12-06" },
    });
    expect(pastReplace.status).toBe(422);

    // A workout on Coach A's other client's calendar can't be reused here.
    const other = await s.createPlan("Other");
    const theirs = await s.add(
      [{ id: newId(), localDate: TODAY, dayId: other.days[0]!.id }],
      {},
      COACH_A,
      CLIENT_3,
    );
    expect(theirs.status).toBe(201);
    const [copy] = (await s.schedule(CLIENT_3, COACH_A)).entries;
    const reused = await s.add([{ id: newId(), localDate: TODAY, dayId: copy!.dayId }]);
    expect(reused.status).toBe(404);
  });

  it("moves a client on a rotation plan onto the calendar, and ends a block queue", async () => {
    const plan = await s.createPlan("Split");
    const assigned = await s.call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, {
      planId: plan.id,
      localDate: TODAY,
    });
    expect(assigned.status).toBe(200);
    const queued = await s.call("POST", `/clients/${CLIENT_1}/program/blocks`, COACH_A, {
      planId: plan.id,
      start: "after",
      lengthWeeks: 2,
      lengthSessions: null,
      scheduleMode: "rotation",
      weekdays: [],
      localDate: TODAY,
    });
    expect(queued.status).toBe(201);
    const before = (await (
      await s.call("GET", `/clients/${CLIENT_1}/assignment?date=${TODAY}`, COACH_A)
    ).json()) as {
      assignment: { planId: string; days: { dayId: string }[] };
    };

    const res = await s.add([
      { id: newId(), localDate: TODAY, dayId: before.assignment.days[0]!.dayId },
    ]);
    expect(res.status).toBe(201);
    // The client's own copy becomes the calendar: no new plan, and the date gets its own session.
    expect(((await res.json()) as { planId: string }).planId).toBe(before.assignment.planId);
    const { scheduleMode, entries } = await s.schedule();
    expect(scheduleMode).toBe("calendar");
    expect(entries.map((e) => e.title)).toEqual(["Upper"]);
    const program = (await (
      await s.call("GET", `/clients/${CLIENT_1}/program?date=${TODAY}`, COACH_A)
    ).json()) as { blocks: { status: string; lengthWeeks: number | null }[] };
    expect(program.blocks.map((b) => [b.status, b.lengthWeeks])).toEqual([["current", null]]);
  });

  it("keeps a removed session's copy for Undo until the calendar next changes", async () => {
    const res = await s.add([
      { id: newId(), localDate: "2026-12-03", title: "Mobility" },
      { id: newId(), localDate: "2026-12-04", title: "Conditioning" },
    ]);
    const { planId } = (await res.json()) as { planId: string };
    const [mobility, conditioning] = (await s.schedule()).entries;
    const titles = async () =>
      (
        (await (await s.call("GET", `/plans/${planId}`, COACH_A)).json()) as {
          days: { title: string }[];
        }
      ).days.map((d) => d.title);

    for (const entry of [mobility!, conditioning!]) {
      expect(
        (await s.call("DELETE", `/clients/${CLIENT_1}/schedule/${entry.id}`, COACH_A)).status,
      ).toBe(204);
    }
    expect(await titles()).toEqual(["Mobility", "Conditioning"]);
    // Undo puts Mobility back on its date, as it was.
    const undone = await s.call("POST", `/clients/${CLIENT_1}/schedule`, COACH_A, {
      entries: [{ id: mobility!.id, dayId: mobility!.dayId, localDate: mobility!.localDate }],
    });
    expect(undone.status).toBe(204);
    expect((await s.schedule()).entries.map((e) => e.title)).toEqual(["Mobility"]);

    // The next change to the calendar tidies the copy no date uses.
    await s.add([{ id: newId(), localDate: "2026-12-10", title: "Run" }]);
    expect(await titles()).toEqual(["Mobility", "Run"]);
  });

  it("keeps a session the client started as it is", async () => {
    const plan = await s.createPlan("Split");
    await s.add([{ id: newId(), localDate: TODAY, dayId: plan.days[0]!.id }]);
    const [entry] = (await s.schedule()).entries;
    const overview = await s.call("GET", `/clients/${CLIENT_1}/assignment?date=${TODAY}`, CLIENT_1);
    const { assignment } = (await overview.json()) as { assignment: { id: string } };
    const at = `${TODAY}T01:00:00.000Z`;
    // Started, not yet done, as an offline phone syncs it.
    const started = await s.call("POST", "/sync", CLIENT_1, {
      records: [
        {
          kind: "workoutSession",
          id: newId(),
          localDate: TODAY,
          assignmentId: assignment.id,
          planDayId: entry!.dayId,
          planDayTitle: "Upper",
          scheduledWorkoutId: entry!.id,
          startedAt: at,
          completedAt: null,
          updatedAt: at,
          deletedAt: null,
        },
      ],
    });
    expect(started.status).toBeLessThan(300);
    const path = `/clients/${CLIENT_1}/schedule/${entry!.id}/session`;
    const opened = (await (await s.call("GET", path, COACH_A)).json()) as { locked: boolean };
    expect(opened.locked).toBe(true);
    const saved = await s.call("PUT", path, COACH_A, {
      title: "Changed",
      description: null,
      exercises: [],
    });
    expect(saved.status).toBe(409);
  });

  it("refuses another coach's custom exercise in a session", async () => {
    const plan = await s.createPlan("Split");
    await s.add([{ id: newId(), localDate: TODAY, dayId: plan.days[0]!.id }]);
    const [entry] = (await s.schedule()).entries;
    const theirs = newId();
    s.mem.exercises.set(theirs, { ...EXERCISES[0]!, id: theirs, ownerCoachId: COACH_B });
    const saved = await s.call(
      "PUT",
      `/clients/${CLIENT_1}/schedule/${entry!.id}/session`,
      COACH_A,
      {
        title: "Upper",
        description: null,
        exercises: [{ exerciseId: theirs, restSeconds: 60, cues: [], sets: [] }],
      },
    );
    expect(saved.status).toBe(422);
  });

  it("names a rotation copy after the calendar and clears any weekly target", async () => {
    const plan = await s.createPlan("PPL");
    await s.call("PUT", `/plans/${plan.id}`, COACH_A, {
      title: "PPL",
      description: null,
      weeklyTarget: 3,
      days: [{ title: "Push", description: null, exercises: [] }],
    });
    // An earlier calendar assignment with the plan's weekly target copied in.
    const assigned = await s.call("PUT", `/clients/${CLIENT_3}/assignment`, COACH_A, {
      planId: plan.id,
      scheduleMode: "calendar",
      localDate: TODAY,
    });
    expect(assigned.status).toBe(200);
    const res = await s.add(
      [{ id: newId(), localDate: TODAY, title: "Mobility" }],
      {},
      COACH_A,
      CLIENT_3,
    );
    expect(res.status).toBe(201);
    const { planId } = (await res.json()) as { planId: string };
    const detail = (await (await s.call("GET", `/plans/${planId}`, COACH_A)).json()) as {
      weeklyTarget: number | null;
    };
    expect(detail.weeklyTarget).toBeNull();

    const rotation = await s.createPlan("Split");
    await s.call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, {
      planId: rotation.id,
      localDate: TODAY,
    });
    const moved = await s.add([{ id: newId(), localDate: TODAY, title: "Mobility" }]);
    const copy = (await (
      await s.call("GET", `/plans/${((await moved.json()) as { planId: string }).planId}`, COACH_A)
    ).json()) as { title: string };
    expect(copy.title).toBe("Training");
  });

  it("keeps a library plan to 14 days, and edits a calendar only one session at a time", async () => {
    const days = Array.from({ length: 15 }, (_, i) => ({
      title: `Day ${i + 1}`,
      description: null,
      exercises: [],
    }));
    const plan = await s.createPlan("Long");
    const library = await s.call("PUT", `/plans/${plan.id}`, COACH_A, {
      title: "Long",
      description: null,
      weeklyTarget: null,
      days,
    });
    expect(library.status).toBe(422);

    const res = await s.add([{ id: newId(), localDate: TODAY, title: "Mobility" }]);
    const { planId } = (await res.json()) as { planId: string };
    const calendar = await s.call("PUT", `/plans/${planId}`, COACH_A, {
      title: "Training",
      description: null,
      weeklyTarget: null,
      days,
    });
    expect(calendar.status).toBe(409);
  });

  it("tells the coach which clients train on one of their plans", async () => {
    await s.add([{ id: newId(), localDate: TODAY, title: "Mobility" }]);
    const res = await s.call("GET", "/clients", COACH_A);
    const { clients } = (await res.json()) as { clients: { id: string; hasPlan: boolean }[] };
    expect(Object.fromEntries(clients.map((c) => [c.id, c.hasPlan]))).toEqual({
      [CLIENT_1]: true,
      [CLIENT_3]: false,
    });
  });
});

const workouts = async (as = COACH_A, clientId = CLIENT_1, date = TODAY) =>
  s.call("GET", `/clients/${clientId}/calendar/workouts?date=${date}`, as);

describe("GET /clients/{clientId}/calendar/workouts", () => {
  it("lets only the calendar's planner list its workouts", async () => {
    const plan = await s.createPlan("Split");
    expect((await s.add([{ id: newId(), localDate: TODAY, dayId: plan.days[0]!.id }])).status).toBe(
      201,
    );
    expect(
      (await s.call("GET", `/clients/${CLIENT_1}/calendar/workouts?date=${TODAY}`)).status,
    ).toBe(401);
    expect((await workouts(COACH_B)).status).toBe(403);
    expect((await workouts(CLIENT_1)).status).toBe(403);
    expect((await workouts(COACH_A, CLIENT_2)).status).toBe(403);
    expect((await workouts(SOLO, SOLO)).status).toBe(200);
    expect((await workouts()).status).toBe(200);
  });

  it("offers every workout on the calendar once, however far ahead, soonest first", async () => {
    const plan = await s.createPlan("Block", ["A", "B", "C"]);
    const [a, b, c] = plan.days;
    expect(
      (
        await s.add([
          { id: newId(), localDate: "2026-12-03", dayId: a!.id },
          { id: newId(), localDate: "2026-12-10", dayId: a!.id },
          // Beyond the two weeks Today loads.
          { id: newId(), localDate: "2027-01-20", dayId: b!.id },
          { id: newId(), localDate: "2027-02-15", dayId: c!.id },
        ])
      ).status,
    ).toBe(201);
    const res = await workouts();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      workouts: { dayId: string; title: string; next: string | null }[];
      lastDate: string | null;
    };
    expect(body.lastDate).toBe("2027-02-15");
    expect(body.workouts.map((w) => [w.title, w.next])).toEqual([
      ["A", "2026-12-03"],
      ["B", "2027-01-20"],
      ["C", "2027-02-15"],
    ]);
    // Each one copies onto another date.
    const copy = await s.add([
      { id: newId(), localDate: "2026-12-05", dayId: body.workouts[2]!.dayId },
    ]);
    expect(copy.status).toBe(201);
  });

  it("copies a missed workout's latest version when it has no date ahead", async () => {
    const plan = await s.createPlan("Split", ["Upper"]);
    const early = { id: newId(), localDate: "2026-11-20", dayId: plan.days[0]!.id };
    const later = { id: newId(), localDate: "2026-11-27", dayId: plan.days[0]!.id };
    expect((await s.add([early, later], { localDate: "2026-11-20" })).status).toBe(201);
    const res = await s.call(
      "GET",
      `/clients/${CLIENT_1}/schedule?from=2026-11-20&to=2026-11-30`,
      CLIENT_1,
    );
    const { entries } = (await res.json()) as { entries: Entry[] };
    const latest = entries.find((e) => e.id === later.id)!;
    const body = (await (await workouts()).json()) as {
      workouts: { dayId: string; title: string; next: string | null }[];
    };
    expect(body.workouts).toEqual([{ dayId: latest.dayId, title: "Upper", next: null }]);
  });

  it("is empty without a calendar", async () => {
    const res = await workouts(COACH_A, CLIENT_3);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ workouts: [], lastDate: null, lastWeeks: [] });
  });
});
