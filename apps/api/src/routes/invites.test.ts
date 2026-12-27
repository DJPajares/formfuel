import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireActiveCoachOf } from "../auth/access";
import { createApp } from "../create-app";
import { hashInviteToken } from "../invite-token";
import { Prisma } from "@formfuel/db";
import { prismaRelationshipStore } from "../store";
import {
  CLIENT_1,
  CLIENT_2,
  COACH_A,
  COACH_B,
  memoryStore,
  testKeys,
  noServices,
} from "../test-support";

const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  const logs: string[] = [];
  const record = (...args: unknown[]) => void logs.push(args.map(String).join(" "));
  vi.spyOn(console, "info").mockImplementation(record);
  vi.spyOn(console, "error").mockImplementation(record);
  const keys = await testKeys();
  const mem = memoryStore();
  let clock = new Date("2026-11-29T10:00:00.000Z");
  const app = createApp({
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => clock,
  });

  const call = async (method: string, path: string, as?: string, body?: unknown) => {
    const headers: Record<string, string> = {};
    if (as) headers.Authorization = `Bearer ${await keys.sign(as)}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return app.request(path, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  };

  // Users exist once they've made a signed-in request; coaches have said "I'm a coach".
  const coach = async (id: string, displayName: string) => {
    await mem.store.ensureUser(id, { displayName });
    await mem.store.updateUser(id, { isCoach: true });
  };

  const invite = async (as: string, body: unknown = {}) => {
    const res = await call("POST", "/invites", as, body);
    return { res, body: (await res.json()) as { token: string; expiresAt: string } };
  };

  return {
    app,
    mem,
    logs,
    call,
    coach,
    invite,
    advance: (ms: number) => void (clock = new Date(clock.getTime() + ms)),
  };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
  await s.coach(COACH_A, "Coach Ana");
  await s.coach(COACH_B, "Coach Ben");
});

describe("POST /invites", () => {
  it("gives a coach a code that expires in 14 days, storing only its hash", async () => {
    const { res, body } = await s.invite(COACH_A, { clientName: "  Mika  " });
    expect(res.status).toBe(201);
    expect(body).toMatchObject({ clientName: "Mika", expiresAt: "2026-12-13T10:00:00.000Z" });
    expect(body.token).toMatch(/^[0-9A-HJKMNP-TV-Z]{10}$/);
    expect(s.mem.invites[0]?.tokenHash).toBe(hashInviteToken(body.token));
    expect(JSON.stringify(s.mem.invites)).not.toContain(body.token);
  });

  it("refuses anyone who isn't a coach", async () => {
    expect((await s.invite(CLIENT_1)).res.status).toBe(403);
    expect(s.mem.invites).toHaveLength(0);
  });

  it("needs a signed-in user", async () => {
    expect((await s.call("POST", "/invites", undefined, {})).status).toBe(401);
  });

  it("never logs the token", async () => {
    const { body } = await s.invite(COACH_A);
    await s.call("POST", "/invites/lookup", undefined, { token: body.token });
    await s.call("POST", "/invites/accept", CLIENT_1, { token: body.token });
    expect(s.logs.join("\n")).not.toContain(body.token);
  });
});

/** Connects `count` made-up clients to a coach. */
function connect(count: number, coachId: string) {
  for (let i = 0; i < count; i += 1) {
    const clientId = `0193a8f0-1000-7000-8000-${String(i).padStart(12, "0")}`;
    s.mem.links.push({ coachId, clientId, status: "active" });
  }
}
const planOf = async (as: string) => (await s.call("GET", "/me/coach-plan", as)).json();

describe("coach plans (PRD §14.3)", () => {
  it("starts on free and counts only the coach's own connected clients", async () => {
    connect(2, COACH_A);
    connect(1, COACH_B);
    s.mem.links.push({ coachId: COACH_A, clientId: CLIENT_1, status: "ended" });
    expect(await planOf(COACH_A)).toEqual({ plan: "free", clients: 2 });
  });

  it("stops new invites at the limit, and allows them again on a bigger plan", async () => {
    connect(3, COACH_A);
    const full = await s.invite(COACH_A);
    expect(full.res.status).toBe(409);
    expect(full.body).toMatchObject({ error: { code: "client_limit" } });
    expect(s.mem.invites).toHaveLength(0);

    s.mem.coachPlans.set(COACH_A, "pro");
    expect(await planOf(COACH_A)).toEqual({ plan: "pro", clients: 3 });
    expect((await s.invite(COACH_A)).res.status).toBe(201);
  });

  it("keeps every client over the limit, and honors invites already sent", async () => {
    const { token } = (await s.invite(COACH_A)).body;
    connect(4, COACH_A);
    expect((await s.call("POST", "/invites/accept", CLIENT_1, { token })).status).toBe(200);
    expect(await planOf(COACH_A)).toEqual({ plan: "free", clients: 5 });
  });

  it("is only for signed-in coaches, who can't change it themselves", async () => {
    expect((await s.call("GET", "/me/coach-plan")).status).toBe(401);
    expect((await s.call("GET", "/me/coach-plan", CLIENT_1)).status).toBe(403);
    expect((await s.call("PUT", "/me/coach-plan", COACH_A, { plan: "plus" })).status).toBe(404);
    expect((await s.call("PATCH", "/me", COACH_A, { coachPlan: "plus" })).status).toBe(422);
    expect(await planOf(COACH_A)).toEqual({ plan: "free", clients: 0 });
  });
});

describe("POST /invites/lookup", () => {
  it("shows who sent an open invite, without signing in or the coach's label", async () => {
    const { body } = await s.invite(COACH_A, { clientName: "Mika" });
    const res = await s.call("POST", "/invites/lookup", undefined, { token: body.token });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      coachName: "Coach Ana",
      coachProfile: null,
      expiresAt: "2026-12-13T10:00:00.000Z",
    });
  });

  it("gives the same 404 for an unknown, used or expired link", async () => {
    const unknown = await s.call("POST", "/invites/lookup", undefined, { token: "a".repeat(43) });
    expect(unknown.status).toBe(404);

    const used = (await s.invite(COACH_A)).body.token;
    await s.call("POST", "/invites/accept", CLIENT_1, { token: used });
    const usedRes = await s.call("POST", "/invites/lookup", undefined, { token: used });
    expect(usedRes.status).toBe(404);

    const expired = (await s.invite(COACH_A)).body.token;
    s.advance(14 * DAY);
    const expiredRes = await s.call("POST", "/invites/lookup", undefined, { token: expired });
    expect(expiredRes.status).toBe(404);
    expect(await expiredRes.json()).toEqual(await unknown.json());
  });

  it("still opens a link made before invites had codes", async () => {
    const token = "Ab3_-".repeat(8) + "xyz";
    await s.mem.store.createInvite({
      coachId: COACH_A,
      tokenHash: hashInviteToken(token),
      clientName: null,
      expiresAt: new Date("2026-12-01T10:00:00.000Z"),
    });
    expect((await s.call("POST", "/invites/lookup", undefined, { token })).status).toBe(200);
  });

  it("rejects a malformed token", async () => {
    expect((await s.call("POST", "/invites/lookup", undefined, { token: "x" })).status).toBe(422);
  });
});

describe("POST /invites/accept", () => {
  it("makes the inviting coach the client's active coach", async () => {
    const { body } = await s.invite(COACH_A, { clientName: "Mika" });
    const res = await s.call("POST", "/invites/accept", CLIENT_1, { token: body.token });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ coachName: "Coach Ana" });
    expect(await s.mem.store.isActiveCoachOf(COACH_A, CLIENT_1)).toBe(true);

    const clients = await s.call("GET", "/coach/clients", COACH_A);
    expect(await clients.json()).toEqual([
      { clientId: CLIENT_1, name: "Mika", since: "2026-11-29T10:00:00.000Z" },
    ]);
  });

  it("shows the name the client set over the coach's label, and later renames", async () => {
    const { body } = await s.invite(COACH_A, { clientName: "Mika" });
    await s.call("POST", "/invites/accept", CLIENT_1, { token: body.token });
    await s.call("PATCH", "/me", CLIENT_1, { displayName: "Mikaela Santos" });
    await s.call("PATCH", "/me", COACH_A, { displayName: "Ana Reyes" });

    const clients = await s.call("GET", "/coach/clients", COACH_A);
    expect(await clients.json()).toMatchObject([{ clientId: CLIENT_1, name: "Mikaela Santos" }]);
    const coach = await s.call("GET", "/me/coaches", CLIENT_1);
    expect(await coach.json()).toMatchObject({ coaches: [{ name: "Ana Reyes" }] });
  });

  it("works once", async () => {
    const { body } = await s.invite(COACH_A);
    await s.call("POST", "/invites/accept", CLIENT_1, { token: body.token });
    const again = await s.call("POST", "/invites/accept", CLIENT_2, { token: body.token });
    expect(again.status).toBe(404);
    expect(await s.mem.store.isActiveCoachOf(COACH_A, CLIENT_2)).toBe(false);
  });

  it("stops working after 14 days", async () => {
    const { body } = await s.invite(COACH_A);
    s.advance(14 * DAY - 1);
    expect((await s.call("POST", "/invites/lookup", undefined, { token: body.token })).status).toBe(
      200,
    );
    s.advance(1);
    const res = await s.call("POST", "/invites/accept", CLIENT_1, { token: body.token });
    expect(res.status).toBe(404);
    expect(await s.mem.store.hasActiveCoach(CLIENT_1)).toBe(false);
  });

  it("adds a second coach, training with them now unless the client keeps the current one", async () => {
    await s.call("POST", "/invites/accept", CLIENT_1, {
      token: (await s.invite(COACH_A)).body.token,
    });
    const keep = await s.call("POST", "/invites/accept", CLIENT_1, {
      token: (await s.invite(COACH_B)).body.token,
      trainNow: false,
    });
    expect(keep.status).toBe(200);
    expect(await s.mem.store.isActiveCoachOf(COACH_B, CLIENT_1)).toBe(true);
    expect(await s.mem.store.trainingWith(CLIENT_1)).toBe(COACH_A);
    // Ending and re-adding coach B, now training with them (the default).
    await s.call("DELETE", `/me/coaches/${COACH_B}`, CLIENT_1);
    await s.call("POST", "/invites/accept", CLIENT_1, {
      token: (await s.invite(COACH_B)).body.token,
    });
    expect(await s.mem.store.trainingWith(CLIENT_1)).toBe(COACH_B);
  });

  it("keeps a solo client solo when they start with a new coach later", async () => {
    await s.mem.store.ensureUser(CLIENT_1, { displayName: "Dana" });
    await s.mem.store.updateUser(CLIENT_1, { isCoach: true, selfCoached: true });
    expect(await s.mem.store.trainingWith(CLIENT_1)).toBe(CLIENT_1);
    const res = await s.call("POST", "/invites/accept", CLIENT_1, {
      token: (await s.invite(COACH_A)).body.token,
      trainNow: false,
    });
    expect(res.status).toBe(200);
    expect(await s.mem.store.trainingWith(CLIENT_1)).toBe(CLIENT_1);
  });

  it("refuses a coach who already coaches the client, and leaves the link usable", async () => {
    await s.call("POST", "/invites/accept", CLIENT_1, {
      token: (await s.invite(COACH_A)).body.token,
    });
    const { body } = await s.invite(COACH_A);
    const res = await s.call("POST", "/invites/accept", CLIENT_1, { token: body.token });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("already_coached");
    expect((await s.call("POST", "/invites/accept", CLIENT_2, { token: body.token })).status).toBe(
      200,
    );
  });

  it("refuses a coach's own link", async () => {
    const { body } = await s.invite(COACH_A);
    const res = await s.call("POST", "/invites/accept", COACH_A, { token: body.token });
    expect(res.status).toBe(409);
    expect(await s.mem.store.hasActiveCoach(COACH_A)).toBe(false);
  });

  it("needs a signed-in user", async () => {
    const { body } = await s.invite(COACH_A);
    expect((await s.call("POST", "/invites/accept", undefined, { token: body.token })).status).toBe(
      401,
    );
  });
});

describe("coach clients", () => {
  beforeEach(async () => {
    await s.call("POST", "/invites/accept", CLIENT_1, {
      token: (await s.invite(COACH_A)).body.token,
    });
  });

  it("lists only the coach's own active clients", async () => {
    const res = await s.call("GET", "/coach/clients", COACH_B);
    expect(await res.json()).toEqual([]);
  });

  it("are listed only for coaches", async () => {
    expect((await s.call("GET", "/coach/clients", CLIENT_1)).status).toBe(403);
    expect((await s.call("GET", "/coach/clients")).status).toBe(401);
  });

  it("can't be ended by another coach", async () => {
    const res = await s.call("DELETE", `/coach/clients/${CLIENT_1}`, COACH_B);
    expect(res.status).toBe(403);
    expect(await s.mem.store.isActiveCoachOf(COACH_A, CLIENT_1)).toBe(true);
  });

  it("can be ended by the coach, which removes coach access", async () => {
    const res = await s.call("DELETE", `/coach/clients/${CLIENT_1}`, COACH_A);
    expect(res.status).toBe(204);
    expect(await s.call("GET", "/coach/clients", COACH_A).then((r) => r.json())).toEqual([]);
    const caller = {
      id: COACH_A,
      displayName: "",
      unitPreference: "kg" as const,
      isCoach: true,
      selfCoached: false,
      trainingDaysPerWeek: null,
    };
    await expect(requireActiveCoachOf(s.mem.store, caller, CLIENT_1)).rejects.toMatchObject({
      status: 403,
    });
    expect((await s.call("DELETE", `/coach/clients/${CLIENT_1}`, COACH_A)).status).toBe(403);
  });

  it("needs a valid client id", async () => {
    expect((await s.call("DELETE", "/coach/clients/not-an-id", COACH_A)).status).toBe(422);
    expect((await s.call("DELETE", `/coach/clients/${CLIENT_1}`)).status).toBe(401);
  });
});

describe("the client's coach", () => {
  it("is shown to the client", async () => {
    expect(await s.call("GET", "/me/coaches", CLIENT_1).then((r) => r.json())).toEqual({
      trainingWith: null,
      coaches: [],
    });
    await s.call("POST", "/invites/accept", CLIENT_1, {
      token: (await s.invite(COACH_A)).body.token,
    });
    expect(await s.call("GET", "/me/coaches", CLIENT_1).then((r) => r.json())).toEqual({
      trainingWith: COACH_A,
      coaches: [
        {
          coachId: COACH_A,
          name: "Coach Ana",
          since: "2026-11-29T10:00:00.000Z",
          profile: null,
        },
      ],
    });
  });

  it("can switch whose plan they train with, only to their own coaches", async () => {
    for (const coach of [COACH_A, COACH_B]) {
      await s.call("POST", "/invites/accept", CLIENT_1, {
        token: (await s.invite(coach)).body.token,
      });
    }
    expect(await s.mem.store.trainingWith(CLIENT_1)).toBe(COACH_B);
    const put = (coachId: string, as = CLIENT_1) =>
      s.call("PUT", "/me/training-with", as, { coachId });
    expect((await put(COACH_A)).status).toBe(204);
    expect(await s.mem.store.trainingWith(CLIENT_1)).toBe(COACH_A);
    // Not someone else's coach, and not themselves with solo mode off.
    expect((await put(CLIENT_2)).status).toBe(409);
    expect((await put(CLIENT_1)).status).toBe(409);
    // Both coaches keep access: neither is told about the switch.
    expect(await s.mem.store.isActiveCoachOf(COACH_A, CLIENT_1)).toBe(true);
    expect(await s.mem.store.isActiveCoachOf(COACH_B, CLIENT_1)).toBe(true);
    // Ending the coach they train with falls back to the other one.
    expect((await s.call("DELETE", `/me/coaches/${COACH_A}`, CLIENT_1)).status).toBe(204);
    expect(await s.mem.store.trainingWith(CLIENT_1)).toBe(COACH_B);
  });

  it("can be ended by the client, which removes coach access", async () => {
    await s.call("POST", "/invites/accept", CLIENT_1, {
      token: (await s.invite(COACH_A)).body.token,
    });
    expect((await s.call("DELETE", `/me/coaches/${COACH_A}`, CLIENT_1)).status).toBe(204);
    expect(await s.mem.store.isActiveCoachOf(COACH_A, CLIENT_1)).toBe(false);
    expect(s.mem.links[0]).toMatchObject({ status: "ended", endedAt: expect.any(Date) });
    expect(await s.call("GET", "/me/coaches", CLIENT_1).then((r) => r.json())).toEqual({
      trainingWith: null,
      coaches: [],
    });
    // A new invite can start a new relationship; the ended one stays on record.
    await s.call("POST", "/invites/accept", CLIENT_1, {
      token: (await s.invite(COACH_B)).body.token,
    });
    expect(s.mem.links.map((l) => l.status)).toEqual(["ended", "active"]);
  });

  it("needs a signed-in user", async () => {
    expect((await s.call("GET", "/me/coaches")).status).toBe(401);
    expect((await s.call("DELETE", `/me/coaches/${COACH_A}`)).status).toBe(401);
    expect((await s.call("PUT", "/me/training-with", undefined, { coachId: COACH_A })).status).toBe(
      401,
    );
  });
});

describe("ending a relationship in the database", () => {
  it("ends the link and the coach's assignment, and never touches history", async () => {
    const calls: string[] = [];
    const recorder = (model: string) =>
      new Proxy(
        {},
        {
          get: (_target, method: string) => async () => {
            calls.push(`${model}.${method}`);
            return { count: 1 };
          },
        },
      );
    const tx = new Proxy({}, { get: (_target, model: string) => recorder(model) });
    const db = { $transaction: (fn: (t: unknown) => unknown) => fn(tx) };
    const store = prismaRelationshipStore(() => db as never);
    expect(await store.endRelationship(COACH_A, CLIENT_1, new Date())).toBe(true);
    // The client has no plan from today, so no weekly target and no future calendar workouts
    // (PRD §8.3); sessions and sets are never touched.
    expect(calls).toEqual([
      "coachClient.updateMany",
      "assignment.findFirst",
      "scheduledWorkout.deleteMany",
      "assignment.updateMany",
      "assignment.findMany",
      "weeklyTargetChange.deleteMany",
      "weeklyTargetChange.upsert",
    ]);
  });
});

// A fake transaction client: `tx` answers like Prisma, and `create` can be made to fail.
function fakeDb({ coached = false, updated = 1, createFails = false } = {}) {
  const calls: string[] = [];
  const tx = {
    coachClient: {
      findFirst: async () => (calls.push("findFirst"), coached ? { id: "x" } : null),
      findMany: async () => (calls.push("findMany"), []),
      create: async () => {
        calls.push("create");
        if (createFails) {
          throw new Prisma.PrismaClientKnownRequestError("unique", {
            code: "P2002",
            clientVersion: "test",
          });
        }
        return {};
      },
    },
    invite: {
      updateMany: async () => (calls.push("updateMany"), { count: updated }),
      findUniqueOrThrow: async () => ({ coachId: COACH_A }),
    },
    // A solo user with no saved choice, so "later" has to pin solo before the link exists.
    user: {
      findUnique: async () => ({ trainingWithId: null, isCoach: true, selfCoached: true }),
      update: async (args: { data: { trainingWithId: string } }) => {
        calls.push(`user.update:${args.data.trainingWithId}`);
        return {};
      },
    },
  };
  const db = { $transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) };
  return { store: prismaRelationshipStore(() => db as never), calls };
}

const accept = (store: ReturnType<typeof fakeDb>["store"], trainNow = false) =>
  store.acceptInvite("invite", CLIENT_1, new Date(), trainNow);

describe("accepting an invite in the database", () => {
  it("uses the invite, then links the coach and trains with them", async () => {
    const { store, calls } = fakeDb();
    expect(await accept(store, true)).toBe("accepted");
    expect(calls).toEqual(["findFirst", "updateMany", "create", `user.update:${COACH_A}`]);
  });

  it("keeps the plan the client follows today when they start later (solo stays solo)", async () => {
    const { store, calls } = fakeDb();
    expect(await accept(store)).toBe("accepted");
    expect(calls).toEqual([
      "findFirst",
      "updateMany",
      "findMany",
      "create",
      `user.update:${CLIENT_1}`,
    ]);
  });

  it("is unavailable when another accept used the invite first", async () => {
    const { store, calls } = fakeDb({ updated: 0 });
    expect(await accept(store)).toBe("unavailable");
    expect(calls).not.toContain("create");
  });

  it("refuses a coach who already coaches the client before using the invite", async () => {
    const { store, calls } = fakeDb({ coached: true });
    expect(await accept(store)).toBe("alreadyCoached");
    expect(calls).toEqual(["findFirst"]);
  });

  it("reports a lost race on the one-active-link index as alreadyCoached (it rolls back)", async () => {
    const { store } = fakeDb({ createFails: true });
    expect(await accept(store)).toBe("alreadyCoached");
  });
});
