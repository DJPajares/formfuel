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

  it("spreads a plan's workouts on the calendar as copies the library plan never shares", async () => {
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
    // Each library day is copied once: both Upper dates share the calendar's copy.
    expect(entries[0]!.dayId).toBe(entries[2]!.dayId);
    expect([upper!.id, lower!.id]).not.toContain(entries[0]!.dayId);

    // Editing the calendar's workout leaves the library plan as it was.
    const calendar = await s.call("GET", `/plans/${planId}`, COACH_A);
    const detail = (await calendar.json()) as { days: { id: string; title: string }[] };
    const renamed = await s.call("PUT", `/plans/${planId}`, COACH_A, {
      title: "Training",
      description: null,
      weeklyTarget: null,
      days: detail.days.map((day) => ({
        id: day.id,
        title: `${day.title} (client)`,
        description: null,
        exercises: [],
      })),
    });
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
    const { planId } = (await res.json()) as { planId: string };

    // Editing the client's session changes only their copy.
    const calendar = (await (await s.call("GET", `/plans/${planId}`, COACH_A)).json()) as {
      days: { id: string; title: string }[];
    };
    const edited = await s.call("PUT", `/plans/${planId}`, COACH_A, {
      title: "Training",
      description: null,
      weeklyTarget: null,
      days: calendar.days.map((day) => ({
        id: day.id,
        title: "Upper (client)",
        description: null,
        exercises: [],
      })),
    });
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

  it("adds a new empty session, or reuses a workout already on the calendar", async () => {
    const blank = await s.add([{ id: newId(), localDate: "2026-12-03", title: "Mobility" }]);
    expect(blank.status).toBe(201);
    const { planId } = (await blank.json()) as { planId: string };
    const [mobility] = (await s.schedule()).entries;
    expect(mobility!.title).toBe("Mobility");

    const again = await s.add([{ id: newId(), localDate: "2026-12-05", dayId: mobility!.dayId }]);
    expect(again.status).toBe(201);
    const { entries } = await s.schedule();
    expect(entries.map((e) => [e.localDate, e.dayId])).toEqual([
      ["2026-12-03", mobility!.dayId],
      ["2026-12-05", mobility!.dayId],
    ]);
    const detail = (await (await s.call("GET", `/plans/${planId}`, COACH_A)).json()) as {
      days: unknown[];
    };
    expect(detail.days).toHaveLength(1);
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
    // The client's own copy becomes the calendar: no new plan, and its day is used as it is.
    expect(((await res.json()) as { planId: string }).planId).toBe(before.assignment.planId);
    const { scheduleMode, entries } = await s.schedule();
    expect(scheduleMode).toBe("calendar");
    expect(entries[0]!.dayId).toBe(before.assignment.days[0]!.dayId);
    const program = (await (
      await s.call("GET", `/clients/${CLIENT_1}/program?date=${TODAY}`, COACH_A)
    ).json()) as { blocks: { status: string; lengthWeeks: number | null }[] };
    expect(program.blocks.map((b) => [b.status, b.lengthWeeks])).toEqual([["current", null]]);
  });

  it("removes a workout's copy with its last date, and keeps one still scheduled", async () => {
    const res = await s.add([
      { id: newId(), localDate: "2026-12-03", title: "Mobility" },
      { id: newId(), localDate: "2026-12-04", title: "Conditioning" },
    ]);
    const { planId } = (await res.json()) as { planId: string };
    const [mobility, conditioning] = (await s.schedule()).entries;
    await s.add([{ id: newId(), localDate: "2026-12-10", dayId: conditioning!.dayId }]);

    expect(
      (await s.call("DELETE", `/clients/${CLIENT_1}/schedule/${mobility!.id}`, COACH_A)).status,
    ).toBe(204);
    expect(
      (await s.call("DELETE", `/clients/${CLIENT_1}/schedule/${conditioning!.id}`, COACH_A)).status,
    ).toBe(204);
    const detail = (await (await s.call("GET", `/plans/${planId}`, COACH_A)).json()) as {
      days: { id: string; title: string; position: number }[];
    };
    // Mobility had no other date, so it's gone; Conditioning is still on the 10th.
    expect(detail.days.map((d) => [d.title, d.position])).toEqual([["Conditioning", 0]]);
    expect((await s.schedule()).entries.map((e) => e.localDate)).toEqual(["2026-12-10"]);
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

  it("keeps a library plan to 14 days while a calendar holds more", async () => {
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
    expect(calendar.status).toBe(200);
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
