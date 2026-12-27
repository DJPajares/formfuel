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

// Calendar scheduling (PRD §8.3): a coach, or a solo user, places plan days on the client's own
// calendar dates; the client sees today's workout, and the week counts done against scheduled.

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
    defaultCues: ["Brace"],
    ownerCoachId: null,
  },
];

// A Thursday: the week is Monday 2026-12-07 to Sunday 2026-12-13.
const TODAY = "2026-12-10";
const MON = "2026-12-07";
const WED = "2026-12-09";
const FRI = "2026-12-11";

const schedulePath = (clientId = CLIENT_1) => `/clients/${clientId}/schedule`;

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore(
    [
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_A, clientId: CLIENT_2, status: "ended" },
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

  /** A 3-day plan of `owner`'s. */
  async function createPlan(owner = COACH_A, title = "Full body") {
    const created = await call("POST", "/plans", owner, { title, weeklyTarget: 3 });
    const { id } = (await created.json()) as { id: string };
    const days = ["Day A", "Day B", "Day C"].map((dayTitle) => ({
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
    }));
    const saved = await call("PUT", `/plans/${id}`, owner, {
      title,
      description: null,
      weeklyTarget: 3,
      days,
    });
    return (await saved.json()) as { id: string; days: { id: string; title: string }[] };
  }

  /** Assigns a new plan to client 1 in calendar mode and returns it with its assignment id. */
  async function calendarPlan() {
    const library = await createPlan();
    const res = await call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, {
      planId: library.id,
      localDate: TODAY,
      scheduleMode: "calendar",
    });
    expect(res.status).toBe(200);
    const assignment = (await res.json()) as { id: string; planId: string; scheduleMode: string };
    expect(assignment.scheduleMode).toBe("calendar");
    // The client follows their own copy of the plan (PRD §8.5).
    const copy = await call("GET", `/plans/${assignment.planId}`, COACH_A);
    return { plan: (await copy.json()) as typeof library, assignmentId: assignment.id };
  }

  const add = (as: string, entries: unknown[], extra: object = {}, clientId = CLIENT_1) =>
    call("POST", schedulePath(clientId), as, { entries, ...extra });
  const read = async (from = MON, to = "2026-12-20", as = CLIENT_1) => {
    const res = await call("GET", `${schedulePath()}?from=${from}&to=${to}`, as);
    expect(res.status).toBe(200);
    return (await res.json()) as {
      scheduleMode: string | null;
      entries: {
        id: string;
        dayId: string | null;
        title: string;
        localDate: string;
        startedDate: string | null;
        doneDate: string | null;
      }[];
    };
  };
  const overview = async (date = TODAY) => {
    const res = await call("GET", `/clients/${CLIENT_1}/assignment?date=${date}`, CLIENT_1);
    return ((await res.json()) as { assignment: Overview }).assignment;
  };
  /** Client 1 starts (in-progress) a workout on `localDate`, linked to a scheduled one. */
  const start = (
    assignmentId: string,
    planDayId: string,
    scheduledWorkoutId: string | null,
    localDate: string,
    id = uuidv7(),
    deletedAt: string | null = null,
    updatedAt = `${localDate}T09:00:00.000Z`,
  ) => {
    const at = `${localDate}T09:00:00.000Z`;
    return call("POST", "/sync", CLIENT_1, {
      records: [
        {
          kind: "workoutSession",
          id,
          localDate,
          assignmentId,
          planDayId,
          planDayTitle: "Day",
          scheduledWorkoutId,
          startedAt: at,
          completedAt: null,
          updatedAt,
          deletedAt,
        },
      ],
    }).then(() => id);
  };
  /** Client 1 finishes a workout on `localDate`, started from a scheduled one. */
  const finish = (
    assignmentId: string,
    planDayId: string,
    scheduledWorkoutId: string | null,
    localDate: string,
  ) => {
    const at = `${localDate}T09:00:00.000Z`;
    const id = uuidv7();
    return call("POST", "/sync", CLIENT_1, {
      records: [
        {
          kind: "workoutSession",
          id,
          localDate,
          assignmentId,
          planDayId,
          planDayTitle: "Day",
          scheduledWorkoutId,
          startedAt: at,
          completedAt: at,
          updatedAt: at,
          deletedAt: null,
        },
      ],
    }).then(() => id);
  };

  return { mem, call, createPlan, calendarPlan, add, read, overview, start, finish, schedulePath };
}

