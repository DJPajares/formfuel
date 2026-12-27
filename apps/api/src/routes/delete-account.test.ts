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

// DELETE /me: only ever the caller's account (PRD §3.6), and never someone else's history (PRD §5).

const NOW = new Date("2026-12-22T02:00:00.000Z");
const LOGGED = "0193a8f0-0000-7000-8000-0000000000e1";
const UNUSED = "0193a8f0-0000-7000-8000-0000000000e2";
const SESSION = "0193a8f0-0000-7000-8000-0000000000f1";

const exercise = (id: string, name: string) => ({
  id,
  name,
  primaryMuscles: ["quads"],
  secondaryMuscles: [],
  equipment: "barbell",
  imagePath: null,
  videoUrl: "https://example.com/demo",
  animationClip: null,
  defaultCues: ["Brace"],
  ownerCoachId: COACH_A,
});

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore(
    [
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_B, clientId: CLIENT_2, status: "active" },
    ],
    [exercise(LOGGED, "Pause squat"), exercise(UNUSED, "Box squat")],
    [
      { id: SESSION, clientId: CLIENT_1, localDate: "2026-12-20", completedAt: NOW.toISOString() },
      { clientId: CLIENT_2, localDate: "2026-12-20", completedAt: NOW.toISOString() },
    ],
  );
  for (const [id, displayName] of [
    [COACH_A, "Ana"],
    [COACH_B, "Ben"],
    [CLIENT_1, "Cam"],
    [CLIENT_2, "Dee"],
  ] as const) {
    await mem.store.ensureUser(id, { displayName });
  }
  await mem.store.updateUser(COACH_A, { isCoach: true });
  await mem.store.updateUser(COACH_B, { isCoach: true });
  const app = createApp({
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => NOW,
  });
  const send = async (method: string, path: string, as: string | null, body?: unknown) =>
    app.request(path, {
      method,
      headers: {
        ...(as && { Authorization: `Bearer ${await keys.sign(as)}` }),
        "Content-Type": "application/json",
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  return { mem, send };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("DELETE /me", () => {
  it("needs a signed-in user", async () => {
    expect((await s.send("DELETE", "/me", null)).status).toBe(401);
    expect(s.mem.users.size).toBe(4);
  });

  it("deletes only the caller, and their coach loses access", async () => {
    expect((await s.send("DELETE", "/me", CLIENT_1)).status).toBe(204);
    expect([...s.mem.users.keys()].toSorted()).toEqual([CLIENT_2, COACH_A, COACH_B].toSorted());
    expect(s.mem.sessions.map((x) => x.clientId)).toEqual([CLIENT_2]);
    const read = await s.send("GET", `/clients/${CLIENT_1}/nutrition?date=2026-12-20`, COACH_A);
    expect([403, 404]).toContain(read.status);
  });

  it("starts empty when the same person signs in again", async () => {
    await s.send("DELETE", "/me", COACH_A);
    const me = (await (await s.send("GET", "/me", COACH_A)).json()) as { isCoach: boolean };
    expect(me.isCoach).toBe(false);
  });

  it("keeps a client's logs when their coach leaves, and hides the coach's exercises", async () => {
    const set = {
      kind: "loggedSet",
      id: "0193a8f0-0000-7000-8000-0000000000d1",
      sessionId: SESSION,
      exerciseId: LOGGED,
    };
    s.mem.loggedSets.set(set.id, set as never);

    expect((await s.send("DELETE", "/me", COACH_A)).status).toBe(204);

    expect(s.mem.sessions.some((x) => x.id === SESSION)).toBe(true);
    expect(s.mem.loggedSets.has(set.id)).toBe(true);
    expect(s.mem.exercises.get(LOGGED)).toMatchObject({
      name: "Pause squat",
      ownerCoachId: null,
      defaultCues: [],
      videoUrl: null,
    });
    expect(s.mem.exercises.has(UNUSED)).toBe(false);
    const library = await (await s.send("GET", "/exercises", COACH_B)).json();
    expect(JSON.stringify(library)).not.toContain("Pause squat");
  });
});
