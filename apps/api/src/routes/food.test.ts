import { uuidv7 } from "@formfuel/shared";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// The food log (PRD §12): entries, favorite meals and check-ins written through POST /sync, and
// who may read them.

const { link, models, person, signedOut } = useTestApp();
type Person = Awaited<ReturnType<typeof person>>;

const DATE = "2026-11-30";

const foodEntry = (overrides: Record<string, unknown> = {}) => ({
  kind: "foodEntry",
  id: uuidv7(),
  localDate: DATE,
  name: "Oats",
  kcal: 389,
  proteinG: 16.9,
  carbsG: 66.3,
  fatG: 6.9,
  updatedAt: "2026-11-30T01:00:00.000Z",
  deletedAt: null as string | null,
  ...overrides,
});
const favorite = (overrides: Record<string, unknown> = {}) => ({
  kind: "favoriteMeal",
  id: uuidv7(),
  name: "Breakfast",
  kcal: 600,
  proteinG: 40,
  carbsG: 70,
  fatG: 15.5,
  updatedAt: "2026-11-30T01:00:00.000Z",
  deletedAt: null,
  ...overrides,
});
const checkIn = (overrides: Record<string, unknown> = {}) => ({
  kind: "nutritionCheckIn",
  id: uuidv7(),
  localDate: DATE,
  result: "on_plan",
  proteinHit: true,
  updatedAt: "2026-11-30T10:00:00.000Z",
  deletedAt: null,
  ...overrides,
});
const withoutKind = ({ kind: _kind, ...record }: { kind: string }) => record;

const sync = (who: Person, ...records: unknown[]) => who.call("POST", "/sync", { records });
const statuses = async (who: Person, ...records: unknown[]) => {
  const res = await sync(who, ...records);
  expect(res.status).toBe(200);
  return ((await res.json()) as { results: { status: string }[] }).results.map((r) => r.status);
};

const nutrition = (client: Person, path: string) => `/clients/${client.id}/nutrition/${path}`;
const entriesPath = (client: Person, from = "2026-11-29", to = DATE) =>
  nutrition(client, `entries?from=${from}&to=${to}`);
const checkInsPath = (client: Person, from = "2026-11-24", to = DATE) =>
  nutrition(client, `check-ins?from=${from}&to=${to}`);
const recentPath = (client: Person) => nutrition(client, `recent?to=${DATE}`);
const favoritesPath = (client: Person) => nutrition(client, "favorites");
const read = async (who: Person, path: string) => {
  const res = await who.call("GET", path);
  expect(res.status).toBe(200);
  return res.json();
};

describe("who may read the food log", () => {
  it("needs a signed-in user", async () => {
    const client = await person();
    for (const path of [entriesPath, checkInsPath, recentPath, favoritesPath]) {
      expect((await signedOut("GET", path(client))).status).toBe(401);
    }
    expect((await signedOut("POST", "/sync", { records: [foodEntry()] })).status).toBe(401);
  });

  it("shows entries and check-ins to the client and their active coach only", async () => {
    const [client, other, coach, invited, ended, stranger] = await Promise.all([
      person(),
      person(),
      person({ isCoach: true }),
      person({ isCoach: true }),
      person({ isCoach: true }),
      person({ isCoach: true }),
    ]);
    await link(coach, client, "active");
    await link(invited, client, "invited");
    await link(ended, client, "ended");
    await link(stranger, other, "active");

    for (const path of [entriesPath(client), checkInsPath(client)]) {
      for (const who of [client, coach]) expect((await who.call("GET", path)).status).toBe(200);
      for (const who of [other, invited, ended, stranger]) {
        expect((await who.call("GET", path)).status).toBe(403);
      }
    }
    // Favorites and recent food only feed the client's own suggestions.
    for (const path of [favoritesPath(client), recentPath(client)]) {
      expect((await client.call("GET", path)).status).toBe(200);
      for (const who of [other, coach, invited, ended, stranger]) {
        expect((await who.call("GET", path)).status).toBe(403);
      }
    }
  });
});