interface Overview {
  scheduleMode: string;
  nextUp: { dayId: string; title: string } | null;
  week: { completed: number; target: number | null };
  calendar: {
    entries: { id: string; localDate: string; doneDate: string | null }[];
    next: { localDate: string } | null;
  } | null;
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

const entry = (dayId: string, localDate: string, id = uuidv7()) => ({ id, dayId, localDate });

describe("calendar schedule access (PRD §3.6)", () => {
  it("lets only the client and their active coach read the schedule", async () => {
    await s.calendarPlan();
    const path = `${s.schedulePath()}?from=${MON}&to=${FRI}`;
    expect((await s.call("GET", path)).status).toBe(401);
    expect((await s.call("GET", path, CLIENT_1)).status).toBe(200);
    expect((await s.call("GET", path, COACH_A)).status).toBe(200);
    expect((await s.call("GET", path, COACH_B)).status).toBe(403);
    expect((await s.call("GET", path, CLIENT_2)).status).toBe(403);
    // An ended relationship gives no access.
    expect(
      (await s.call("GET", `${s.schedulePath(CLIENT_2)}?from=${MON}&to=${FRI}`, COACH_A)).status,
    ).toBe(403);
  });

  it("lets only the active coach plan it: not the client, another coach or an ended coach", async () => {
    const { plan } = await s.calendarPlan();
    const one = [entry(plan.days[0]!.id, FRI)];
    expect((await s.add("", one)).status).toBe(401);
    expect((await s.add(CLIENT_1, one)).status).toBe(403);
    expect((await s.add(COACH_B, one)).status).toBe(403);
    expect((await s.add(COACH_A, one, {}, CLIENT_2)).status).toBe(403);
    expect((await s.add(COACH_A, one)).status).toBe(204);

    const [stored] = (await s.read()).entries;
    const move = `${s.schedulePath()}/${stored!.id}`;
    expect((await s.call("PATCH", move, undefined, { localDate: TODAY })).status).toBe(401);
    expect((await s.call("PATCH", move, CLIENT_2, { localDate: TODAY })).status).toBe(403);
    expect((await s.call("PATCH", move, COACH_B, { localDate: TODAY })).status).toBe(403);
    expect((await s.call("DELETE", move, CLIENT_1)).status).toBe(403);
    expect((await s.call("DELETE", move, COACH_B)).status).toBe(403);
    expect((await s.read()).entries).toHaveLength(1);
  });

  it("refuses days from another plan, and changes nothing then", async () => {
    const { plan } = await s.calendarPlan();
    const other = await s.createPlan(COACH_A, "Other");
    const res = await s.add(COACH_A, [entry(plan.days[0]!.id, MON), entry(other.days[0]!.id, WED)]);
    expect(res.status).toBe(404);
    expect((await s.read()).entries).toEqual([]);
  });

  it("needs an active calendar plan to write", async () => {
    const day = "0193a8f0-0000-7000-8000-00000000d001";
    expect((await s.add(COACH_A, [entry(day, MON)])).status).toBe(404);
    const plan = await s.createPlan();
    await s.call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, { planId: plan.id });
    expect((await s.add(COACH_A, [entry(plan.days[0]!.id, MON)])).status).toBe(409);
  });

  it("validates dates and ranges", async () => {
    const { plan } = await s.calendarPlan();
    expect((await s.add(COACH_A, [entry(plan.days[0]!.id, "2026-02-30")])).status).toBe(422);
    expect((await s.add(COACH_A, [])).status).toBe(422);
    const tooLong = `${s.schedulePath()}?from=2026-12-01&to=2027-03-01`;
    expect((await s.call("GET", tooLong, CLIENT_1)).status).toBe(422);
    const backwards = `${s.schedulePath()}?from=${FRI}&to=${MON}`;
    expect((await s.call("GET", backwards, CLIENT_1)).status).toBe(422);
  });
});

