import { addDays, uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// The simple planning model (PRD §8.3): a coach puts workouts on a client's calendar, a plan's
// workouts spread over dates or one session at a time. Library days are copied in.

// A Wednesday.
const TODAY = "2026-12-02";
const newId = () => uuidv7();

const { callAs, exercise, link, models, person } = useTestApp({
  now: () => new Date(`${TODAY}T02:00:00Z`),
});
let press: string;
let coachA: string;
let coachB: string;
let client1: string;
let client2: string;
let client3: string;
let solo: string;

interface Entry {
  id: string;
  dayId: string | null;
  title: string;
  localDate: string;
}

/** A new user, by id. */
const newPerson = async (isCoach: boolean) => (await person({ isCoach })).id;

async function setup() {
  press = await exercise("Overhead Press");
  [coachA, coachB, solo] = [await newPerson(true), await newPerson(true), await newPerson(true)];
  [client1, client2, client3] = [
    await newPerson(false),
    await newPerson(false),
    await newPerson(false),
  ];
  await models.User.where({ id: solo }).updateFirst({ selfCoached: true });
  await link({ id: coachA }, { id: client1 }, "active");
  await link({ id: coachA }, { id: client2 }, "ended");
  await link({ id: coachA }, { id: client3 }, "active");
  const call = callAs;

  /** A plan of `owner`'s with the given day titles, one exercise each. */
  async function createPlan(title: string, dayTitles = ["Upper", "Lower"], owner = coachA) {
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
            exerciseId: press,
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

  const add = (entries: object[], extra: object = {}, as = coachA, clientId = client1) =>
    call("POST", `/clients/${clientId}/calendar`, as, {
      entries,
      calendarTitle: "Training",
      localDate: TODAY,
      ...extra,
    });

  const schedule = async (clientId = client1, as = client1) => {
    const res = await call(
      "GET",
      `/clients/${clientId}/schedule?from=2026-11-30&to=2026-12-31`,
      as,
    );
    expect(res.status).toBe(200);
    return (await res.json()) as { scheduleMode: string | null; entries: Entry[] };
  };

  return { call, createPlan, add, schedule };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("POST /clients/{clientId}/calendar", () => {
  it("never lets a far-off device date erase earlier weekly targets", async () => {
    await models.WeeklyTargetChange.create({
      clientId: client1,
      coachId: coachA,
      weeklyTarget: 3,
      effectiveFrom: "2026-11-02",
    });
    const past = "2025-01-01";
    const res = await s.add([{ id: newId(), localDate: past, title: "Run" }], { localDate: past });
    expect(res.status).toBe(201);
    const changes = models.WeeklyTargetChange.where({ clientId: client1 })
      .select("effectiveFrom", "weeklyTarget")
      .orderBy((change) => change.effectiveFrom.asc());
    expect(await changes.all()).toEqual([
      { effectiveFrom: "2026-11-02", weeklyTarget: 3 },
      { effectiveFrom: addDays(TODAY, 1), weeklyTarget: null },
    ]);
  });

  it("derives the calendar title from the client's current displayName after a rename", async () => {
    // Legacy rows baked the old displayName into Plan.title ("wonderHive's training").
    const res = await s.add([{ id: newId(), localDate: TODAY, title: "Upper" }], {
      calendarTitle: "wonderHive's training",
    });
    expect(res.status).toBe(201);

    const rename = await s.call("PATCH", "/me", client1, { displayName: "DJ" });
    expect(rename.status).toBe(200);

    const asClient = await s.call("GET", `/clients/${client1}/assignment?date=${TODAY}`, client1);
    expect(asClient.status).toBe(200);
    expect(await asClient.json()).toMatchObject({ assignment: { planTitle: "DJ's training" } });

    const asCoach = await s.call("GET", `/clients/${client1}/assignment?date=${TODAY}`, coachA);
    expect(asCoach.status).toBe(200);
    expect(await asCoach.json()).toMatchObject({ assignment: { planTitle: "DJ's training" } });
  });

  it("lets only the client's coach, or a solo user for themselves, plan the calendar", async () => {
    const plan = await s.createPlan("Split");
    const entry = () => [{ id: newId(), localDate: TODAY, dayId: plan.days[0]!.id }];
    expect((await s.call("POST", `/clients/${client1}/calendar`, undefined, {})).status).toBe(401);
    expect((await s.add(entry(), {}, client1)).status).toBe(403);
    expect((await s.add(entry(), {}, coachB)).status).toBe(403);
    // Coaching ended.
    expect((await s.add(entry(), {}, coachA, client2)).status).toBe(403);
    expect((await s.add(entry())).status).toBe(201);

    const own = await s.createPlan("Mine", ["Full body"], solo);
    const added = await s.add(
      [{ id: newId(), localDate: TODAY, dayId: own.days[0]!.id }],
      {},
      solo,
      solo,
    );
    expect(added.status).toBe(201);
    expect((await s.schedule(solo, solo)).entries.map((e) => e.title)).toEqual(["Full body"]);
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
      `/clients/${client1}/schedule/${entries[0]!.id}/session`,
      coachA,
      { title: "Upper (client)", description: null, exercises: [] },
    );
    expect(renamed.status).toBe(200);
    const library = (await (await s.call("GET", `/plans/${plan.id}`, coachA)).json()) as {
      days: { title: string; exercises: unknown[] }[];
    };
    expect(library.days.map((d) => [d.title, d.exercises.length])).toEqual([
      ["Upper", 1],
      ["Lower", 1],
    ]);
    // The calendar stays out of the coach's plan list.
    const list = (await (await s.call("GET", "/plans", coachA)).json()) as {
      plans: { id: string; assignees: { id: string }[] }[];
    };
    expect(list.plans.map((p) => p.id)).toEqual([plan.id]);
    // Without naming the plan being spread, it shows no one training on it.
    expect(list.plans[0]!.assignees).toEqual([]);
    const named = await s.add([{ id: newId(), localDate: "2026-12-09", dayId: upper!.id }], {
      planId: plan.id,
    });
    expect(named.status).toBe(201);
    const after = (await (await s.call("GET", "/plans", coachA)).json()) as {
      plans: { assignees: { id: string }[] }[];
    };
    expect(after.plans[0]!.assignees.map((a) => a.id)).toEqual([client1]);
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
    const path = `/clients/${client1}/schedule/${first!.id}/session`;

    const opened = await s.call("GET", path, coachA);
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

    const saved = await s.call("PUT", path, coachA, {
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
      await s.call("GET", `/clients/${client1}/schedule/${second!.id}/session`, coachA)
    ).json()) as { day: { exercises: unknown[] } };
    expect(other.day.exercises).toHaveLength(1);
    const library = (await (await s.call("GET", `/plans/${plan.id}`, coachA)).json()) as {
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
    const placed = await s.call("POST", `/clients/${client1}/schedule`, coachA, {
      entries: [{ id: newId(), dayId: first!.dayId, localDate: "2026-12-09" }],
    });
    expect(placed.status).toBe(204);
    const saved = await s.call("PUT", `/clients/${client1}/schedule/${first!.id}/session`, coachA, {
      title: "Upper (light)",
      description: null,
      exercises: [],
    });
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
    const path = `/clients/${client1}/schedule/${entry!.id}/session`;
    const body = { title: "Changed", description: null, exercises: [] };
    expect((await s.call("GET", path, coachB)).status).toBe(403);
    expect((await s.call("PUT", path, coachB, body)).status).toBe(403);
    // The client sees their calendar, but only the coach plans it.
    expect((await s.call("GET", path, client1)).status).toBe(403);
    expect((await s.call("PUT", path, client1, body)).status).toBe(403);
    expect(
      (await s.call("GET", `/clients/${client2}/schedule/${entry!.id}/session`, coachA)).status,
    ).toBe(403);
    const missing = `/clients/${client1}/schedule/${newId()}/session`;
    expect((await s.call("GET", missing, coachA)).status).toBe(404);
    expect((await s.call("PUT", missing, coachA, body)).status).toBe(404);
    expect((await s.schedule()).entries.map((e) => e.title)).toEqual(["Upper"]);
  });

  it("keeps two coaches of one client to their own calendars; the client sees the one they pick", async () => {
    await link({ id: coachB }, { id: client1 }, "active");
    const planA = await s.createPlan("Ana's split", ["Ana upper"]);
    const planB = await s.createPlan("Ben's split", ["Ben legs"], coachB);
    await s.add([{ id: newId(), localDate: TODAY, dayId: planA.days[0]!.id }]);
    const [entryA] = (await s.schedule(client1, coachA)).entries;
    // Coach B is the client's coach too, but can't see or change coach A's sessions.
    expect((await s.schedule(client1, coachB)).entries).toEqual([]);
    const path = `/clients/${client1}/schedule/${entryA!.id}`;
    const body = { title: "Changed", description: null, exercises: [] };
    for (const res of [
      await s.call("GET", `${path}/session`, coachB),
      await s.call("PUT", `${path}/session`, coachB, body),
      await s.call("PATCH", path, coachB, { localDate: "2026-12-03" }),
      await s.call("DELETE", path, coachB),
    ]) {
      expect([404, 409]).toContain(res.status);
    }
    // Coach A's days can't go on coach B's calendar either.
    expect(
      (await s.add([{ id: newId(), localDate: TODAY, dayId: planA.days[0]!.id }], {}, coachB))
        .status,
    ).toBe(404);
    await s.add([{ id: newId(), localDate: TODAY, dayId: planB.days[0]!.id }], {}, coachB);
    expect((await s.schedule(client1, coachA)).entries.map((e) => e.title)).toEqual(["Ana upper"]);
    expect((await s.schedule(client1, coachB)).entries.map((e) => e.title)).toEqual(["Ben legs"]);
    // The client follows the oldest coach until they pick, then the one they picked.
    expect((await s.schedule()).entries.map((e) => e.title)).toEqual(["Ana upper"]);
    await s.call("PUT", "/me/training-with", client1, { coachId: coachB });
    expect((await s.schedule()).entries.map((e) => e.title)).toEqual(["Ben legs"]);
    expect((await s.schedule(client1, coachA)).entries.map((e) => e.title)).toEqual(["Ana upper"]);
  });

  it("adds a template straight to the calendar, with no new plan and no change to the template", async () => {
    const plan = await s.createPlan("Split");
    const copied = await s.call("POST", `/plans/${plan.id}/copy`, coachA, { asTemplate: true });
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
      `/clients/${client1}/schedule/${first!.id}/session`,
      coachA,
      { title: "Upper (client)", description: null, exercises: [] },
    );
    expect(edited.status).toBe(200);
    const after = (await (await s.call("GET", `/plans/${template.id}`, coachA)).json()) as {
      isTemplate: boolean;
      days: { title: string; exercises: unknown[] }[];
    };
    expect(after.isTemplate).toBe(true);
    expect(after.days.map((d) => [d.title, d.exercises.length])).toEqual([
      ["Upper", 1],
      ["Lower", 1],
    ]);
    // The coach's library holds the plan and the template only: no plan made for the client.
    const list = (await (await s.call("GET", "/plans", coachA)).json()) as {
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
    const detail = (await (await s.call("GET", `/plans/${planId}`, coachA)).json()) as {
      days: unknown[];
    };
    expect(detail.days).toHaveLength(2);
  });

  it("refuses days of another coach's plan or another client's calendar, writing nothing", async () => {
    const theirs = await s.createPlan("Theirs", ["Push"], coachB);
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
    const detail = (await (await s.call("GET", `/plans/${planId}`, coachA)).json()) as {
      days: { title: string }[];
    };
    expect(detail.days.map((d) => d.title)).toEqual(["Lower"]);
  });

  it("never writes to a library plan an old assignment still follows", async () => {
    const plan = await s.createPlan("Split");
    const old = await models.Assignment.select("id").create({
      planId: plan.id,
      clientId: client1,
      coachId: coachA,
      startedAt: new Date("2026-11-01T00:00:00Z"),
    });
    const res = await s.add([{ id: newId(), localDate: TODAY, dayId: plan.days[0]!.id }]);
    expect(res.status).toBe(201);
    expect(((await res.json()) as { planId: string }).planId).not.toBe(plan.id);
    const library = await s.call("GET", `/plans/${plan.id}`, coachA);
    expect(((await library.json()) as { days: { id: string }[] }).days.map((d) => d.id)).toEqual(
      plan.days.map((d) => d.id),
    );
    expect((await models.Assignment.first({ id: old.id }))?.endedAt).not.toBeNull();
    expect((await s.schedule()).entries.map((e) => e.title)).toEqual(["Upper"]);
  });

  it("adds many dates of a long workout in one request", async () => {
    const created = await s.call("POST", "/plans", coachA, { title: "Long" });
    const { id } = (await created.json()) as { id: string };
    const set = { setType: "working", repMin: 5, repMax: 5, targetLoadKg: null, targetRir: null };
    const lift = {
      exerciseId: press,
      restSeconds: 60,
      cues: [],
      sets: Array.from({ length: 5 }, () => set),
    };
    const saved = await s.call("PUT", `/plans/${id}`, coachA, {
      title: "Long",
      description: null,
      weeklyTarget: null,
      days: [
        { title: "Long", description: null, exercises: Array.from({ length: 30 }, () => lift) },
      ],
    });
    const dayId = ((await saved.json()) as { days: { id: string }[] }).days[0]!.id;
    // 15,000 sets: more values than Postgres takes in one statement.
    const res = await s.add(
      Array.from({ length: 100 }, (_, n) => ({ id: newId(), localDate: addDays(TODAY, n), dayId })),
    );
    expect(res.status).toBe(201);
    const { planId } = (await res.json()) as { planId: string };
    const { sets } = await models.PlanSet.where((row) =>
      row.planExercise.some((planned) => planned.planDay.some({ planId })),
    ).aggregate((rows) => ({ sets: rows.count() }));
    expect(sets).toBe(15_000);
  });

  it("numbers its copies from 0 again long before their numbers run out", async () => {
    const plan = await s.createPlan("Split");
    const add = async (localDate: string, day = 0) => {
      const res = await s.add([{ id: newId(), localDate, dayId: plan.days[day]!.id }]);
      expect(res.status).toBe(201);
      return ((await res.json()) as { planId: string }).planId;
    };
    const planId = await add("2026-12-03");
    await models.PlanDay.where({ planId }).updateAndCount({ position: 10_000 });
    await add("2026-12-04", 1);
    const days = await models.PlanDay.where({ planId })
      .select("title", "position")
      .orderBy((day) => day.position.asc())
      .all();
    expect(days).toEqual([
      { title: "Upper", position: 0 },
      { title: "Lower", position: 1 },
    ]);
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
    const overview = await s.call("GET", `/clients/${client1}/assignment?date=${TODAY}`, client1);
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
    await s.call("POST", "/sync", client1, { records: [record] });
    const listed = await s.call(
      "GET",
      `/clients/${client1}/calendar/workouts?date=${late}`,
      coachA,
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
      coachA,
      client3,
    );
    expect(theirs.status).toBe(201);
    const [copy] = (await s.schedule(client3, coachA)).entries;
    const reused = await s.add([{ id: newId(), localDate: TODAY, dayId: copy!.dayId }]);
    expect(reused.status).toBe(404);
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
        (await (await s.call("GET", `/plans/${planId}`, coachA)).json()) as {
          days: { title: string }[];
        }
      ).days.map((d) => d.title);

    for (const entry of [mobility!, conditioning!]) {
      expect(
        (await s.call("DELETE", `/clients/${client1}/schedule/${entry.id}`, coachA)).status,
      ).toBe(204);
    }
    expect(await titles()).toEqual(["Mobility", "Conditioning"]);
    // Undo puts Mobility back on its date, as it was.
    const undone = await s.call("POST", `/clients/${client1}/schedule`, coachA, {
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
    const overview = await s.call("GET", `/clients/${client1}/assignment?date=${TODAY}`, client1);
    const { assignment } = (await overview.json()) as { assignment: { id: string } };
    const at = `${TODAY}T01:00:00.000Z`;
    // Started, not yet done, as an offline phone syncs it.
    const started = await s.call("POST", "/sync", client1, {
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
    const path = `/clients/${client1}/schedule/${entry!.id}/session`;
    const opened = (await (await s.call("GET", path, coachA)).json()) as { locked: boolean };
    expect(opened.locked).toBe(true);
    const saved = await s.call("PUT", path, coachA, {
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
    const theirs = await exercise("Secret Press", coachB);
    const saved = await s.call("PUT", `/clients/${client1}/schedule/${entry!.id}/session`, coachA, {
      title: "Upper",
      description: null,
      exercises: [{ exerciseId: theirs, restSeconds: 60, cues: [], sets: [] }],
    });
    expect(saved.status).toBe(422);
  });

  it("keeps a library plan to 14 days, and edits a calendar only one session at a time", async () => {
    const days = Array.from({ length: 15 }, (_, i) => ({
      title: `Day ${i + 1}`,
      description: null,
      exercises: [],
    }));
    const plan = await s.createPlan("Long");
    const library = await s.call("PUT", `/plans/${plan.id}`, coachA, {
      title: "Long",
      description: null,
      weeklyTarget: null,
      days,
    });
    expect(library.status).toBe(422);

    const res = await s.add([{ id: newId(), localDate: TODAY, title: "Mobility" }]);
    const { planId } = (await res.json()) as { planId: string };
    const calendar = await s.call("PUT", `/plans/${planId}`, coachA, {
      title: "Training",
      description: null,
      weeklyTarget: null,
      days,
    });
    expect(calendar.status).toBe(409);
  });

  it("tells the coach which clients train on one of their plans", async () => {
    await s.add([{ id: newId(), localDate: TODAY, title: "Mobility" }]);
    const res = await s.call("GET", "/clients", coachA);
    const { clients } = (await res.json()) as { clients: { id: string; hasPlan: boolean }[] };
    expect(Object.fromEntries(clients.map((c) => [c.id, c.hasPlan]))).toEqual({
      [client1]: true,
      [client3]: false,
    });
  });
});

const workouts = async (as = coachA, clientId = client1, date = TODAY) =>
  s.call("GET", `/clients/${clientId}/calendar/workouts?date=${date}`, as);

describe("GET /clients/{clientId}/calendar/workouts", () => {
  it("lets only the calendar's planner list its workouts", async () => {
    const plan = await s.createPlan("Split");
    expect((await s.add([{ id: newId(), localDate: TODAY, dayId: plan.days[0]!.id }])).status).toBe(
      201,
    );
    expect(
      (await s.call("GET", `/clients/${client1}/calendar/workouts?date=${TODAY}`)).status,
    ).toBe(401);
    expect((await workouts(coachB)).status).toBe(403);
    expect((await workouts(client1)).status).toBe(403);
    expect((await workouts(coachA, client2)).status).toBe(403);
    expect((await workouts(solo, solo)).status).toBe(200);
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
      `/clients/${client1}/schedule?from=2026-11-20&to=2026-11-30`,
      client1,
    );
    const { entries } = (await res.json()) as { entries: Entry[] };
    const latest = entries.find((e) => e.id === later.id)!;
    const body = (await (await workouts()).json()) as {
      workouts: { dayId: string; title: string; next: string | null }[];
    };
    expect(body.workouts).toEqual([{ dayId: latest.dayId, title: "Upper", next: null }]);
  });

  it("is empty without a calendar", async () => {
    const res = await workouts(coachA, client3);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ workouts: [], lastDate: null, lastWeeks: [] });
  });
});
