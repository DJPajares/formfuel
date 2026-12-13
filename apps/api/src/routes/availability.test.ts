import { GYM_LIMITS } from "@formfuel/shared";
import { beforeAll, describe, expect, it } from "vitest";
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

// Exercise availability by gym: a person names their gyms (/me/gyms), the client writes each
// exercise's gyms through /sync; they and their active coach read both.

const EX_HACK = "0193a8f0-0000-7000-8000-000000000301";
const EX_PRESS = "0193a8f0-0000-7000-8000-000000000302";
const EX_A_CUSTOM = "0193a8f0-0000-7000-8000-000000000303";
const EX_STRANGER = "0193a8f0-0000-7000-8000-000000000304";
const EX_MISSING = "0193a8f0-0000-7000-8000-000000000399";
const COACH_OTHER = "0193a8f0-0000-7000-8000-00000000000d";
const COACH_ENDED = "0193a8f0-0000-7000-8000-00000000000e";
const SESSION_ID = "0193a8f0-4444-7000-8000-000000000001";

const exercise = (id: string, name: string, ownerCoachId: string | null): MemoryExercise => ({
  id,
  name,
  primaryMuscles: ["quads"],
  secondaryMuscles: [],
  equipment: "machine",
  imagePath: null,
  videoUrl: null,
  animationClip: null,
  defaultCues: [],
  ownerCoachId,
});

const availability = (
  id: string,
  gymIds: string[],
  notGymIds: string[] = [],
  updatedAt = "2026-12-08T10:00:00.000Z",
) => ({ kind: "exerciseAvailability", id, gymIds, notGymIds, updatedAt });

const status = async (res: Response) =>
  ((await res.json()) as { results: { status: string }[] }).results[0]?.status;

interface ListBody {
  gyms: { id: string; name: string }[];
  exercises: { exerciseId: string; name: string; gymIds: string[]; notGymIds: string[] }[];
}

