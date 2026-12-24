import { expect, it, vi } from "vitest";
import { createApp } from "../create-app";
import type { PushSender } from "../push";
import { CLIENT_1, COACH_A, COACH_B, memoryStore, testKeys } from "../test-support";

// PUT /me/push-devices, POST /me/push-devices/remove, and the alerts that a sync sends.

const TOKEN = "ExponentPushToken[abc_DEF-123]";
const START = new Date("2026-12-06T08:00:00.000Z");
const SESSION = "0193a8f0-0000-7000-8000-0000000000f1";

async function setup() {
  const keys = await testKeys();
  const { store } = memoryStore([
    { coachId: COACH_A, clientId: CLIENT_1, status: "active", createdAt: START },
    { coachId: COACH_B, clientId: CLIENT_1, status: "ended", createdAt: START },
  ]);
  const push = vi.fn<PushSender>(async () => []);
  const work: Promise<void>[] = [];
  const app = createApp({
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store },
    now: () => START,
    push,
    background: (job) => void work.push(job),
  });
  const call = async (as: string | null, method: string, path: string, body: unknown) =>
    app.request(path, {
      method,
      headers: {
        ...(as && { Authorization: `Bearer ${await keys.sign(as)}` }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  const add = (as: string | null, token = TOKEN) => call(as, "PUT", "/me/push-devices", { token });
  const remove = (as: string | null) =>
    call(as, "POST", "/me/push-devices/remove", { token: TOKEN });
  return { store, push, work, call, add, remove };
}

it("needs a signed-in user and a real token", async () => {
  const s = await setup();
  expect((await s.add(null)).status).toBe(401);
  expect((await s.remove(null)).status).toBe(401);
  expect((await s.add(COACH_A, "https://example.com")).status).toBe(422);
});

it("sends a phone's alerts only to who turned them on there last", async () => {
  const s = await setup();
  expect((await s.add(COACH_A)).status).toBe(204);
  // Someone else can't turn them off.
  expect((await s.remove(COACH_B)).status).toBe(204);
  expect(await s.store.listPushDevices(COACH_A)).toHaveLength(1);
  await s.add(COACH_B);
  expect(await s.store.listPushDevices(COACH_A)).toEqual([]);
  await s.remove(COACH_B);
  expect(await s.store.listPushDevices(COACH_B)).toEqual([]);
});

it("alerts a client's active coach when a finished workout syncs, and no one else", async () => {
  const s = await setup();
  await s.add(COACH_A);
  await s.add(COACH_B, "ExponentPushToken[other]");
  const record = {
    kind: "workoutSession",
    id: SESSION,
    localDate: "2026-12-06",
    assignmentId: null,
    planDayId: null,
    planDayTitle: "Push day",
    startedAt: START.toISOString(),
    completedAt: null as string | null,
    updatedAt: START.toISOString(),
    deletedAt: null,
  };
  const sync = async (change: Partial<typeof record>) => {
    const res = await s.call(CLIENT_1, "POST", "/sync", { records: [{ ...record, ...change }] });
    expect(await res.json()).toMatchObject({ results: [{ status: "applied" }] });
    await Promise.all(s.work);
  };
  await sync({});
  expect(s.push).not.toHaveBeenCalled();
  const done = new Date(START.getTime() + 60_000).toISOString();
  await sync({ completedAt: done, updatedAt: done });
  expect(s.push.mock.calls.flatMap(([messages]) => messages.map((m) => m.to))).toEqual([TOKEN]);
});
