import { beforeAll, describe, expect, it } from "vitest";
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

// Low-effort food logging (PRD §12.3): tracking level, meal picks, recent food and check-ins.

const SOLO = "0193a8f0-0000-7000-8000-0000000000e1";
const CHECK_IN_ID = "0193a8f0-3333-7000-8000-000000000001";
const CHECK_IN_ID_2 = "0193a8f0-3333-7000-8000-000000000002";
const DATE = "2026-12-12";
const PICK = { name: "Chicken and rice", kcal: 600, proteinG: 40, carbsG: 70, fatG: 15 };

function checkIn(overrides: Record<string, unknown> = {}) {
  return {
    kind: "nutritionCheckIn",
    id: CHECK_IN_ID,
    localDate: DATE,
    result: "on_plan",
    proteinHit: true,
    updatedAt: "2026-12-12T10:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

const level = (clientId: string) => `/clients/${clientId}/nutrition/level`;

interface TargetsBody {
  level: string;
  picks: { id: string; name: string; kcal: number }[];
}

describe("low-effort food logging API", () => {
  let keys: Awaited<ReturnType<typeof testKeys>>;

  beforeAll(async () => {
    keys = await testKeys();
  });

  async function setup() {
    const memory = memoryStore([
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_B, clientId: CLIENT_1, status: "ended" },
    ]);
    memory.users.set(COACH_A, {
      id: COACH_A,
      displayName: "Coach A",
      unitPreference: "kg",
      isCoach: true,
    });
    memory.users.set(COACH_B, {
      id: COACH_B,
      displayName: "Coach B",
      unitPreference: "kg",
      isCoach: true,
    });
    memory.users.set(CLIENT_1, {
      id: CLIENT_1,
      displayName: "Client One",
      unitPreference: "kg",
      isCoach: false,
    });
    memory.users.set(CLIENT_2, {
      id: CLIENT_2,
      displayName: "Client Two",
      unitPreference: "kg",
      isCoach: false,
    });
    memory.users.set(SOLO, {
      id: SOLO,
      displayName: "Solo",
      unitPreference: "kg",
      isCoach: true,
      selfCoached: true,
    });
    const app = createApp({
      services: noServices,
      webOrigins: [],
      auth: { verifyToken: keys.verifyToken, store: memory.store },
    });
    const tokens = {
      coachA: await keys.sign(COACH_A),
      coachB: await keys.sign(COACH_B),
      client1: await keys.sign(CLIENT_1),
      client2: await keys.sign(CLIENT_2),
      solo: await keys.sign(SOLO),
    };
    const call = (method: string, path: string, token: string | null, body?: unknown) =>
      app.request(path, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const targets = async (token: string, clientId = CLIENT_1) =>
      (await (
        await call("GET", `/clients/${clientId}/nutrition/targets?date=${DATE}`, token)
      ).json()) as TargetsBody;
    return { ...memory, call, targets, tokens };
  }

  it("lets only the active coach (or a solo client) set the tracking level", async () => {
    const { call, targets, tokens } = await setup();

    expect((await targets(tokens.client1)).level).toBe("calories_protein");
    expect((await call("PUT", level(CLIENT_1), null, { level: "portions" })).status).toBe(401);
    expect((await call("PUT", level(CLIENT_1), tokens.coachB, { level: "portions" })).status).toBe(
      403,
    );
    expect((await call("PUT", level(CLIENT_1), tokens.client1, { level: "portions" })).status).toBe(
      403,
    );
    expect((await call("PUT", level(CLIENT_1), tokens.client2, { level: "full" })).status).toBe(
      403,
    );
    expect((await call("PUT", level(CLIENT_1), tokens.coachA, { level: "lots" })).status).toBe(422);

    const res = await call("PUT", level(CLIENT_1), tokens.coachA, { level: "check_in" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ level: "check_in" });
    expect((await targets(tokens.client1)).level).toBe("check_in");
    expect((await targets(tokens.coachA)).level).toBe("check_in");

    // Solo mode: the client sets their own.
    expect((await call("PUT", level(SOLO), tokens.solo, { level: "full" })).status).toBe(200);
    expect((await targets(tokens.solo, SOLO)).level).toBe("full");
  });

  it("lets the active coach add and remove meal picks that the client sees", async () => {
    const { call, targets, tokens } = await setup();
    const picks = `/clients/${CLIENT_1}/nutrition/picks`;

    expect((await call("POST", picks, null, PICK)).status).toBe(401);
    expect((await call("POST", picks, tokens.coachB, PICK)).status).toBe(403);
    expect((await call("POST", picks, tokens.client1, PICK)).status).toBe(403);
    expect((await call("POST", picks, tokens.coachA, { ...PICK, name: " " })).status).toBe(422);
    expect((await call("POST", picks, tokens.coachA, { ...PICK, kcal: 1.5 })).status).toBe(422);

    const res = await call("POST", picks, tokens.coachA, PICK);
    expect(res.status).toBe(201);
    const pick = (await res.json()) as { id: string };
    expect((await targets(tokens.client1)).picks).toEqual([{ id: pick.id, ...PICK }]);

    expect((await call("DELETE", `${picks}/${pick.id}`, tokens.client1)).status).toBe(403);
    expect((await call("DELETE", `${picks}/${pick.id}`, tokens.coachB)).status).toBe(403);
    expect((await call("DELETE", `${picks}/${pick.id}`, tokens.coachA)).status).toBe(204);
    expect((await call("DELETE", `${picks}/${pick.id}`, tokens.coachA)).status).toBe(404);
    expect((await targets(tokens.client1)).picks).toEqual([]);
  });

  it("caps meal picks per client", async () => {
    const { call, tokens } = await setup();
    const picks = `/clients/${CLIENT_1}/nutrition/picks`;
    for (let i = 0; i < 20; i++) {
      expect(
        (await call("POST", picks, tokens.coachA, { ...PICK, name: `Meal ${i}` })).status,
      ).toBe(201);
    }
    expect((await call("POST", picks, tokens.coachA, PICK)).status).toBe(409);
  });

  it("serves recent named food only to the client", async () => {
    const { call, tokens } = await setup();
    await call("POST", "/sync", tokens.client1, {
      records: [
        {
          kind: "foodEntry",
          id: "0193a8f0-1111-7000-8000-000000000001",
          localDate: "2026-12-11",
          name: "Oats",
          kcal: 300,
          proteinG: 10,
          carbsG: 50,
          fatG: 6,
          updatedAt: "2026-12-11T00:00:00.000Z",
          deletedAt: null,
        },
        {
          kind: "foodEntry",
          id: "0193a8f0-1111-7000-8000-000000000002",
          localDate: "2026-12-11",
          name: null,
          kcal: 200,
          proteinG: 0,
          carbsG: 0,
          fatG: 0,
          updatedAt: "2026-12-11T00:00:00.000Z",
          deletedAt: null,
        },
        {
          kind: "foodEntry",
          id: "0193a8f0-1111-7000-8000-000000000003",
          localDate: "2026-11-01",
          name: "Too old",
          kcal: 200,
          proteinG: 0,
          carbsG: 0,
          fatG: 0,
          updatedAt: "2026-11-01T00:00:00.000Z",
          deletedAt: null,
        },
      ],
    });
    const recent = `/clients/${CLIENT_1}/nutrition/recent?to=${DATE}`;
    expect((await call("GET", recent, null)).status).toBe(401);
    expect((await call("GET", recent, tokens.coachA)).status).toBe(403);
    expect((await call("GET", recent, tokens.client2)).status).toBe(403);
    const res = await call("GET", recent, tokens.client1);
    expect(res.status).toBe(200);
    const { entries } = (await res.json()) as { entries: { name: string; loggedAt: string }[] };
    expect(entries.map((entry) => entry.name)).toEqual(["Oats"]);
    expect(Number.isNaN(Date.parse(entries[0]!.loggedAt))).toBe(false);
  });

  it("syncs check-ins idempotently and shows them to the client and active coach only", async () => {
    const { call, tokens, checkIns } = await setup();
    const sync = (token: string, records: unknown[]) => call("POST", "/sync", token, { records });

    expect((await (await sync(tokens.client1, [checkIn()])).json()) as unknown).toEqual({
      results: [{ kind: "nutritionCheckIn", id: CHECK_IN_ID, status: "applied" }],
    });
    // A replay changes nothing.
    const before = structuredClone([...checkIns.entries()]);
    expect((await (await sync(tokens.client1, [checkIn()])).json()) as unknown).toEqual({
      results: [{ kind: "nutritionCheckIn", id: CHECK_IN_ID, status: "stale" }],
    });
    expect([...checkIns.entries()]).toEqual(before);
    // Another user can't take over the id.
    expect((await (await sync(tokens.client2, [checkIn()])).json()) as unknown).toEqual({
      results: [{ kind: "nutritionCheckIn", id: CHECK_IN_ID, status: "forbidden" }],
    });
    expect(checkIns.get(CHECK_IN_ID)?.clientId).toBe(CLIENT_1);
    // A second device's check-in for the same day: the newer one counts.
    await sync(tokens.client1, [
      checkIn({ id: CHECK_IN_ID_2, result: "over", updatedAt: "2026-12-12T11:00:00.000Z" }),
    ]);
    expect((await sync(tokens.client1, [checkIn({ result: "nope" })])).status).toBe(422);

    const list = `/clients/${CLIENT_1}/nutrition/check-ins?from=2026-12-06&to=${DATE}`;
    expect((await call("GET", list, null)).status).toBe(401);
    expect((await call("GET", list, tokens.coachB)).status).toBe(403);
    expect((await call("GET", list, tokens.client2)).status).toBe(403);
    for (const token of [tokens.client1, tokens.coachA]) {
      const res = await call("GET", list, token);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { checkIns: { id: string; result: string }[] };
      expect(body.checkIns).toMatchObject([{ id: CHECK_IN_ID_2, result: "over" }]);
    }
    expect(
      (
        await call(
          "GET",
          `/clients/${CLIENT_1}/nutrition/check-ins?from=${DATE}&to=2026-12-01`,
          tokens.client1,
        )
      ).status,
    ).toBe(422);
  });

  it("counts an answered check-in as a food-logging day for the coach", async () => {
    const { call, tokens } = await setup();
    await call("POST", "/sync", tokens.client1, { records: [checkIn()] });
    const digest = (await (
      await call("GET", `/clients/${CLIENT_1}/digest?week=${DATE}&date=${DATE}`, tokens.coachA)
    ).json()) as { foodLogDays: number };
    expect(digest.foodLogDays).toBe(1);
  });
});