describe("exercise availability API", () => {
  let keys: Awaited<ReturnType<typeof testKeys>>;

  beforeAll(async () => {
    keys = await testKeys();
  });

  async function setup() {
    const memory = memoryStore(
      [
        { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
        { coachId: COACH_B, clientId: CLIENT_1, status: "invited" },
        { coachId: COACH_ENDED, clientId: CLIENT_1, status: "ended" },
        { coachId: COACH_OTHER, clientId: CLIENT_2, status: "active" },
      ],
      [
        exercise(EX_HACK, "Hack Squat", null),
        exercise(EX_PRESS, "Leg Press", null),
        exercise(EX_A_CUSTOM, "Coach A Sled", COACH_A),
        exercise(EX_STRANGER, "Coach Other Secret", COACH_OTHER),
      ],
      [{ id: SESSION_ID, clientId: CLIENT_1, localDate: "2026-12-07" }],
    );
    const app = createApp({
      webOrigins: [],
      auth: { verifyToken: keys.verifyToken, store: memory.store },
    });
    const tokens = {
      coachA: await keys.sign(COACH_A),
      coachB: await keys.sign(COACH_B),
      coachOther: await keys.sign(COACH_OTHER),
      coachEnded: await keys.sign(COACH_ENDED),
      client1: await keys.sign(CLIENT_1),
      client2: await keys.sign(CLIENT_2),
    };
    const sync = (token: string, records: unknown[]) =>
      app.request("/sync", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ records }),
      });
    const list = (token: string | null, clientId = CLIENT_1) =>
      app.request(
        `/clients/${clientId}/exercise-availability`,
        token ? { headers: { Authorization: `Bearer ${token}` } } : {},
      );
    const gymCall = (token: string, method: string, path = "", body?: unknown) =>
      app.request(`/me/gyms${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const addGym = async (token: string, name: string) =>
      (await (await gymCall(token, "POST", "", { name })).json()) as { id: string; name: string };
    return { ...memory, tokens, sync, list, gymCall, addGym };
  }

  it("lets only the client and their active coach read it", async () => {
    const { list, tokens } = await setup();
    expect((await list(null)).status).toBe(401);
    expect((await list(tokens.client1)).status).toBe(200);
    expect((await list(tokens.coachA)).status).toBe(200);
    expect((await list(tokens.coachB)).status).toBe(403);
    expect((await list(tokens.coachOther)).status).toBe(403);
    expect((await list(tokens.coachEnded)).status).toBe(403);
    expect((await list(tokens.client2)).status).toBe(403);
  });

  it("stores the caller's own gyms per exercise, and the coach reads them", async () => {
    const { sync, list, tokens, addGym } = await setup();
    const lp = await addGym(tokens.client1, "  Labrador   Park ");
    const home = await addGym(tokens.client1, "Home");
    expect(lp.name).toBe("Labrador Park");
    const res = await sync(tokens.client1, [availability(EX_HACK, [lp.id], [home.id])]);
    expect(await res.json()).toEqual({
      results: [{ kind: "exerciseAvailability", id: EX_HACK, status: "applied" }],
    });

    // Another client's record on the same exercise is their own and doesn't touch client 1's.
    const theirs = await addGym(tokens.client2, "Condo gym");
    await sync(tokens.client2, [availability(EX_HACK, [theirs.id])]);
    const body = (await (await list(tokens.coachA)).json()) as ListBody;
    expect(body.gyms).toEqual([lp, home]);
    expect(body.exercises).toEqual([
      {
        exerciseId: EX_HACK,
        name: "Hack Squat",
        primaryMuscles: ["quads"],
        gymIds: [lp.id],
        notGymIds: [home.id],
        updatedAt: "2026-12-08T10:00:00.000Z",
      },
    ]);
  });

  it("drops gym ids that aren't the client's, and skips deleted gyms on read", async () => {
    const { sync, list, tokens, addGym, gymCall } = await setup();
    const lp = await addGym(tokens.client1, "Labrador Park");
    const home = await addGym(tokens.client1, "Home");
    const theirs = await addGym(tokens.client2, "Condo gym");
    await sync(tokens.client1, [availability(EX_HACK, [lp.id, theirs.id], [home.id])]);
    expect((await gymCall(tokens.client1, "DELETE", `/${home.id}`)).status).toBe(204);
    const body = (await (await list(tokens.client1)).json()) as ListBody;
    expect(body.gyms).toEqual([lp]);
    expect(body.exercises[0]).toMatchObject({ gymIds: [lp.id], notGymIds: [] });
  });

  it("lists every exercise in the client's plans and logged history", async () => {
    const { list, tokens, loggedSets, plans, assignments } = await setup();
    plans.set("plan-copy", {
      ownerId: COACH_A,
      forClientId: CLIENT_1,
      detail: {
        days: [{ exercises: [{ exerciseId: EX_PRESS }] }],
      } as never,
    });
    // A plan assigned directly (no client copy) counts too.
    plans.set("plan-direct", {
      ownerId: COACH_A,
      detail: { days: [{ exercises: [{ exerciseId: EX_HACK }] }] } as never,
    });
    assignments.push({
      id: "assignment-1",
      planId: "plan-direct",
      clientId: CLIENT_1,
      startedAt: new Date(),
      endedAt: null,
    });
    loggedSets.set("set-1", {
      id: "set-1",
      sessionId: SESSION_ID,
      exerciseId: EX_A_CUSTOM,
      deletedAt: null,
    } as never);
    const body = (await (await list(tokens.client1)).json()) as ListBody;
    expect(body.exercises.map((e) => [e.name, e.gymIds])).toEqual([
      ["Coach A Sled", []],
      ["Hack Squat", []],
      ["Leg Press", []],
    ]);
  });

  it("keeps the latest change, replays as stale, and a clear syncs too", async () => {
    const { sync, list, tokens, addGym } = await setup();
    const lp = await addGym(tokens.client1, "Labrador Park");
    await sync(tokens.client1, [availability(EX_HACK, [lp.id], [], "2026-12-08T10:00:00Z")]);
    expect(
      await status(
        await sync(tokens.client1, [availability(EX_HACK, [lp.id], [], "2026-12-08T10:00:00Z")]),
      ),
    ).toBe("stale");
    expect(
      await status(
        await sync(tokens.client1, [availability(EX_HACK, [], [lp.id], "2026-12-08T09:00:00Z")]),
      ),
    ).toBe("stale");
    await sync(tokens.client1, [availability(EX_HACK, [], [], "2026-12-08T11:00:00Z")]);
    // Cleared: still listed (empty), so every device learns of the clear.
    const body = (await (await list(tokens.client1)).json()) as ListBody;
    expect(body.exercises.map((e) => [e.gymIds, e.notGymIds])).toEqual([[[], []]]);
  });

  it("answers a free-text record from an older build as stale", async () => {
    const { sync, tokens, availability: rows } = await setup();
    const res = await sync(tokens.client1, [
      {
        kind: "exerciseAvailability",
        id: EX_HACK,
        text: "Home",
        updatedAt: "2026-12-08T10:00:00Z",
      },
    ]);
    expect(((await res.json()) as { results: { status: string }[] }).results[0]?.status).toBe(
      "stale",
    );
    expect(rows.size).toBe(0);
  });

  it("refuses unknown exercises and other coaches' custom ones", async () => {
    const { sync, tokens } = await setup();
    const res = await sync(tokens.client1, [
      availability(EX_MISSING, []),
      availability(EX_STRANGER, []),
      availability(EX_A_CUSTOM, []),
    ]);
    expect(((await res.json()) as { results: { status: string }[] }).results).toEqual([
      { kind: "exerciseAvailability", id: EX_MISSING, status: "forbidden" },
      { kind: "exerciseAvailability", id: EX_STRANGER, status: "forbidden" },
      { kind: "exerciseAvailability", id: EX_A_CUSTOM, status: "applied" },
    ]);
  });
});

describe("gyms API", () => {
  let keys: Awaited<ReturnType<typeof testKeys>>;

  beforeAll(async () => {
    keys = await testKeys();
  });

  async function setup() {
    const memory = memoryStore([], []);
    const app = createApp({
      webOrigins: [],
      auth: { verifyToken: keys.verifyToken, store: memory.store },
    });
    const tokens = { client1: await keys.sign(CLIENT_1), client2: await keys.sign(CLIENT_2) };
    const call = (token: string | null, method: string, path = "", body?: unknown) =>
      app.request(`/me/gyms${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          "Content-Type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    return { ...memory, tokens, call };
  }

  it("needs a signed-in user", async () => {
    const { call } = await setup();
    expect((await call(null, "POST", "", { name: "Home" })).status).toBe(401);
  });

  it("adds, renames and removes the caller's own gyms", async () => {
    const { call, tokens, gyms } = await setup();
    const created = await call(tokens.client1, "POST", "", { name: "Home" });
    expect(created.status).toBe(201);
    const gym = (await created.json()) as { id: string; name: string };
    const renamed = await call(tokens.client1, "PATCH", `/${gym.id}`, { name: "Home gym" });
    expect(await renamed.json()).toEqual({ id: gym.id, name: "Home gym" });
    expect((await call(tokens.client1, "DELETE", `/${gym.id}`)).status).toBe(204);
    expect(gyms).toHaveLength(0);
  });

  it("never lets one person rename or remove another's gym", async () => {
    const { call, tokens, gyms } = await setup();
    const gym = (await (await call(tokens.client1, "POST", "", { name: "Home" })).json()) as {
      id: string;
    };
    expect((await call(tokens.client2, "PATCH", `/${gym.id}`, { name: "Mine" })).status).toBe(404);
    expect((await call(tokens.client2, "DELETE", `/${gym.id}`)).status).toBe(404);
    expect(gyms[0]?.name).toBe("Home");
  });

  it("refuses a repeated name (any case), blank names and more than the limit", async () => {
    const { call, tokens } = await setup();
    await call(tokens.client1, "POST", "", { name: "Home" });
    const repeat = await call(tokens.client1, "POST", "", { name: "home" });
    expect(repeat.status).toBe(409);
    expect(((await repeat.json()) as { error: { code: string } }).error.code).toBe("gym_exists");
    // Another person can use the same name.
    expect((await call(tokens.client2, "POST", "", { name: "Home" })).status).toBe(201);
    expect((await call(tokens.client1, "POST", "", { name: "   " })).status).toBe(422);
    for (let i = 1; i < GYM_LIMITS.maxPerUser; i++) {
      await call(tokens.client1, "POST", "", { name: `Gym ${i}` });
    }
    const full = await call(tokens.client1, "POST", "", { name: "One more" });
    expect(((await full.json()) as { error: { code: string } }).error.code).toBe("too_many_gyms");
  });
});
