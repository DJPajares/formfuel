import { uuidv7 } from "@formfuel/shared";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../create-app";
import { useTestApp } from "../test-database";
import { noServices, testKeys } from "../test-support";
import {
  requireActiveCoachOf,
  requireClientAccess,
  requirePlanAuthority,
  requireSelf,
} from "./access";

const { link, models, person, request, services, sign } = useTestApp();
const { users } = services;

const me = (token?: string) =>
  request("/me", { headers: token ? { Authorization: `Bearer ${token}` } : {} });

/** What the API logs from here on. */
function recordLogs() {
  const logs: string[] = [];
  const record = (...args: unknown[]) => void logs.push(args.map(String).join(" "));
  vi.spyOn(console, "info").mockImplementation(record);
  vi.spyOn(console, "error").mockImplementation(record);
  vi.spyOn(console, "warn").mockImplementation(record);
  return logs;
}

const patch = async (body: unknown) => (await person()).call("PATCH", "/me", body);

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
    const res = await me();
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe("Bearer");
    expect(await res.json()).toEqual({
      error: { code: "unauthorized", message: "Sign in to continue." },
    });
  });

  it("reject a PATCH before reading the body", async () => {
    const res = await request("/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "not JSON",
    });
    expect(res.status).toBe(401);
  });

  it.each([
    ["a malformed token", async () => "not-a-jwt"],
    ["an expired token", (id: string) => sign(id, {}, "-1m")],
    ["an anon-role token", (id: string) => sign(id, { role: "anon" })],
    ["an anonymous user", (id: string) => sign(id, { is_anonymous: true })],
    ["a token from another key", async (id: string) => (await testKeys()).sign(id)],
  ])("get 401 for %s, and no user row", async (_label, makeToken) => {
    const id = uuidv7();
    expect((await me(await makeToken(id))).status).toBe(401);
    expect(await models.User.first({ id })).toBeNull();
  });
});

describe("CORS preflight", () => {
  it("answers without a token so the browser can send one", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const app = createApp({
      services: noServices,
      webOrigins: ["http://localhost:3000"],
      verifyToken: () => Promise.reject(new Error("unused")),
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
    const id = uuidv7();
    const token = await sign(id, { user_metadata: { full_name: "Ana Reyes" } });
    // Two at once, as an app that has just signed up sends: one row, and both are answered.
    const responses = await Promise.all([me(token), me(token)]);
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        id,
        displayName: "Ana Reyes",
        unitPreference: "kg",
        isCoach: false,
        selfCoached: false,
        hasActiveCoach: false,
        trainingWith: null,
        trainingDaysPerWeek: null,
      });
    }
  });

  it("takes identity only from the token", async () => {
    const [id, other] = [uuidv7(), uuidv7()];
    const res = await request(`/me?id=${other}`, {
      headers: { Authorization: `Bearer ${await sign(id)}`, "X-User-Id": other },
    });
    expect(((await res.json()) as { id: string }).id).toBe(id);
  });

  it("reports an active coach", async () => {
    const [coach, client] = [await person({ isCoach: true }), await person()];
    await link(coach, client, "active");
    expect(await (await client.call("GET", "/me")).json()).toMatchObject({
      hasActiveCoach: true,
      trainingWith: coach.id,
    });
  });

  it("never logs the token or the email", async () => {
    const logs = recordLogs();
    const token = await sign(uuidv7(), { email: "ana@example.com" });
    await me(token);
    await me("bad-token");
    const all = logs.join("\n");
    expect(logs.length).toBeGreaterThan(0);
    expect(all).not.toContain(token);
    expect(all).not.toContain("bad-token");
    expect(all).not.toContain("ana@example.com");
  });
});

