import { uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../create-app";
import {
  CLIENT_1,
  CLIENT_2,
  COACH_A,
  COACH_B,
  memoryStore,
  testKeys,
  noServices,
} from "../test-support";

// GET /me/stats: the profile's counts. It reads only the caller's own data (PRD §3.6).

const TODAY = "2026-12-02"; // A Wednesday; its week is Mon 30 Nov to Sun 6 Dec.
const DONE = "2026-12-01T09:00:00.000Z";

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore(
    [
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_B, clientId: CLIENT_2, status: "active" },
      { coachId: COACH_A, clientId: CLIENT_2, status: "ended" },
    ],
    [],
    [
      // CLIENT_1: two finished this week, one last month, one deleted, one unfinished.
      { clientId: CLIENT_1, localDate: "2026-11-30", completedAt: DONE },
      { clientId: CLIENT_1, localDate: "2026-12-01", completedAt: DONE },
      { clientId: CLIENT_1, localDate: "2026-11-20", completedAt: DONE },
      { clientId: CLIENT_1, localDate: "2026-12-01", completedAt: DONE, deletedAt: DONE },
      { clientId: CLIENT_1, localDate: "2026-12-02", completedAt: null },
      // CLIENT_2 trains with COACH_B now: never counted for CLIENT_1 or COACH_A.
      { clientId: CLIENT_2, localDate: "2026-12-01", completedAt: DONE },
      { clientId: CLIENT_2, localDate: "2026-12-02", completedAt: DONE },
    ],
  );
  await mem.store.ensureUser(COACH_A, { displayName: "Ana" });
  await mem.store.updateUser(COACH_A, { isCoach: true });
  await mem.store.ensureUser(COACH_B, { displayName: "Ben" });
  await mem.store.updateUser(COACH_B, { isCoach: true });
  await mem.store.ensureUser(CLIENT_1, { displayName: "Cam" });
  await mem.store.ensureUser(CLIENT_2, { displayName: "Dee" });
  const app = createApp({
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => new Date("2026-12-02T02:00:00.000Z"),
  });
  const get = async (as: string | null, date = TODAY) =>
    app.request(`/me/stats?date=${date}`, {
      headers: as ? { Authorization: `Bearer ${await keys.sign(as)}` } : {},
    });
  const send = async (method: string, path: string, as: string, body: unknown) =>
    app.request(path, {
      method,
      headers: {
        Authorization: `Bearer ${await keys.sign(as)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  return { mem, get, send };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("GET /me/stats", () => {
  it("needs a signed-in user", async () => {
    expect((await s.get(null)).status).toBe(401);
  });

  it("rejects a date that isn't a calendar date", async () => {
    expect((await s.get(CLIENT_1, "tomorrow")).status).toBe(422);
  });

  it("counts only the client's own finished, non-deleted workouts", async () => {
    const res = await s.get(CLIENT_1);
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
    // COACH_A coached CLIENT_2 once (ended); only CLIENT_1 counts.
    const res = await s.get(COACH_A);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      client: null,
      coach: { activeClients: 1, plans: 0, clientWorkoutsThisWeek: 2 },
    });

    const other = (await (await s.get(COACH_B)).json()) as { coach: unknown };
    expect(other.coach).toEqual({ activeClients: 1, plans: 0, clientWorkoutsThisWeek: 2 });
  });

  it("shows no client counts to a user with no coach and solo mode off", async () => {
    await s.mem.store.ensureUser("0193a8f0-0000-7000-8000-0000000000ff", { displayName: "New" });
    const body = await (await s.get("0193a8f0-0000-7000-8000-0000000000ff")).json();
    expect(body).toEqual({ client: null, coach: null });
  });

  it("counts the coach's plans, and the client's week by what is scheduled", async () => {
    const created = await s.send("POST", "/plans", COACH_A, { title: "Upper lower" });
    expect(created.status).toBe(201);
    // Kept from before the calendar: earlier weeks still read against it, this week doesn't.
    s.mem.recordTarget(CLIENT_1, COACH_A, 4, "2026-11-01");
    const added = await s.send("POST", `/clients/${CLIENT_1}/calendar`, COACH_A, {
      entries: [{ id: uuidv7(), localDate: TODAY, title: "Upper" }],
      calendarTitle: "Training",
      localDate: TODAY,
    });
    expect(added.status).toBe(201);
    const client = (await (await s.get(CLIENT_1)).json()) as { client: unknown };
    expect(client.client).toEqual({
      workouts: 3,
      thisMonth: 1,
      week: { completed: 0, target: 1 },
      streak: { current: 1, best: 1 },
    });
    const coach = (await (await s.get(COACH_A)).json()) as { coach: unknown };
    expect(coach.coach).toEqual({ activeClients: 1, plans: 1, clientWorkoutsThisWeek: 2 });
    // Another coach's plans never count.
    const other = (await (await s.get(COACH_B)).json()) as { coach: { plans: number } };
    expect(other.coach.plans).toBe(0);
  });
});
