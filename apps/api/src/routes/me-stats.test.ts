import { uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// GET /me/stats: the profile's counts. It reads only the caller's own data (PRD §3.6).

const TODAY = "2026-12-02"; // A Wednesday; its week is Mon 30 Nov to Sun 6 Dec.
const DONE = new Date("2026-12-01T09:00:00Z");

const { callAs, link, models, person } = useTestApp({
  now: () => new Date(`${TODAY}T02:00:00Z`),
});

/** A new user, by id. */
const newPerson = async (isCoach: boolean) => (await person({ isCoach })).id;

const session = (clientId: string, localDate: string, completed = true, deleted = false) => ({
  id: uuidv7(),
  clientId,
  localDate,
  startedAt: DONE,
  completedAt: completed ? DONE : null,
  updatedAt: DONE,
  deletedAt: deleted ? DONE : null,
});

const get = (as?: string, date = TODAY) => callAs("GET", `/me/stats?date=${date}`, as);

async function setup() {
  const [coachA, coachB] = [await newPerson(true), await newPerson(true)];
  const [client1, client2] = [await newPerson(false), await newPerson(false)];
  await link({ id: coachA }, { id: client1 }, "active");
  await link({ id: coachB }, { id: client2 }, "active");
  await link({ id: coachA }, { id: client2 }, "ended");

  await models.WorkoutSession.createAndCount([
    // Client 1: two finished this week, one last month, one deleted, one unfinished.
    session(client1, "2026-11-30"),
    session(client1, "2026-12-01"),
    session(client1, "2026-11-20"),
    session(client1, "2026-12-01", true, true),
    session(client1, "2026-12-02", false),
    // Client 2 trains with coach B now: never counted for client 1 or coach A.
    session(client2, "2026-12-01"),
    session(client2, "2026-12-02"),
  ]);
  return { coachA, coachB, client1, client2 };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("GET /me/stats", () => {
  it("needs a signed-in user", async () => {
    expect((await get()).status).toBe(401);
  });

  it("rejects a date that isn't a calendar date", async () => {
    expect((await get(s.client1, "tomorrow")).status).toBe(422);
  });

  it("counts only the client's own finished, non-deleted workouts", async () => {
    const res = await get(s.client1);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      client: {
        workouts: 3,
        thisMonth: 1,
        week: { completed: 2, target: null },
        streak: { current: 1, best: 1 },
      },
      coach: null,
    });
  });

  it("counts only the coach's active clients, plans and their workouts this week", async () => {
    // coach A coached client 2 once (ended); only client 1 counts.
    const res = await get(s.coachA);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      client: null,
      coach: { activeClients: 1, plans: 0, clientWorkoutsThisWeek: 2 },
    });

    const other = (await (await get(s.coachB)).json()) as { coach: unknown };
    expect(other.coach).toEqual({ activeClients: 1, plans: 0, clientWorkoutsThisWeek: 2 });
  });

  it("shows client counts to a client without a coach yet", async () => {
    const { call } = await person();
    const body = await (await call("GET", `/me/stats?date=${TODAY}`)).json();
    expect(body).toEqual({
      client: {
        workouts: 0,
        thisMonth: 0,
        week: { completed: 0, target: null },
        streak: { current: 0, best: 0 },
      },
      coach: null,
    });
  });

  it("counts the coach's plans, and the client's week by what is scheduled", async () => {
    const created = await callAs("POST", "/plans", s.coachA, { title: "Upper lower" });
    expect(created.status).toBe(201);
    // Kept from before the calendar: earlier weeks still read against it, this week doesn't.
    await models.WeeklyTargetChange.create({
      clientId: s.client1,
      coachId: s.coachA,
      weeklyTarget: 4,
      effectiveFrom: "2026-11-01",
    });
    const added = await callAs("POST", `/clients/${s.client1}/calendar`, s.coachA, {
      entries: [{ id: uuidv7(), localDate: TODAY, title: "Upper" }],
      calendarTitle: "Training",
      localDate: TODAY,
    });
    expect(added.status).toBe(201);
    const client = (await (await get(s.client1)).json()) as { client: unknown };
    expect(client.client).toEqual({
      workouts: 3,
      thisMonth: 1,
      week: { completed: 0, target: 1 },
      streak: { current: 1, best: 1 },
    });
    const coach = (await (await get(s.coachA)).json()) as { coach: unknown };
    expect(coach.coach).toEqual({ activeClients: 1, plans: 1, clientWorkoutsThisWeek: 2 });
    // Another coach's plans never count.
    const other = (await (await get(s.coachB)).json()) as { coach: { plans: number } };
    expect(other.coach.plans).toBe(0);
  });
});