describe("reading the food log", () => {
  it("lists what the caller synced, and nobody else's", async () => {
    const [client, other] = await Promise.all([person(), person()]);
    const [entry, meal, day] = [foodEntry(), favorite(), checkIn()];
    const res = await sync(client, entry, meal, day);
    expect(await res.json()).toEqual({
      results: [
        { kind: "foodEntry", id: entry.id, status: "applied" },
        { kind: "favoriteMeal", id: meal.id, status: "applied" },
        { kind: "nutritionCheckIn", id: day.id, status: "applied" },
      ],
    });
    expect(await read(client, entriesPath(client))).toEqual({ entries: [withoutKind(entry)] });
    expect(await read(client, favoritesPath(client))).toEqual({ favorites: [withoutKind(meal)] });
    expect(await read(client, checkInsPath(client))).toEqual({ checkIns: [withoutKind(day)] });

    expect(await read(other, entriesPath(other))).toEqual({ entries: [] });
    expect(await read(other, favoritesPath(other))).toEqual({ favorites: [] });
    expect(await read(other, checkInsPath(other))).toEqual({ checkIns: [] });
  });

  it("includes both ends of the range, oldest first, and favorites by name", async () => {
    const client = await person();
    const [before, first, last, after] = ["2026-11-28", "2026-11-29", DATE, "2026-12-01"].map(
      (localDate) => foodEntry({ localDate }),
    );
    await sync(client, after, last, first, before, favorite({ name: "Snack" }), favorite());
    const { entries } = (await read(client, entriesPath(client))) as { entries: { id: string }[] };
    expect(entries.map((entry) => entry.id)).toEqual([first!.id, last!.id]);
    const { favorites } = (await read(client, favoritesPath(client))) as {
      favorites: { name: string }[];
    };
    expect(favorites.map((meal) => meal.name)).toEqual(["Breakfast", "Snack"]);
  });

  it("refuses a range that is backwards or too long", async () => {
    const client = await person();
    for (const path of [entriesPath, checkInsPath]) {
      expect((await client.call("GET", path(client, DATE, "2026-11-29"))).status).toBe(422);
      expect((await client.call("GET", path(client, "2026-10-01", DATE))).status).toBe(422);
    }
  });

  it("gives the last four weeks' named food, newest first, with when it was logged", async () => {
    const client = await person();
    const loggedAt = Date.parse("2026-11-29T00:15:00.000Z");
    const oats = foodEntry({ id: uuidv7(loggedAt), localDate: "2026-11-29" });
    await sync(
      client,
      oats,
      foodEntry({ name: "Rice" }),
      foodEntry({ name: null }),
      foodEntry({ name: "Too old", localDate: "2026-11-02" }),
      foodEntry({ name: "Deleted", deletedAt: "2026-11-30T01:00:00.000Z" }),
    );
    const { entries } = (await read(client, recentPath(client))) as { entries: { name: string }[] };
    expect(entries.map((entry) => entry.name)).toEqual(["Rice", "Oats"]);
    expect(entries[1]).toEqual({
      name: "Oats",
      localDate: "2026-11-29",
      loggedAt: "2026-11-29T00:15:00.000Z",
      kcal: 389,
      proteinG: 16.9,
      carbsG: 66.3,
      fatG: 6.9,
    });
  });

  it("counts the newest check-in when two devices answered for the same day", async () => {
    const client = await person();
    const newer = checkIn({ result: "over", updatedAt: "2026-11-30T11:00:00.000Z" });
    await sync(client, newer, checkIn());
    expect(await read(client, checkInsPath(client))).toEqual({ checkIns: [withoutKind(newer)] });
  });

  it("counts a day once for the coach, by food or an answered check-in", async () => {
    const [client, coach] = await Promise.all([person(), person({ isCoach: true })]);
    await link(coach, client, "active");
    // The week of Monday 2026-11-30.
    await sync(
      client,
      foodEntry(),
      foodEntry(),
      checkIn(),
      checkIn({ localDate: "2026-12-01" }),
      foodEntry({ localDate: "2026-12-02" }),
      checkIn({ localDate: "2026-12-03", result: null }),
      foodEntry({ localDate: "2026-12-04", deletedAt: "2026-12-04T01:00:00.000Z" }),
      foodEntry({ localDate: "2026-11-29" }),
      foodEntry({ localDate: "2026-12-07" }),
    );
    const digest = await read(coach, `/clients/${client.id}/digest?week=2026-12-02`);
    expect(digest).toMatchObject({ foodLogDays: 3 });
    expect(await read(coach, "/coach/clients/activity?date=2026-12-02")).toMatchObject([
      { clientId: client.id, foodLogDays: 3 },
    ]);
  });
});

