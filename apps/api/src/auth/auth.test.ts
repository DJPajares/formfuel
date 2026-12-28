import { describe, expect, it, vi } from "vitest";
import { createApp } from "../create-app";
import {
  CLIENT_1,
  CLIENT_2,
  COACH_A,
  COACH_B,
  memoryStore,
  testKeys,
  type Link,
  noServices,
} from "../test-support";
import {
  requireActiveCoachOf,
  requireClientAccess,
  requirePlanAuthority,
  requireSelf,
} from "./access";

async function setup(links: Link[] = []) {
  const logs: string[] = [];
  const record = (...args: unknown[]) => void logs.push(args.map(String).join(" "));
  vi.spyOn(console, "info").mockImplementation(record);
  vi.spyOn(console, "error").mockImplementation(record);
  vi.spyOn(console, "warn").mockImplementation(record);
  const keys = await testKeys();
  const mem = memoryStore(links);
  const app = createApp({
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
  });
  const get = (token?: string) =>
    app.request("/me", { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { app, keys, mem, get, logs };
}

async function patch(body: unknown) {
  const s = await setup();
  const res = await s.app.request("/me", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${await s.keys.sign(CLIENT_1)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return { res, ...s };
}

const user = (id: string, selfCoached = false) => ({
  id,
  displayName: "",
  unitPreference: "kg" as const,
  isCoach: true,
  selfCoached,
  trainingDaysPerWeek: null,
});
const status = (p: Promise<unknown>) =>
  p.then(
    () => 200,
    (err: { status?: number }) => err.status,
  );

describe("unauthenticated requests", () => {
  it("get 401 with WWW-Authenticate and the JSON error shape", async () => {
    const { get } = await setup();
    const res = await get();
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe("Bearer");
    expect(await res.json()).toEqual({
      error: { code: "unauthorized", message: "Sign in to continue." },
    });
  });

  it("reject a PATCH before reading the body", async () => {
    const { app, mem } = await setup();
    const res = await app.request("/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isCoach: true }),
    });
    expect(res.status).toBe(401);
    expect(mem.users.size).toBe(0);
  });

  it.each([
    ["a malformed token", async () => "not-a-jwt"],
    [
      "an expired token",
      async (k: Awaited<ReturnType<typeof testKeys>>) => k.sign(CLIENT_1, {}, "-1m"),
    ],
    [
      "an anon-role token",
      async (k: Awaited<ReturnType<typeof testKeys>>) => k.sign(CLIENT_1, { role: "anon" }),
    ],
    [
      "an anonymous user",
      async (k: Awaited<ReturnType<typeof testKeys>>) => k.sign(CLIENT_1, { is_anonymous: true }),
    ],
    ["a token from another key", async () => (await testKeys()).sign(CLIENT_1)],
  ])("get 401 for %s", async (_label, makeToken) => {
    const { get, keys, mem } = await setup();
    const res = await get(await makeToken(keys));
    expect(res.status).toBe(401);
    expect(mem.users.size).toBe(0);
  });
});

describe("CORS preflight", () => {
  it("answers without a token so the browser can send one", async () => {
    const keys = await testKeys();
    vi.spyOn(console, "info").mockImplementation(() => {});
    const app = createApp({
      services: noServices,
      webOrigins: ["http://localhost:3000"],
      auth: { verifyToken: keys.verifyToken, store: memoryStore().store },
    });
    const res = await app.request("/me", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "PATCH",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-headers")).toContain("authorization");
  });
});

describe("GET /me", () => {
  it("creates the user on first request, with the provider's name as the default", async () => {
    const { get, keys, mem } = await setup();
    const token = await keys.sign(CLIENT_1, { user_metadata: { full_name: "Ana Reyes" } });
    const res = await get(token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: CLIENT_1,
      displayName: "Ana Reyes",
      unitPreference: "kg",
      isCoach: false,
      selfCoached: false,
      hasActiveCoach: false,
      trainingWith: null,
      trainingDaysPerWeek: null,
    });
    expect(mem.users.size).toBe(1);
  });

  it("takes identity only from the token", async () => {
    const { app, keys } = await setup();
    const res = await app.request(`/me?id=${CLIENT_2}`, {
      headers: { Authorization: `Bearer ${await keys.sign(CLIENT_1)}`, "X-User-Id": CLIENT_2 },
    });
    expect(((await res.json()) as { id: string }).id).toBe(CLIENT_1);
  });

  it("reports an active coach", async () => {
    const { get, keys } = await setup([{ coachId: COACH_A, clientId: CLIENT_1, status: "active" }]);
    const body = (await (await get(await keys.sign(CLIENT_1))).json()) as {
      hasActiveCoach: boolean;
    };
    expect(body.hasActiveCoach).toBe(true);
  });

  it("never logs the token or the email", async () => {
    const { get, keys, logs } = await setup();
    const token = await keys.sign(CLIENT_1, { email: "ana@example.com" });
    await get(token);
    await get("bad-token");
    const all = logs.join("\n");
    expect(logs.length).toBeGreaterThan(0);
    expect(all).not.toContain(token);
    expect(all).not.toContain("bad-token");
    expect(all).not.toContain("ana@example.com");
  });
});

describe("PATCH /me", () => {
  it("sets units and coach capability", async () => {
    const { res } = await patch({ unitPreference: "lb", isCoach: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      unitPreference: "lb",
      isCoach: true,
    });
  });

  it("sets the display name, trimmed", async () => {
    const { res } = await patch({ displayName: "  Ana Reyes " });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ displayName: "Ana Reyes" });
  });

  it.each([
    ["a time zone (FormFuel stores none)", { timezone: "Asia/Manila" }],
    ["removing coach capability", { isCoach: false }],
    ["a blank name", { displayName: "   " }],
    ["a name over 80 characters", { displayName: "x".repeat(81) }],
    ["a name with a line break", { displayName: "Ana\nReyes" }],
    ["a name with a zero-width space", { displayName: "Ana\u200b" }],
    ["a field outside the allowed set", { locale: "fil" }],
    ["changing the id", { id: CLIENT_2 }],
  ])("rejects %s", async (_label, body) => {
    const { res } = await patch(body);
    expect(res.status).toBe(422);
  });
});

describe("access helpers", () => {
  const links: Link[] = [
    { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
    { coachId: COACH_B, clientId: CLIENT_2, status: "ended" },
    { coachId: COACH_A, clientId: CLIENT_2, status: "invited" },
  ];
  const { store, trainingWithIds } = memoryStore(links);
  it("lets a coach reach their active client", async () => {
    expect(await status(requireActiveCoachOf(store, user(COACH_A), CLIENT_1))).toBe(200);
    expect(await requireClientAccess(store, user(COACH_A), CLIENT_1)).toBe("coach");
  });

  it("denies coach B access to coach A's client", async () => {
    expect(await status(requireActiveCoachOf(store, user(COACH_B), CLIENT_1))).toBe(403);
    expect(await status(requireClientAccess(store, user(COACH_B), CLIENT_1))).toBe(403);
  });

  it("denies a coach once the relationship has ended", async () => {
    expect(await status(requireClientAccess(store, user(COACH_B), CLIENT_2))).toBe(403);
  });

  it("denies a coach whose invite isn't accepted yet", async () => {
    expect(await status(requireClientAccess(store, user(COACH_A), CLIENT_2))).toBe(403);
  });

  it("lets a client reach only their own data", async () => {
    expect(() => requireSelf(user(CLIENT_1), CLIENT_1)).not.toThrow();
    expect(() => requireSelf(user(CLIENT_1), CLIENT_2)).toThrow("access");
    expect(await requireClientAccess(store, user(CLIENT_1), CLIENT_1)).toBe("self");
    expect(await status(requireClientAccess(store, user(CLIENT_1), CLIENT_2))).toBe(403);
  });

  it("gives plan authority to the active coach, or to yourself while you train solo", async () => {
    const SOLO = COACH_B;
    for (const id of [SOLO, CLIENT_1]) {
      await store.ensureUser(id, { displayName: "" });
      await store.updateUser(id, { isCoach: true, selfCoached: true });
    }
    expect(await status(requirePlanAuthority(store, user(COACH_A), CLIENT_1))).toBe(200);
    expect(await status(requirePlanAuthority(store, user(COACH_A), CLIENT_2))).toBe(403);
    expect(await status(requirePlanAuthority(store, user(SOLO, true), SOLO))).toBe(200);
    expect(await status(requirePlanAuthority(store, user(SOLO), SOLO))).toBe(403);
    // With a coach, solo planning waits until the client picks their own plan to train with.
    expect(await status(requirePlanAuthority(store, user(CLIENT_1, true), CLIENT_1))).toBe(403);
    trainingWithIds.set(CLIENT_1, CLIENT_1);
    expect(await status(requirePlanAuthority(store, user(CLIENT_1, true), CLIENT_1))).toBe(200);
    // The coach still plans their own calendar for the client; they aren't told.
    expect(await status(requirePlanAuthority(store, user(COACH_A), CLIENT_1))).toBe(200);
    // Solo mode never reaches anyone else.
    expect(await status(requirePlanAuthority(store, user(SOLO, true), CLIENT_1))).toBe(403);
  });
});