describe("PATCH /me", () => {
  it("sets units", async () => {
    const res = await patch({ unitPreference: "lb" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ unitPreference: "lb", isCoach: false });
  });

  it("changes only what it is given", async () => {
    const { call } = await person({ displayName: "Ana" });
    await call("PATCH", "/me", { unitPreference: "lb" });
    expect(await (await call("PATCH", "/me", {})).json()).toMatchObject({
      displayName: "Ana",
      unitPreference: "lb",
      isCoach: false,
    });
  });

  it("sets the display name, trimmed", async () => {
    const res = await patch({ displayName: "  Ana Reyes " });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ displayName: "Ana Reyes" });
  });

  it.each([
    ["a time zone (FormFuel stores none)", { timezone: "Asia/Manila" }],
    ["becoming a coach", { isCoach: true }],
    ["removing coach capability", { isCoach: false }],
    ["choosing a plan", { coachPlan: "pro" }],
    ["a blank name", { displayName: "   " }],
    ["a name over 80 characters", { displayName: "x".repeat(81) }],
    ["a name with a line break", { displayName: "Ana\nReyes" }],
    ["a name with a zero-width space", { displayName: "Ana\u200b" }],
    ["a field outside the allowed set", { locale: "fil" }],
    ["changing the id", { id: uuidv7() }],
  ])("rejects %s", async (_label, body) => {
    const res = await patch(body);
    expect(res.status).toBe(422);
  });
});

describe("access helpers", () => {
  let [coachA, coachB, client1, client2] = ["", "", "", ""];
  beforeAll(async () => {
    const [a, b] = [await person({ isCoach: true }), await person({ isCoach: true })];
    const [one, two] = [await person(), await person()];
    await link(a, one, "active");
    await link(b, two, "ended");
    await link(a, two, "invited");
    [coachA, coachB, client1, client2] = [a.id, b.id, one.id, two.id];
  });

  it("lets a coach reach their active client", async () => {
    expect(await status(requireActiveCoachOf(users, user(coachA), client1))).toBe(200);
    expect(await requireClientAccess(users, user(coachA), client1)).toBe("coach");
  });

  it("denies coach B access to coach A's client", async () => {
    expect(await status(requireActiveCoachOf(users, user(coachB), client1))).toBe(403);
    expect(await status(requireClientAccess(users, user(coachB), client1))).toBe(403);
  });

  it("denies a coach once the relationship has ended", async () => {
    expect(await status(requireClientAccess(users, user(coachB), client2))).toBe(403);
  });

  it("denies a coach whose invite isn't accepted yet", async () => {
    expect(await status(requireClientAccess(users, user(coachA), client2))).toBe(403);
  });

  it("lets a client reach only their own data", async () => {
    expect(() => requireSelf(user(client1), client1)).not.toThrow();
    expect(() => requireSelf(user(client1), client2)).toThrow("access");
    expect(await requireClientAccess(users, user(client1), client1)).toBe("self");
    expect(await status(requireClientAccess(users, user(client1), client2))).toBe(403);
  });

  it("gives plan authority to the active coach, or to yourself while you train solo", async () => {
    const solo = coachB;
    for (const id of [solo, client1]) {
      await models.User.where({ id }).updateAndCount({ isCoach: true, selfCoached: true });
    }
    expect(await status(requirePlanAuthority(users, user(coachA), client1))).toBe(200);
    expect(await status(requirePlanAuthority(users, user(coachA), client2))).toBe(403);
    expect(await status(requirePlanAuthority(users, user(solo, true), solo))).toBe(200);
    expect(await status(requirePlanAuthority(users, user(solo), solo))).toBe(403);
    // With a coach, solo planning waits until the client picks their own plan to train with.
    expect(await status(requirePlanAuthority(users, user(client1, true), client1))).toBe(403);
    await models.User.where({ id: client1 }).updateAndCount({ trainingWithId: client1 });
    expect(await status(requirePlanAuthority(users, user(client1, true), client1))).toBe(200);
    // The coach still plans their own calendar for the client; they aren't told.
    expect(await status(requirePlanAuthority(users, user(coachA), client1))).toBe(200);
    // Solo mode never reaches anyone else.
    expect(await status(requirePlanAuthority(users, user(solo, true), client1))).toBe(403);
  });
});
