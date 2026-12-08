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

// "Available at" (where a client can do an exercise): the client writes it through /sync; they
// and their active coach read it.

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

const availability = (id: string, text: string, updatedAt = "2026-12-08T10:00:00.000Z") => ({
  kind: "exerciseAvailability",
  id,
  text,
  updatedAt,
});

interface ListBody {
  exercises: { exerciseId: string; name: string; text: string | null }[];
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
    return { ...memory, tokens, sync, list };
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

  it("stores the caller's own text per exercise, and the coach reads it", async () => {
    const { sync, list, tokens, availability: rows } = await setup();
    const res = await sync(tokens.client1, [availability(EX_HACK, "  AF Labrador Park ")]);
    expect(await res.json()).toEqual({
      results: [{ kind: "exerciseAvailability", id: EX_HACK, status: "applied" }],
    });
    expect(rows.get(`${CLIENT_1}:${EX_HACK}`)?.text).toBe("AF Labrador Park");

    // Another client's text on the same exercise is their own and doesn't touch client 1's.
    await sync(tokens.client2, [availability(EX_HACK, "Home gym")]);
    const body = (await (await list(tokens.coachA)).json()) as ListBody;
    expect(body.exercises).toEqual([
      {
        exerciseId: EX_HACK,
        name: "Hack Squat",
        primaryMuscles: ["quads"],
        text: "AF Labrador Park",
        updatedAt: "2026-12-08T10:00:00.000Z",
      },
    ]);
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
    expect(body.exercises.map((e) => [e.name, e.text])).toEqual([
      ["Coach A Sled", null],
      ["Hack Squat", null],
      ["Leg Press", null],
    ]);
  });

  it("keeps the latest change, replays as stale, and a clear syncs too", async () => {
    const { sync, list, tokens } = await setup();
    await sync(tokens.client1, [availability(EX_HACK, "Labrador Park", "2026-12-08T10:00:00Z")]);
    const replay = await sync(tokens.client1, [
      availability(EX_HACK, "Labrador Park", "2026-12-08T10:00:00Z"),
    ]);
    expect(((await replay.json()) as { results: { status: string }[] }).results[0]?.status).toBe(
      "stale",
    );
    const older = await sync(tokens.client1, [
      availability(EX_HACK, "Old", "2026-12-08T09:00:00Z"),
    ]);
    expect(((await older.json()) as { results: { status: string }[] }).results[0]?.status).toBe(
      "stale",
    );
    await sync(tokens.client1, [availability(EX_HACK, "", "2026-12-08T11:00:00Z")]);
    // Cleared: still listed (empty), so every device learns of the clear.
    expect(
      ((await (await list(tokens.client1)).json()) as ListBody).exercises.map((e) => e.text),
    ).toEqual([""]);
  });

  it("refuses unknown exercises and other coaches' custom ones", async () => {
    const { sync, tokens } = await setup();
    const res = await sync(tokens.client1, [
      availability(EX_MISSING, "Somewhere"),
      availability(EX_STRANGER, "Somewhere"),
      availability(EX_A_CUSTOM, "Coach A's studio"),
    ]);
    expect(((await res.json()) as { results: { status: string }[] }).results).toEqual([
      { kind: "exerciseAvailability", id: EX_MISSING, status: "forbidden" },
      { kind: "exerciseAvailability", id: EX_STRANGER, status: "forbidden" },
      { kind: "exerciseAvailability", id: EX_A_CUSTOM, status: "applied" },
    ]);
  });

  it("validates the text length", async () => {
    const { sync, tokens } = await setup();
    expect((await sync(tokens.client1, [availability(EX_HACK, "a".repeat(301))])).status).toBe(422);
  });
});
