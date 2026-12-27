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

const ENTRY_ID = "0193a8f0-1111-7000-8000-000000000001";
const ENTRY_ID_2 = "0193a8f0-1111-7000-8000-000000000002";
interface Body {
  entries: unknown[];
  favorites: unknown[];
  results: { status: string }[];
}
const read = async (res: Response) => (await res.json()) as Body;

const COACH_INVITED = "0193a8f0-0000-7000-8000-00000000000c";
const COACH_OTHER = "0193a8f0-0000-7000-8000-00000000000d";
const FAV_ID = "0193a8f0-2222-7000-8000-000000000001";

function foodEntry(overrides: Record<string, unknown> = {}) {
  return {
    kind: "foodEntry",
    id: ENTRY_ID,
    localDate: "2026-11-30",
    name: "Oats",
    kcal: 389,
    proteinG: 16.9,
    carbsG: 66.3,
    fatG: 6.9,
    updatedAt: "2026-11-30T01:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

function favorite(overrides: Record<string, unknown> = {}) {
  return {
    kind: "favoriteMeal",
    id: FAV_ID,
    name: "Breakfast",
    kcal: 600,
    proteinG: 40,
    carbsG: 70,
    fatG: 15.5,
    updatedAt: "2026-11-30T01:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

const entriesPath = (clientId: string, from = "2026-11-29", to = "2026-11-30") =>
  `/clients/${clientId}/nutrition/entries?from=${from}&to=${to}`;

describe("food log and sync API", () => {
  let keys: Awaited<ReturnType<typeof testKeys>>;

  beforeAll(async () => {
    keys = await testKeys();
  });

  async function setup() {
    const memory = memoryStore([
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_B, clientId: CLIENT_1, status: "ended" },
      { coachId: COACH_INVITED, clientId: CLIENT_1, status: "invited" },
      { coachId: COACH_OTHER, clientId: CLIENT_2, status: "active" },
    ]);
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
      coachInvited: await keys.sign(COACH_INVITED),
      coachOther: await keys.sign(COACH_OTHER),
    };
    const sync = (token: string, records: unknown[]) =>
      app.request("/sync", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ records }),
      });
    const get = (token: string | null, path: string) =>
      app.request(path, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
    return { ...memory, app, tokens, sync, get };
  }

  it("requires sign-in for reads and sync", async () => {
    const { app, get } = await setup();
    expect((await get(null, entriesPath(CLIENT_1))).status).toBe(401);
    expect((await get(null, `/clients/${CLIENT_1}/nutrition/favorites`)).status).toBe(401);
    const res = await app.request("/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ records: [foodEntry()] }),
    });
    expect(res.status).toBe(401);
  });

  it("lets only the client and their active coach read entries; favorites are the client's own", async () => {
    const { get, tokens } = await setup();
    expect((await get(tokens.client1, entriesPath(CLIENT_1))).status).toBe(200);
    expect((await get(tokens.coachA, entriesPath(CLIENT_1))).status).toBe(200);
    expect((await get(tokens.coachB, entriesPath(CLIENT_1))).status).toBe(403);
    expect((await get(tokens.client2, entriesPath(CLIENT_1))).status).toBe(403);
    expect((await get(tokens.coachInvited, entriesPath(CLIENT_1))).status).toBe(403);
    expect((await get(tokens.coachOther, entriesPath(CLIENT_1))).status).toBe(403);

    const favorites = `/clients/${CLIENT_1}/nutrition/favorites`;
    expect((await get(tokens.client1, favorites)).status).toBe(200);
    expect((await get(tokens.coachA, favorites)).status).toBe(403);
    expect((await get(tokens.client2, favorites)).status).toBe(403);
    expect((await get(tokens.coachB, favorites)).status).toBe(403);
    expect((await get(tokens.coachOther, favorites)).status).toBe(403);
  });

  it("stores synced records for the caller only and lists them", async () => {
    const { sync, get, tokens, foodEntries } = await setup();
    const res = await sync(tokens.client1, [foodEntry(), favorite()]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      results: [
        { kind: "foodEntry", id: ENTRY_ID, status: "applied" },
        { kind: "favoriteMeal", id: FAV_ID, status: "applied" },
      ],
    });
    expect(foodEntries.get(ENTRY_ID)?.clientId).toBe(CLIENT_1);

    const list = await (await get(tokens.client1, entriesPath(CLIENT_1))).json();
    const { kind: _kind, ...expected } = foodEntry();
    expect(list).toEqual({ entries: [expected] });
    expect((await read(await get(tokens.client2, entriesPath(CLIENT_2)))).entries).toEqual([]);

    const favs = await read(await get(tokens.client1, `/clients/${CLIENT_1}/nutrition/favorites`));
    expect(favs.favorites).toHaveLength(1);
  });

  it("treats a replayed batch as a no-op", async () => {
    const { sync, tokens, foodEntries, favoriteMeals } = await setup();
    const batch = [foodEntry(), foodEntry({ id: ENTRY_ID_2, name: null }), favorite()];
    await sync(tokens.client1, batch);
    const before = structuredClone([...foodEntries.entries(), ...favoriteMeals.entries()]);

    const replay = await read(await sync(tokens.client1, batch));
    expect(replay.results.map((r) => r.status)).toEqual(["stale", "stale", "stale"]);
    expect([...foodEntries.entries(), ...favoriteMeals.entries()]).toEqual(before);
    expect(foodEntries.size).toBe(2);
  });

  it("keeps the latest updatedAt per record and soft-deletes", async () => {
    const { sync, get, tokens, foodEntries } = await setup();
    await sync(tokens.client1, [foodEntry({ updatedAt: "2026-11-30T02:00:00.000Z" })]);

    const older = await sync(tokens.client1, [
      foodEntry({ kcal: 1, updatedAt: "2026-11-30T01:59:59.000Z" }),
    ]);
    expect((await read(older)).results[0]?.status).toBe("stale");
    expect(foodEntries.get(ENTRY_ID)?.kcal).toBe(389);

    const edited = await sync(tokens.client1, [
      foodEntry({ kcal: 400, updatedAt: "2026-11-30T03:00:00.000Z" }),
    ]);
    expect((await read(edited)).results[0]?.status).toBe("applied");
    expect(foodEntries.get(ENTRY_ID)?.kcal).toBe(400);

    await sync(tokens.client1, [
      foodEntry({
        kcal: 400,
        updatedAt: "2026-11-30T04:00:00.000Z",
        deletedAt: "2026-11-30T04:00:00.000Z",
      }),
    ]);
    expect(foodEntries.get(ENTRY_ID)?.deletedAt).not.toBeNull();
    expect((await read(await get(tokens.client1, entriesPath(CLIENT_1)))).entries).toEqual([]);
  });

  it("refuses to overwrite a record that belongs to another user", async () => {
    const { sync, tokens, foodEntries, favoriteMeals } = await setup();
    await sync(tokens.client1, [foodEntry(), favorite()]);
    const res = await sync(tokens.client2, [
      foodEntry({ kcal: 1, updatedAt: "2026-12-01T00:00:00.000Z" }),
      favorite({ name: "Mine now", updatedAt: "2026-12-01T00:00:00.000Z" }),
    ]);
    expect((await read(res)).results.map((r) => r.status)).toEqual(["forbidden", "forbidden"]);
    expect(foodEntries.get(ENTRY_ID)).toMatchObject({ clientId: CLIENT_1, kcal: 389 });
    expect(favoriteMeals.get(FAV_ID)).toMatchObject({ clientId: CLIENT_1, name: "Breakfast" });
  });

  it("validates records, batch size and the read range", async () => {
    const { sync, get, tokens } = await setup();
    expect((await sync(tokens.client1, [])).status).toBe(422);
    expect((await sync(tokens.client1, [foodEntry({ kcal: 1.5 })])).status).toBe(422);
    expect((await sync(tokens.client1, [foodEntry({ clientId: CLIENT_2 })])).status).toBe(422);
    expect((await sync(tokens.client1, [favorite({ name: "  " })])).status).toBe(422);
    expect((await sync(tokens.client1, [foodEntry({ id: "not-a-uuid" })])).status).toBe(422);
    const tooMany = Array.from({ length: 101 }, () => foodEntry());
    expect((await sync(tokens.client1, tooMany)).status).toBe(422);

    expect(
      (await get(tokens.client1, entriesPath(CLIENT_1, "2026-11-30", "2026-11-29"))).status,
    ).toBe(422);
    expect(
      (await get(tokens.client1, entriesPath(CLIENT_1, "2026-10-01", "2026-11-30"))).status,
    ).toBe(422);
  });

  it("stores a blank entry name as no name", async () => {
    const { sync, tokens, foodEntries } = await setup();
    await sync(tokens.client1, [foodEntry({ name: "   " })]);
    expect(foodEntries.get(ENTRY_ID)?.name).toBeNull();
  });
});