const moveAs = async (who: string, id: string, localDate: string, from?: string) =>
  (await s.call("PATCH", `${s.schedulePath()}/${id}`, who, { localDate, from })).status;
const moved = async () =>
  (await s.read()).entries.map((e) => [e.localDate, (e as { movedFrom?: string }).movedFrom]);
const inboxOf = async (who: string) => {
  const body = (await (await s.call("GET", "/me/inbox", who)).json()) as {
    items: { kind: string; title: string | null; date: string | null }[];
  };
  return body.items.filter((item) => item.kind === "workoutMoved");
};

describe("calendar schedule (PRD §8.3)", () => {
  it("shows today's scheduled workout as Next up, and counts done against scheduled", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const [a, b, c] = plan.days;
    const wed = entry(b!.id, WED);
    const today = entry(c!.id, TODAY);
    expect((await s.add(COACH_A, [entry(a!.id, MON), wed, today, entry(a!.id, FRI)])).status).toBe(
      204,
    );
    // Monday's was done; Wednesday's was missed.
    const monId = (await s.read()).entries[0]!.id;
    await s.finish(assignmentId, a!.id, monId, MON);

    const view = await s.overview();
    expect(view.scheduleMode).toBe("calendar");
    expect(view.nextUp?.dayId).toBe(c!.id);
    expect(view.week).toMatchObject({ completed: 1, target: 4 });
    expect(view.calendar?.entries.map((e) => [e.localDate, e.doneDate])).toEqual([
      [MON, MON],
      [WED, null],
      [TODAY, null],
      [FRI, null],
    ]);

    // Nothing today: a rest day, with no Next up.
    expect((await s.overview("2026-12-12")).nextUp).toBeNull();
  });

  it("keeps an unstarted missed workout on its date, then moves it to the day it is started/done", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const wed = entry(plan.days[1]!.id, WED);
    await s.add(COACH_A, [wed]);
    let [stored] = (await s.read()).entries;
    expect(stored).toMatchObject({ localDate: WED, startedDate: null, doneDate: null });
    await s.finish(assignmentId, plan.days[1]!.id, wed.id, TODAY);
    [stored] = (await s.read()).entries;
    expect(stored).toMatchObject({ localDate: TODAY, startedDate: TODAY, doneDate: TODAY });
    // A done workout stays on its date.
    const move = `${s.schedulePath()}/${wed.id}`;
    expect((await s.call("PATCH", move, COACH_A, { localDate: FRI })).status).toBe(409);
    // And it can't be removed: past weeks count it.
    expect((await s.call("DELETE", move, COACH_A)).status).toBe(409);
  });

  it("is idempotent: the same ids written twice add nothing", async () => {
    const { plan } = await s.calendarPlan();
    const entries = [entry(plan.days[0]!.id, MON), entry(plan.days[1]!.id, WED)];
    await s.add(COACH_A, entries);
    await s.add(COACH_A, entries);
    expect((await s.read()).entries).toHaveLength(2);
  });

  it("moves, removes and restores a workout by its id", async () => {
    const { plan } = await s.calendarPlan();
    const fri = entry(plan.days[0]!.id, FRI);
    // The workout is on another date too, so removing Friday's keeps the workout to undo with.
    const mon = entry(plan.days[0]!.id, "2026-12-14");
    await s.add(COACH_A, [fri, mon]);
    const path = `${s.schedulePath()}/${fri.id}`;
    expect((await s.call("PATCH", path, COACH_A, { localDate: "2026-12-12" })).status).toBe(204);
    expect((await s.read()).entries[0]!.localDate).toBe("2026-12-12");
    expect((await s.call("DELETE", path, COACH_A)).status).toBe(204);
    expect((await s.read()).entries.map((e) => e.id)).toEqual([mon.id]);
    expect((await s.call("DELETE", path, COACH_A)).status).toBe(404);
    // Undo puts it back with the same id.
    await s.add(COACH_A, [{ ...fri, localDate: "2026-12-12" }]);
    expect((await s.read()).entries.map((e) => e.id)).toEqual([fri.id, mon.id]);
  });

  it("replaces what isn't done from the start of a quick fill, keeping earlier and done ones", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const [a, b] = plan.days;
    const mon = entry(a!.id, MON);
    const today = entry(b!.id, TODAY);
    await s.add(COACH_A, [mon, today, entry(a!.id, FRI)]);
    await s.finish(assignmentId, b!.id, today.id, TODAY);
    const refill = entry(b!.id, "2026-12-14");
    await s.add(COACH_A, [refill], { replaceFrom: TODAY });
    expect((await s.read()).entries.map((e) => e.id)).toEqual([mon.id, today.id, refill.id]);
  });

  describe("a client's own move", () => {
    const SUN_NEXT = "2026-12-20";

    it("moves a missed workout, tells the coach, and undoes back to the planned date", async () => {
      s.mem.links.push({ coachId: COACH_B, clientId: CLIENT_1, status: "active" });
      const { plan } = await s.calendarPlan();
      const wed = entry(plan.days[0]!.id, WED);
      await s.add(COACH_A, [wed]);
      expect(await moveAs(CLIENT_1, wed.id, FRI)).toBe(204);
      expect(await moved()).toEqual([[FRI, WED]]);
      expect(await inboxOf(COACH_A)).toMatchObject([{ title: plan.days[0]!.title, date: FRI }]);
      expect(await inboxOf(COACH_B)).toEqual([]);

      // Moved again, it still says where it was planned; put back, nothing is left to tell.
      expect(await moveAs(CLIENT_1, wed.id, SUN_NEXT)).toBe(204);
      expect(await moved()).toEqual([[SUN_NEXT, WED]]);
      expect(await moveAs(CLIENT_1, wed.id, WED)).toBe(204);
      expect(await moved()).toEqual([[WED, null]]);
      expect(await inboxOf(COACH_A)).toEqual([]);
    });

    it("clears the mark once the coach moves it", async () => {
      const { plan } = await s.calendarPlan();
      const wed = entry(plan.days[0]!.id, WED);
      await s.add(COACH_A, [wed]);
      await moveAs(CLIENT_1, wed.id, FRI);
      expect(await moveAs(COACH_A, wed.id, TODAY)).toBe(204);
      expect(await moved()).toEqual([[TODAY, null]]);
      expect(await inboxOf(COACH_A)).toEqual([]);
    });

    it("never undoes over a date the coach picked meanwhile", async () => {
      const { plan } = await s.calendarPlan();
      const wed = entry(plan.days[0]!.id, WED);
      await s.add(COACH_A, [wed]);
      expect(await moveAs(CLIENT_1, wed.id, FRI, WED)).toBe(204);
      // The same move again, when its answer got lost.
      expect(await moveAs(CLIENT_1, wed.id, FRI, WED)).toBe(204);
      await moveAs(COACH_A, wed.id, TODAY);
      expect(await moveAs(CLIENT_1, wed.id, WED, FRI)).toBe(409);
      expect(await moved()).toEqual([[TODAY, null]]);
    });

    it("says nothing about a move once it is trained on its planned date after all", async () => {
      const { plan, assignmentId } = await s.calendarPlan();
      const day = plan.days[0]!.id;
      const today = entry(day, TODAY);
      await s.add(COACH_A, [today]);
      await moveAs(CLIENT_1, today.id, FRI);
      await s.finish(assignmentId, day, today.id, TODAY);
      expect(await moved()).toEqual([[TODAY, null]]);
      expect(await inboxOf(COACH_A)).toEqual([]);
    });

    it("stays within the last 7 days and the end of next week", async () => {
      const { plan, assignmentId } = await s.calendarPlan();
      const day = plan.days[0]!.id;
      const [old, wed, far] = [entry(day, "2026-11-20"), entry(day, WED), entry(day, "2027-01-15")];
      await s.add(COACH_A, [old, wed, far]);
      expect(await moveAs(CLIENT_1, old.id, FRI)).toBe(422);
      expect(await moveAs(CLIENT_1, far.id, FRI)).toBe(422);
      expect(await moveAs(CLIENT_1, wed.id, "2027-01-15")).toBe(422);
      expect(await moveAs(CLIENT_1, wed.id, MON)).toBe(422);
      expect(await moveAs(CLIENT_1, uuidv7(), FRI)).toBe(404);
      // Once done, it stays on its date.
      await s.finish(assignmentId, day, wed.id, TODAY);
      expect(await moveAs(CLIENT_1, wed.id, FRI)).toBe(409);
    });
  });

  it("switching to rotation removes only future workouts that aren't done", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const [a, b] = plan.days;
    const mon = entry(a!.id, MON);
    const today = entry(b!.id, TODAY);
    const fri = entry(a!.id, FRI);
    await s.add(COACH_A, [mon, today, fri]);
    await s.finish(assignmentId, b!.id, today.id, TODAY);
    const res = await s.call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, {
      planId: plan.id,
      localDate: TODAY,
    });
    // The same assignment, now in rotation: history and the week's done one stay.
    // The removed one comes back for undo.
    expect(await res.json()).toMatchObject({
      id: assignmentId,
      scheduleMode: "rotation",
      removed: [{ id: fri.id, dayId: a!.id, localDate: FRI }],
    });
    expect(s.mem.scheduled.map((row) => row.id)).toEqual([mon.id, today.id]);
    expect((await s.overview()).calendar).toBeNull();
  });

  it("edits a calendar one session at a time, never as a whole plan", async () => {
    const { plan } = await s.calendarPlan();
    const [a, b] = plan.days;
    await s.add(COACH_A, [entry(b!.id, MON), entry(a!.id, WED), entry(b!.id, FRI)]);
    const saved = await s.call("PUT", `/plans/${plan.id}`, COACH_A, {
      title: "Full body",
      description: null,
      weeklyTarget: 3,
      days: [{ id: a!.id, title: a!.title, description: null, exercises: [] }],
    });
    expect(saved.status).toBe(409);
    expect((await s.read()).entries.map((e) => e.localDate)).toEqual([MON, WED, FRI]);
  });

  it("only links a session to a scheduled workout of the client's own assignment", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const today = entry(plan.days[0]!.id, TODAY);
    await s.add(COACH_A, [today]);
    // Someone else's scheduled workout id is dropped.
    const sessionId = await s.finish(assignmentId, plan.days[0]!.id, uuidv7(), TODAY);
    expect(s.mem.sessions.find((x) => x.id === sessionId)?.scheduledWorkoutId).toBeNull();
    expect((await s.read()).entries[0]!.doneDate).toBeNull();
  });

  it("makes a scheduled date a training day for nutrition", async () => {
    const { plan } = await s.calendarPlan();
    await s.add(COACH_A, [entry(plan.days[0]!.id, FRI)]);
    const day = async (date: string) =>
      (await (
        await s.call("GET", `/clients/${CLIENT_1}/nutrition/targets?date=${date}`, CLIENT_1)
      ).json()) as { scheduled: boolean; dayType: string };
    expect(await day(FRI)).toMatchObject({ scheduled: true, dayType: "training" });
    expect(await day(TODAY)).toMatchObject({ scheduled: false, dayType: "rest" });
  });

  it("counts the week for the coach's client list and digest, listing missed workouts", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const [a, b] = plan.days;
    const mon = entry(a!.id, MON);
    await s.add(COACH_A, [mon, entry(b!.id, WED), entry(a!.id, FRI)]);
    await s.finish(assignmentId, a!.id, mon.id, MON);

    const activity = (await (
      await s.call("GET", `/coach/clients/activity?date=${TODAY}`, COACH_A)
    ).json()) as {
      clientId: string;
      week: { completed: number; target: number | null };
      calendar: { lastDate: string | null } | null;
    }[];
    expect(activity.find((c) => c.clientId === CLIENT_1)).toMatchObject({
      week: { completed: 1, target: 3 },
      calendar: { lastDate: FRI },
    });

    const digest = (await (
      await s.call("GET", `/clients/${CLIENT_1}/digest?week=${TODAY}&date=${TODAY}`, COACH_A)
    ).json()) as { completed: number; target: number; missed: { localDate: string }[] };
    expect(digest).toMatchObject({ completed: 1, target: 3 });
    expect(digest.missed.map((m) => m.localDate)).toEqual([WED]);

    const stats = (await (await s.call("GET", `/me/stats?date=${TODAY}`, CLIENT_1)).json()) as {
      client: { week: { completed: number; target: number | null } };
    };
    expect(stats.client.week).toEqual({ completed: 1, target: 3 });
  });

  it("counts this week by sessions once the plan switched to rotation mid-week", async () => {
    const { plan } = await s.calendarPlan();
    // Monday's workout was missed, then the coach switched to rotation.
    await s.add(COACH_A, [entry(plan.days[0]!.id, MON)]);
    await s.call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, {
      planId: plan.id,
      localDate: TODAY,
    });
    const digest = (await (
      await s.call("GET", `/clients/${CLIENT_1}/digest?week=${TODAY}&date=${TODAY}`, COACH_A)
    ).json()) as { completed: number; target: number | null; missed: unknown[] };
    expect(digest.missed).toEqual([]);
    expect(digest.target).not.toBe(1);
  });

  it("lets a solo user schedule their own plan", async () => {
    await s.call("PATCH", "/me", CLIENT_2, { selfCoached: true });
    const plan = await s.createPlan(CLIENT_2, "Mine");
    const res = await s.call("PUT", `/clients/${CLIENT_2}/assignment`, CLIENT_2, {
      planId: plan.id,
      scheduleMode: "calendar",
    });
    expect(res.status).toBe(200);
    const { planId } = (await res.json()) as { planId: string };
    const copy = (await (await s.call("GET", `/plans/${planId}`, CLIENT_2)).json()) as typeof plan;
    expect((await s.add(CLIENT_2, [entry(copy.days[0]!.id, FRI)], {}, CLIENT_2)).status).toBe(204);
  });

  it("locks an in-progress session against move, remove, edit, and replace, and unlocks if discarded", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const mon = entry(plan.days[0]!.id, MON);
    await s.add(COACH_A, [mon]);

    const sessionId = await s.start(assignmentId, plan.days[0]!.id, mon.id, MON);
    const schedule = await s.read();
    expect(schedule.entries[0]).toMatchObject({
      id: mon.id,
      localDate: MON,
      startedDate: MON,
      doneDate: null,
    });

    // Coach cannot move, remove, or edit exercises while in progress.
    expect(
      (await s.call("PATCH", `${schedulePath()}/${mon.id}`, COACH_A, { localDate: FRI })).status,
    ).toBe(409);
    expect((await s.call("DELETE", `${schedulePath()}/${mon.id}`, COACH_A)).status).toBe(409);
    expect(
      (
        await s.call("PUT", `${schedulePath()}/${mon.id}/session`, COACH_A, {
          title: "Changed",
          description: null,
          exercises: [],
        })
      ).status,
    ).toBe(409);

    // Quick-fill replace preserves the in-progress workout.
    await s.add(COACH_A, [entry(plan.days[1]!.id, FRI)], { replaceFrom: MON });
    expect((await s.read()).entries.map((e) => e.id)).toContain(mon.id);

    // Discarding an accidental start (deletedAt set) unlocks it again.
    await s.start(
      assignmentId,
      plan.days[0]!.id,
      mon.id,
      MON,
      sessionId,
      `${MON}T09:05:00.000Z`,
      `${MON}T09:05:00.000Z`,
    );
    expect((await s.read()).entries.find((e) => e.id === mon.id)?.startedDate).toBeNull();
    expect(
      (await s.call("PATCH", `${schedulePath()}/${mon.id}`, COACH_A, { localDate: WED })).status,
    ).toBe(204);
  });

  it("auto-moves a started session to the day it was started while keeping other workouts on that day editable", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const monEntry = entry(plan.days[0]!.id, MON);
    const todayEntry = entry(plan.days[1]!.id, TODAY);
    await s.add(COACH_A, [monEntry, todayEntry]);

    // Client starts Monday's missed workout on TODAY, which already has `todayEntry`.
    await s.start(assignmentId, plan.days[0]!.id, monEntry.id, TODAY);

    const onToday = (await s.read()).entries.filter((e) => e.localDate === TODAY);
    expect(onToday.map((e) => e.id).toSorted()).toEqual([monEntry.id, todayEntry.id].toSorted());
    expect(onToday.find((e) => e.id === monEntry.id)).toMatchObject({
      localDate: TODAY,
      startedDate: TODAY,
      doneDate: null,
    });
    expect(onToday.find((e) => e.id === todayEntry.id)).toMatchObject({
      localDate: TODAY,
      startedDate: null,
      doneDate: null,
    });

    // The started session is locked.
    expect(
      (await s.call("PATCH", `${schedulePath()}/${monEntry.id}`, COACH_A, { localDate: FRI }))
        .status,
    ).toBe(409);
    expect((await s.call("DELETE", `${schedulePath()}/${monEntry.id}`, COACH_A)).status).toBe(409);

    // The other unstarted session on the same day can still be moved or removed independently.
    expect(
      (await s.call("PATCH", `${schedulePath()}/${todayEntry.id}`, COACH_A, { localDate: FRI }))
        .status,
    ).toBe(204);
    expect((await s.read()).entries.find((e) => e.id === todayEntry.id)?.localDate).toBe(FRI);
    expect((await s.call("DELETE", `${schedulePath()}/${todayEntry.id}`, COACH_A)).status).toBe(
      204,
    );
    // And the started session stays untouched on TODAY.
    expect((await s.read()).entries.map((e) => ({ id: e.id, localDate: e.localDate }))).toEqual([
      { id: monEntry.id, localDate: TODAY },
    ]);
  });

  it("restores a moved workout's original scheduled date when the started session is cancelled", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const wedEntry = entry(plan.days[0]!.id, WED);
    await s.add(COACH_A, [wedEntry]);

    // Client starts Wednesday's workout early on Monday -> moves to Monday.
    const sessionId = await s.start(assignmentId, plan.days[0]!.id, wedEntry.id, MON);
    expect((await s.read()).entries.find((e) => e.id === wedEntry.id)).toMatchObject({
      localDate: MON,
      startedDate: MON,
    });

    // Client cancels the session -> restores back to Wednesday and unlocks it.
    await s.start(
      assignmentId,
      plan.days[0]!.id,
      wedEntry.id,
      MON,
      sessionId,
      `${MON}T09:05:00.000Z`,
      `${MON}T09:05:00.000Z`,
    );
    expect((await s.read()).entries.find((e) => e.id === wedEntry.id)).toMatchObject({
      localDate: WED,
      startedDate: null,
      doneDate: null,
    });

    // Replaying the cancel sync is idempotent.
    await s.start(
      assignmentId,
      plan.days[0]!.id,
      wedEntry.id,
      MON,
      sessionId,
      `${MON}T09:05:00.000Z`,
      `${MON}T09:05:00.000Z`,
    );
    expect((await s.read()).entries.find((e) => e.id === wedEntry.id)?.localDate).toBe(WED);
  });

  it("preserves the original scheduled date across restart and restores it if the restarted session is also cancelled", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const friEntry = entry(plan.days[0]!.id, FRI);
    await s.add(COACH_A, [friEntry]);

    // Start Friday's workout on Monday.
    const firstId = await s.start(assignmentId, plan.days[0]!.id, friEntry.id, MON);
    expect((await s.read()).entries.find((e) => e.id === friEntry.id)?.localDate).toBe(MON);

    // Restart it on TODAY (new session created, old session discarded).
    const secondId = await s.start(assignmentId, plan.days[0]!.id, friEntry.id, TODAY);
    await s.start(
      assignmentId,
      plan.days[0]!.id,
      friEntry.id,
      MON,
      firstId,
      `${TODAY}T09:05:00.000Z`,
      `${TODAY}T09:05:00.000Z`,
    );
    expect((await s.read()).entries.find((e) => e.id === friEntry.id)?.localDate).toBe(TODAY);

    // Cancel the restarted session too -> restores back to Friday (the original date).
    await s.start(
      assignmentId,
      plan.days[0]!.id,
      friEntry.id,
      TODAY,
      secondId,
      `${TODAY}T09:10:00.000Z`,
      `${TODAY}T09:10:00.000Z`,
    );
    expect((await s.read()).entries.find((e) => e.id === friEntry.id)).toMatchObject({
      localDate: FRI,
      startedDate: null,
      doneDate: null,
    });
  });

  it("restores to the coach's moved date after cancel + move + start + cancel, and handles legacy cancels omitting scheduledWorkoutId", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const wedEntry = entry(plan.days[0]!.id, WED);
    await s.add(COACH_A, [wedEntry]);

    // 1. Start on MON, then cancel with scheduledWorkoutId omitted (older build) -> restores WED.
    const firstId = await s.start(assignmentId, plan.days[0]!.id, wedEntry.id, MON);
    expect((await s.read()).entries.find((e) => e.id === wedEntry.id)?.localDate).toBe(MON);
    const legacyCancel = await s.call("POST", "/sync", CLIENT_1, {
      records: [
        {
          kind: "workoutSession",
          id: firstId,
          localDate: MON,
          assignmentId,
          planDayId: plan.days[0]!.id,
          planDayTitle: "Push",
          startedAt: `${MON}T09:00:00.000Z`,
          completedAt: null,
          updatedAt: `${MON}T09:05:00.000Z`,
          deletedAt: `${MON}T09:05:00.000Z`,
        },
      ],
    });
    expect(legacyCancel.status).toBe(200);
    expect((await s.read()).entries.find((e) => e.id === wedEntry.id)?.localDate).toBe(WED);

    // 2. Stale start replay after cancel does not move the scheduled workout.
    await s.start(
      assignmentId,
      plan.days[0]!.id,
      wedEntry.id,
      MON,
      firstId,
      null,
      `${MON}T09:00:00.000Z`,
    );
    expect((await s.read()).entries.find((e) => e.id === wedEntry.id)?.localDate).toBe(WED);

    // 3. Coach moves unlocked workout to FRI; client starts on MON then cancels -> restores FRI.
    expect(
      (await s.call("PATCH", `${schedulePath()}/${wedEntry.id}`, COACH_A, { localDate: FRI }))
        .status,
    ).toBe(204);
    const secondId = await s.start(assignmentId, plan.days[0]!.id, wedEntry.id, MON);
    expect((await s.read()).entries.find((e) => e.id === wedEntry.id)?.localDate).toBe(MON);
    await s.start(
      assignmentId,
      plan.days[0]!.id,
      wedEntry.id,
      MON,
      secondId,
      `${MON}T10:05:00.000Z`,
      `${MON}T10:05:00.000Z`,
    );
    expect((await s.read()).entries.find((e) => e.id === wedEntry.id)?.localDate).toBe(FRI);
  });
});