describe("syncing the food log", () => {
  const kinds = [
    ["food entry", foodEntry, (id: string) => models.FoodEntry.first({ id })],
    ["favorite meal", favorite, (id: string) => models.FavoriteMeal.first({ id })],
    ["check-in", checkIn, (id: string) => models.NutritionCheckIn.first({ id })],
  ] as const;

  it.each(kinds)("changes nothing when a %s is replayed or older", async (_kind, make, stored) => {
    const client = await person();
    const record = make({ updatedAt: "2026-11-30T12:00:00.000Z" });
    expect(await statuses(client, record)).toEqual(["applied"]);
    const before = await stored(record.id);
    expect(before).not.toBeNull();
    const older = { ...record, deletedAt: DATE + "T11:59:59Z", updatedAt: DATE + "T11:59:59Z" };
    expect(await statuses(client, record, older)).toEqual(["stale", "stale"]);
    expect(await stored(record.id)).toEqual(before);
  });

  it.each(kinds)("keeps a newer change to a %s, a delete too", async (_kind, make, stored) => {
    const client = await person();
    const record = make({ updatedAt: "2026-11-30T12:00:00.000Z" });
    const at = "2026-11-30T13:00:00.000Z";
    expect(await statuses(client, record, { ...record, deletedAt: at, updatedAt: at })).toEqual([
      "applied",
      "applied",
    ]);
    const row = await stored(record.id);
    expect(row?.deletedAt?.toISOString()).toBe(at);
    expect(row?.updatedAt.toISOString()).toBe(at);
    for (const path of [entriesPath, checkInsPath, favoritesPath]) {
      const [list] = Object.values((await read(client, path(client))) as Record<string, unknown[]>);
      expect(list).toEqual([]);
    }
  });

  it.each(kinds)("never lets another user take over a %s", async (_kind, make, stored) => {
    const [client, other] = await Promise.all([person(), person()]);
    const record = make();
    await sync(client, record);
    const before = await stored(record.id);
    expect(await statuses(other, { ...record, updatedAt: "2026-12-01T00:00:00.000Z" })).toEqual([
      "forbidden",
    ]);
    expect(await stored(record.id)).toEqual(before);
    expect(before?.clientId).toBe(client.id);
  });

  it.each(kinds)(
    "applies a new %s once when it arrives several times at once",
    async (_k, make) => {
      const client = await person();
      const record = make();
      const answers = await Promise.all(Array.from({ length: 5 }, () => statuses(client, record)));
      expect(answers.flat().toSorted()).toEqual(["applied", "stale", "stale", "stale", "stale"]);
    },
  );

  it("updates an entry's values, and stores a blank name as none", async () => {
    const client = await person();
    const entry = foodEntry();
    const edited = {
      ...entry,
      name: "   ",
      kcal: 400,
      proteinG: 20.04,
      localDate: "2026-11-29",
      updatedAt: "2026-11-30T03:00:00.000Z",
    };
    expect(await statuses(client, entry, edited)).toEqual(["applied", "applied"]);
    expect(await read(client, entriesPath(client))).toEqual({
      entries: [{ ...withoutKind(edited), name: null, proteinG: 20 }],
    });
  });

  it("refuses records that aren't valid, and batches that are empty or too large", async () => {
    const [client, other] = await Promise.all([person(), person()]);
    for (const records of [
      [],
      [foodEntry({ kcal: 1.5 })],
      [foodEntry({ clientId: other.id })],
      [foodEntry({ id: "not-a-uuid" })],
      [favorite({ name: "  " })],
      [checkIn({ result: "nope" })],
      Array.from({ length: 101 }, () => foodEntry()),
    ]) {
      expect((await sync(client, ...records)).status).toBe(422);
    }
    expect(await models.FoodEntry.where({ clientId: client.id }).all()).toEqual([]);
  });
});

