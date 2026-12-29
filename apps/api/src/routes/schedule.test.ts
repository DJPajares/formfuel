import { uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// Calendar scheduling (PRD §8.3): a coach, or a solo user, places plan days on the client's own
// calendar dates; the client sees today's workout, and the week counts done against scheduled.

// A Thursday: the week is Monday 2026-12-07 to Sunday 2026-12-13.
const TODAY = "2026-12-10";
const MON = "2026-12-07";
const WED = "2026-12-09";
const FRI = "2026-12-11";

const { calendar, callAs, exercise, link, models, person } = useTestApp({
  now: () => new Date(`${TODAY}T02:00:00Z`),
});
let press: string;
let coachA: string;
let coachB: string;
let client1: string;
let client2: string;

const schedulePath = (clientId = client1) => `/clients/${clientId}/schedule`;

/** A new user, by id. */
const newPerson = async (isCoach: boolean) => (await person({ isCoach })).id;

async function setup() {
  press = await exercise("Overhead Press");
  [coachA, coachB, client1, client2] = [
    await newPerson(true),
    await newPerson(true),
    await newPerson(false),
    await newPerson(false),
  ];
  await link({ id: coachA }, { id: client1 }, "active");
  await link({ id: coachA }, { id: client2 }, "ended");
  const call = callAs;

  /** A calendar with three workouts on no dates yet: client 1's from coach A unless given. */
  const calendarPlan = (clientId = client1, coachId = coachA) =>
    calendar(clientId, coachId, ["Day A", "Day B", "Day C"], press);

  const add = (as: string, entries: unknown[], extra: object = {}, clientId = client1) =>
    call("POST", schedulePath(clientId), as, { entries, ...extra });
  const read = async (from = MON, to = "2026-12-20", as = client1) => {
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
    const res = await call("GET", `/clients/${client1}/assignment?date=${date}`, client1);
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
    return call("POST", "/sync", client1, {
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
    return call("POST", "/sync", client1, {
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

  return { call, calendarPlan, add, read, overview, start, finish, schedulePath };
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
    expect((await s.call("GET", path, client1)).status).toBe(200);
    expect((await s.call("GET", path, coachA)).status).toBe(200);
    expect((await s.call("GET", path, coachB)).status).toBe(403);
    expect((await s.call("GET", path, client2)).status).toBe(403);
    // An ended relationship gives no access.
    expect(
      (await s.call("GET", `${s.schedulePath(client2)}?from=${MON}&to=${FRI}`, coachA)).status,
    ).toBe(403);
  });

  it("lets only the active coach plan it: not the client, another coach or an ended coach", async () => {
    const { plan } = await s.calendarPlan();
    const one = [entry(plan.days[0]!.id, FRI)];
    expect((await s.add("", one)).status).toBe(401);
    expect((await s.add(client1, one)).status).toBe(403);
    expect((await s.add(coachB, one)).status).toBe(403);
    expect((await s.add(coachA, one, {}, client2)).status).toBe(403);
    expect((await s.add(coachA, one)).status).toBe(204);

    const [stored] = (await s.read()).entries;
    const move = `${s.schedulePath()}/${stored!.id}`;
    expect((await s.call("PATCH", move, undefined, { localDate: TODAY })).status).toBe(401);
    expect((await s.call("PATCH", move, client2, { localDate: TODAY })).status).toBe(403);
    expect((await s.call("PATCH", move, coachB, { localDate: TODAY })).status).toBe(403);
    expect((await s.call("DELETE", move, client1)).status).toBe(403);
    expect((await s.call("DELETE", move, coachB)).status).toBe(403);
    expect((await s.read()).entries).toHaveLength(1);
  });

  it("refuses days from another plan, and changes nothing then", async () => {
    const { plan } = await s.calendarPlan();
    const { plan: other } = await s.calendarPlan(client2);
    const res = await s.add(coachA, [entry(plan.days[0]!.id, MON), entry(other.days[0]!.id, WED)]);
    expect(res.status).toBe(404);
    expect((await s.read()).entries).toEqual([]);
  });

  it("needs an active plan to write", async () => {
    const day = "0193a8f0-0000-7000-8000-00000000d001";
    expect((await s.add(coachA, [entry(day, MON)])).status).toBe(404);
  });

  it("validates dates and ranges", async () => {
    const { plan } = await s.calendarPlan();
    expect((await s.add(coachA, [entry(plan.days[0]!.id, "2026-02-30")])).status).toBe(422);
    expect((await s.add(coachA, [])).status).toBe(422);
    const tooLong = `${s.schedulePath()}?from=2026-12-01&to=2027-03-01`;
    expect((await s.call("GET", tooLong, client1)).status).toBe(422);
    const backwards = `${s.schedulePath()}?from=${FRI}&to=${MON}`;
    expect((await s.call("GET", backwards, client1)).status).toBe(422);
  });
});

const moveAs = async (who: string, id: string, localDate: string, from?: string) =>
  (await s.call("PATCH", `${s.schedulePath()}/${id}`, who, { localDate, from })).status;
const moved = async () =>
  (await s.read()).entries.map((e) => [e.localDate, (e as { movedFrom?: string }).movedFrom]);

describe("calendar schedule (PRD §8.3)", () => {
  it("shows today's scheduled workout as Next up, and counts done against scheduled", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const [a, b, c] = plan.days;
    const wed = entry(b!.id, WED);
    const today = entry(c!.id, TODAY);
    expect((await s.add(coachA, [entry(a!.id, MON), wed, today, entry(a!.id, FRI)])).status).toBe(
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
    await s.add(coachA, [wed]);
    let [stored] = (await s.read()).entries;
    expect(stored).toMatchObject({ localDate: WED, startedDate: null, doneDate: null });
    await s.finish(assignmentId, plan.days[1]!.id, wed.id, TODAY);
    [stored] = (await s.read()).entries;
    expect(stored).toMatchObject({ localDate: TODAY, startedDate: TODAY, doneDate: TODAY });
    // A done workout stays on its date.
    const move = `${s.schedulePath()}/${wed.id}`;
    expect((await s.call("PATCH", move, coachA, { localDate: FRI })).status).toBe(409);
    // And it can't be removed: past weeks count it.
    expect((await s.call("DELETE", move, coachA)).status).toBe(409);
  });

  it("is idempotent: the same ids written twice add nothing", async () => {
    const { plan } = await s.calendarPlan();
    const entries = [entry(plan.days[0]!.id, MON), entry(plan.days[1]!.id, WED)];
    await s.add(coachA, entries);
    await s.add(coachA, entries);
    expect((await s.read()).entries).toHaveLength(2);
  });

  it("moves, removes and restores a workout by its id", async () => {
    const { plan } = await s.calendarPlan();
    const fri = entry(plan.days[0]!.id, FRI);
    // The workout is on another date too, so removing Friday's keeps the workout to undo with.
    const mon = entry(plan.days[0]!.id, "2026-12-14");
    await s.add(coachA, [fri, mon]);
    const path = `${s.schedulePath()}/${fri.id}`;
    expect((await s.call("PATCH", path, coachA, { localDate: "2026-12-12" })).status).toBe(204);
    expect((await s.read()).entries[0]!.localDate).toBe("2026-12-12");
    expect((await s.call("DELETE", path, coachA)).status).toBe(204);
    expect((await s.read()).entries.map((e) => e.id)).toEqual([mon.id]);
    expect((await s.call("DELETE", path, coachA)).status).toBe(404);
    // Undo puts it back with the same id.
    await s.add(coachA, [{ ...fri, localDate: "2026-12-12" }]);
    expect((await s.read()).entries.map((e) => e.id)).toEqual([fri.id, mon.id]);
  });

  it("replaces what isn't done from the start of a quick fill, keeping earlier and done ones", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const [a, b] = plan.days;
    const mon = entry(a!.id, MON);
    const today = entry(b!.id, TODAY);
    await s.add(coachA, [mon, today, entry(a!.id, FRI)]);
    await s.finish(assignmentId, b!.id, today.id, TODAY);
    const refill = entry(b!.id, "2026-12-14");
    await s.add(coachA, [refill], { replaceFrom: TODAY });
    expect((await s.read()).entries.map((e) => e.id)).toEqual([mon.id, today.id, refill.id]);
  });

  describe("a client's own move", () => {
    const SUN_NEXT = "2026-12-20";

    it("moves a missed workout, and undoes back to the planned date", async () => {
      await link({ id: coachB }, { id: client1 }, "active");
      const { plan } = await s.calendarPlan();
      const wed = entry(plan.days[0]!.id, WED);
      await s.add(coachA, [wed]);
      expect(await moveAs(client1, wed.id, FRI)).toBe(204);
      expect(await moved()).toEqual([[FRI, WED]]);

      // Moved again, it still says where it was planned, until it is put back.
      expect(await moveAs(client1, wed.id, SUN_NEXT)).toBe(204);
      expect(await moved()).toEqual([[SUN_NEXT, WED]]);
      expect(await moveAs(client1, wed.id, WED)).toBe(204);
      expect(await moved()).toEqual([[WED, null]]);
    });

    it("clears the mark once the coach moves it", async () => {
      const { plan } = await s.calendarPlan();
      const wed = entry(plan.days[0]!.id, WED);
      await s.add(coachA, [wed]);
      await moveAs(client1, wed.id, FRI);
      expect(await moveAs(coachA, wed.id, TODAY)).toBe(204);
      expect(await moved()).toEqual([[TODAY, null]]);
    });

    it("never undoes over a date the coach picked meanwhile", async () => {
      const { plan } = await s.calendarPlan();
      const wed = entry(plan.days[0]!.id, WED);
      await s.add(coachA, [wed]);
      expect(await moveAs(client1, wed.id, FRI, WED)).toBe(204);
      // The same move again, when its answer got lost.
      expect(await moveAs(client1, wed.id, FRI, WED)).toBe(204);
      await moveAs(coachA, wed.id, TODAY);
      expect(await moveAs(client1, wed.id, WED, FRI)).toBe(409);
      expect(await moved()).toEqual([[TODAY, null]]);
    });

    it("says nothing about a move once it is trained on its planned date after all", async () => {
      const { plan, assignmentId } = await s.calendarPlan();
      const day = plan.days[0]!.id;
      const today = entry(day, TODAY);
      await s.add(coachA, [today]);
      await moveAs(client1, today.id, FRI);
      await s.finish(assignmentId, day, today.id, TODAY);
      expect(await moved()).toEqual([[TODAY, null]]);
    });

    it("stays within the last 7 days and the end of next week", async () => {
      const { plan, assignmentId } = await s.calendarPlan();
      const day = plan.days[0]!.id;
      const [old, wed, far] = [entry(day, "2026-11-20"), entry(day, WED), entry(day, "2027-01-15")];
      await s.add(coachA, [old, wed, far]);
      expect(await moveAs(client1, old.id, FRI)).toBe(422);
      expect(await moveAs(client1, far.id, FRI)).toBe(422);
      expect(await moveAs(client1, wed.id, "2027-01-15")).toBe(422);
      expect(await moveAs(client1, wed.id, MON)).toBe(422);
      expect(await moveAs(client1, uuidv7(), FRI)).toBe(404);
      // Once done, it stays on its date.
      await s.finish(assignmentId, day, wed.id, TODAY);
      expect(await moveAs(client1, wed.id, FRI)).toBe(409);
    });
  });

  it("edits a calendar one session at a time, never as a whole plan", async () => {
    const { plan } = await s.calendarPlan();
    const [a, b] = plan.days;
    await s.add(coachA, [entry(b!.id, MON), entry(a!.id, WED), entry(b!.id, FRI)]);
    const saved = await s.call("PUT", `/plans/${plan.id}`, coachA, {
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
    await s.add(coachA, [today]);
    // Someone else's scheduled workout id is dropped.
    const sessionId = await s.finish(assignmentId, plan.days[0]!.id, uuidv7(), TODAY);
    const session = await models.WorkoutSession.first({ id: sessionId });
    expect(session?.scheduledWorkoutId).toBeNull();
    expect((await s.read()).entries[0]!.doneDate).toBeNull();
  });

  it("counts the week for the coach's client list and digest, listing missed workouts", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const [a, b] = plan.days;
    const mon = entry(a!.id, MON);
    await s.add(coachA, [mon, entry(b!.id, WED), entry(a!.id, FRI)]);
    await s.finish(assignmentId, a!.id, mon.id, MON);

    const activity = (await (
      await s.call("GET", `/coach/clients/activity?date=${TODAY}`, coachA)
    ).json()) as {
      clientId: string;
      week: { completed: number; target: number | null };
      calendar: { lastDate: string | null } | null;
    }[];
    expect(activity.find((c) => c.clientId === client1)).toMatchObject({
      week: { completed: 1, target: 3 },
      calendar: { lastDate: FRI },
    });

    const digest = (await (
      await s.call("GET", `/clients/${client1}/digest?week=${TODAY}&date=${TODAY}`, coachA)
    ).json()) as { completed: number; target: number; missed: { localDate: string }[] };
    expect(digest).toMatchObject({ completed: 1, target: 3 });
    expect(digest.missed.map((m) => m.localDate)).toEqual([WED]);

    const stats = (await (await s.call("GET", `/me/stats?date=${TODAY}`, client1)).json()) as {
      client: { week: { completed: number; target: number | null } };
    };
    expect(stats.client.week).toEqual({ completed: 1, target: 3 });
  });

  it("lets a solo user schedule their own plan", async () => {
    await models.User.where({ id: client2 }).updateAndCount({ isCoach: true });
    await s.call("PATCH", "/me", client2, { selfCoached: true });
    const { plan: copy } = await s.calendarPlan(client2, client2);
    expect((await s.add(client2, [entry(copy.days[0]!.id, FRI)], {}, client2)).status).toBe(204);
  });

  it("locks an in-progress session against move, remove, edit, and replace, and unlocks if discarded", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const mon = entry(plan.days[0]!.id, MON);
    await s.add(coachA, [mon]);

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
      (await s.call("PATCH", `${schedulePath()}/${mon.id}`, coachA, { localDate: FRI })).status,
    ).toBe(409);
    expect((await s.call("DELETE", `${schedulePath()}/${mon.id}`, coachA)).status).toBe(409);
    expect(
      (
        await s.call("PUT", `${schedulePath()}/${mon.id}/session`, coachA, {
          title: "Changed",
          description: null,
          exercises: [],
        })
      ).status,
    ).toBe(409);

    // Quick-fill replace preserves the in-progress workout.
    await s.add(coachA, [entry(plan.days[1]!.id, FRI)], { replaceFrom: MON });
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
      (await s.call("PATCH", `${schedulePath()}/${mon.id}`, coachA, { localDate: WED })).status,
    ).toBe(204);
  });

  it("auto-moves a started session to the day it was started while keeping other workouts on that day editable", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const monEntry = entry(plan.days[0]!.id, MON);
    const todayEntry = entry(plan.days[1]!.id, TODAY);
    await s.add(coachA, [monEntry, todayEntry]);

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
      (await s.call("PATCH", `${schedulePath()}/${monEntry.id}`, coachA, { localDate: FRI }))
        .status,
    ).toBe(409);
    expect((await s.call("DELETE", `${schedulePath()}/${monEntry.id}`, coachA)).status).toBe(409);

    // The other unstarted session on the same day can still be moved or removed independently.
    expect(
      (await s.call("PATCH", `${schedulePath()}/${todayEntry.id}`, coachA, { localDate: FRI }))
        .status,
    ).toBe(204);
    expect((await s.read()).entries.find((e) => e.id === todayEntry.id)?.localDate).toBe(FRI);
    expect((await s.call("DELETE", `${schedulePath()}/${todayEntry.id}`, coachA)).status).toBe(204);
    // And the started session stays untouched on TODAY.
    expect((await s.read()).entries.map((e) => ({ id: e.id, localDate: e.localDate }))).toEqual([
      { id: monEntry.id, localDate: TODAY },
    ]);
  });

  it("restores a moved workout's original scheduled date when the started session is cancelled", async () => {
    const { plan, assignmentId } = await s.calendarPlan();
    const wedEntry = entry(plan.days[0]!.id, WED);
    await s.add(coachA, [wedEntry]);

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
    await s.add(coachA, [friEntry]);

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
    await s.add(coachA, [wedEntry]);

    // 1. Start on MON, then cancel with scheduledWorkoutId omitted (older build) -> restores WED.
    const firstId = await s.start(assignmentId, plan.days[0]!.id, wedEntry.id, MON);
    expect((await s.read()).entries.find((e) => e.id === wedEntry.id)?.localDate).toBe(MON);
    const legacyCancel = await s.call("POST", "/sync", client1, {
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
      (await s.call("PATCH", `${schedulePath()}/${wedEntry.id}`, coachA, { localDate: FRI }))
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