const fuelMenuPath = (client: Person) => nutrition(client, "fuel-menu");
const fuelMenuItem = (overrides: Record<string, unknown> = {}) => ({
  kind: "fuelMenuItem",
  id: uuidv7(),
  slot: "lunch",
  dayType: "any",
  addedBy: "client",
  name: "Chicken Rice + Extra Breast",
  kcal: 600,
  proteinG: 48,
  carbsG: 65,
  fatG: 14,
  prepNote: "Skinless breast",
  recipeUrl: "https://example.com/chicken-rice",
  position: 0,
  updatedAt: "2026-12-31T08:00:00.000Z",
  deletedAt: null as string | null,
  ...overrides,
});

describe("fuel menu (PRD §12.4)", () => {
  it("allows only the client and their active coach to read, and only active coach or solo to add/delete via REST", async () => {
    const [client, other, coach, invited, ended, stranger] = await Promise.all([
      person(),
      person(),
      person({ isCoach: true }),
      person({ isCoach: true }),
      person({ isCoach: true }),
      person({ isCoach: true }),
    ]);
    await link(coach, client, "active");
    await link(invited, client, "invited");
    await link(ended, client, "ended");
    await link(stranger, other, "active");

    const input = {
      slot: "post_workout",
      dayType: "training",
      name: "Whey + Banana",
      kcal: 240,
      proteinG: 28,
      carbsG: 28,
      fatG: 2,
      prepNote: "Within 60 min of training",
    };

    expect((await signedOut("GET", fuelMenuPath(client))).status).toBe(401);
    expect((await signedOut("POST", fuelMenuPath(client), input)).status).toBe(401);
    for (const who of [client, coach]) {
      expect((await who.call("GET", fuelMenuPath(client))).status).toBe(200);
    }
    for (const who of [other, invited, ended, stranger]) {
      expect((await who.call("GET", fuelMenuPath(client))).status).toBe(403);
    }

    // Coached client (not solo) and unauthorized users cannot use coach REST write routes.
    for (const who of [client, other, invited, ended, stranger]) {
      expect((await who.call("POST", fuelMenuPath(client), input)).status).toBe(403);
    }
    const created = await coach.call("POST", fuelMenuPath(client), input);
    expect(created.status).toBe(201);
    const body = (await created.json()) as { id: string; addedBy: string };
    expect(body.addedBy).toBe("coach");

    const listed = (await read(client, fuelMenuPath(client))) as { items: { id: string }[] };
    expect(listed.items.map((item) => item.id)).toEqual([body.id]);

    const itemUrl = `${fuelMenuPath(client)}/${body.id}`;
    expect((await signedOut("DELETE", itemUrl)).status).toBe(401);
    for (const who of [client, other, invited, ended, stranger]) {
      expect((await who.call("DELETE", itemUrl)).status).toBe(403);
    }
    expect((await coach.call("DELETE", itemUrl)).status).toBe(204);
    expect(await read(client, fuelMenuPath(client))).toEqual({ items: [] });
  });

  it("syncs fuelMenuItem idempotently with last-write-wins and blocks cross-user hijack", async () => {
    const [client, other] = await Promise.all([person(), person()]);
    const item = fuelMenuItem();
    expect(await statuses(client, item)).toEqual(["applied"]);
    // Replaying the same record is a no-op.
    expect(await statuses(client, item)).toEqual(["stale"]);
    // Another user cannot take over the same id.
    expect(await statuses(other, { ...item, updatedAt: "2026-12-31T10:00:00.000Z" })).toEqual([
      "forbidden",
    ]);
    // Rejects unsafe recipeUrl schemes.
    expect((await sync(client, fuelMenuItem({ recipeUrl: "javascript:alert(1)" }))).status).toBe(
      422,
    );
  });
});
