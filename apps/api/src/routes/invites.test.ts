import { BigNumber } from "@formfuel/db/orm-client";
import { uuidv7 } from "@formfuel/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashInviteToken } from "../invite-token";
import { useTestApp } from "../test-database";

// Invites and who coaches whom, on a real database (PRD §3.6, §14).

const DAY = 24 * 60 * 60 * 1000;
const START = new Date("2026-11-29T10:00:00.000Z");
let clock = START;
const { models, person, link, exercise, signedOut } = useTestApp({ now: () => clock });

type Person = Awaited<ReturnType<typeof person>>;
let ana: Person;
let ben: Person;
let client: Person;
let other: Person;
beforeEach(async () => {
  clock = START;
  [ana, ben, client, other] = await Promise.all([
    person({ displayName: "Coach Ana", isCoach: true }),
    person({ displayName: "Coach Ben", isCoach: true }),
    person({ displayName: "" }),
    person({ displayName: "" }),
  ]);
});
afterEach(() => vi.restoreAllMocks());

const invite = async (coach: Person, body: unknown = {}) => {
  const res = await coach.call("POST", "/invites", body);
  return { res, body: (await res.json()) as { id: string; token: string; expiresAt: string } };
};
const tokenFrom = async (coach: Person) => (await invite(coach)).body.token;
const lookup = (token: string) => signedOut("POST", "/invites/lookup", { token });
const accept = (who: Person, token: string, trainNow?: boolean) =>
  who.call("POST", "/invites/accept", { token, ...(trainNow === undefined ? {} : { trainNow }) });
const codeOf = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;
const invitesOf = (coach: Person) => models.Invite.where({ coachId: coach.id }).all();
const clientsOf = async (coach: Person) =>
  (await (await coach.call("GET", "/coach/clients")).json()) as {
    clientId: string;
    name: string;
  }[];
const coachesOf = async (who: Person) =>
  (await (await who.call("GET", "/me/coaches")).json()) as {
    trainingWith: string | null;
    coaches: { coachId: string; name: string; since: string; profile: unknown }[];
  };
const coachIdsOf = async (who: Person) => (await coachesOf(who)).coaches.map((c) => c.coachId);
const trainingWith = async (who: Person) => (await coachesOf(who)).trainingWith;
/** Connects `count` new clients to a coach. */
const connect = async (count: number, coach: Person) => {
  for (let i = 0; i < count; i += 1) await link(coach, await person(), "active");
};
const planOf = async (coach: Person) => (await coach.call("GET", "/me/coach-plan")).json();

describe("POST /invites", () => {
  it("gives a coach a code that expires in 14 days, storing only its hash", async () => {
    const { res, body } = await invite(ana, { clientName: "  Mika  " });
    expect(res.status).toBe(201);
    expect(body).toEqual({
      id: expect.any(String),
      token: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{10}$/),
      clientName: "Mika",
      expiresAt: "2026-12-13T10:00:00.000Z",
    });
    const stored = await invitesOf(ana);
    expect(stored).toMatchObject([{ tokenHash: hashInviteToken(body.token), acceptedAt: null }]);
    expect(JSON.stringify(stored)).not.toContain(body.token);
  });

  it("refuses anyone who isn't a coach, or isn't signed in", async () => {
    expect((await invite(client)).res.status).toBe(403);
    expect(await invitesOf(client)).toEqual([]);
    expect((await signedOut("POST", "/invites", {})).status).toBe(401);
  });

  it("never logs the token", async () => {
    const logs: string[] = [];
    const record = (...args: unknown[]) => void logs.push(args.map(String).join(" "));
    for (const level of ["info", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation(record);
    }
    const token = await tokenFrom(ana);
    await lookup(token);
    await accept(client, token);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join("\n")).not.toContain(token);
  });
});

describe("coach plans (PRD §14.3)", () => {
  it("starts a new account as a client on free, who can't invite", async () => {
    const res = await client.call("POST", "/invites", {});
    expect(res.status).toBe(403);
    const { coachPlan } = await models.User.select("coachPlan").firstOrThrow({ id: client.id });
    expect(coachPlan).toBe("free");
  });

  it("counts only the coach's own connected clients", async () => {
    await connect(2, ana);
    await connect(1, ben);
    await link(ana, client, "ended");
    await link(ana, other, "invited");
    expect(await planOf(ana)).toEqual({ plan: "pro", clients: 2 });
  });

  it("stops new invites at the limit, and allows them again on a bigger plan", async () => {
    await connect(15, ana);
    const full = await ana.call("POST", "/invites", {});
    expect(full.status).toBe(409);
    expect(await codeOf(full)).toBe("client_limit");
    expect(await invitesOf(ana)).toEqual([]);

    await models.User.where({ id: ana.id }).updateAndCount({ coachPlan: "plus" });
    expect(await planOf(ana)).toEqual({ plan: "plus", clients: 15 });
    expect((await invite(ana)).res.status).toBe(201);
  });

  it("keeps the clients of a coach moved back to free, and honors invites already sent", async () => {
    const token = await tokenFrom(ana);
    await connect(4, ana);
    await models.User.where({ id: ana.id }).updateAndCount({ coachPlan: "free" });
    expect((await ana.call("POST", "/invites", {})).status).toBe(409);
    expect((await accept(client, token)).status).toBe(200);
    expect(((await (await ana.call("GET", "/coach/clients")).json()) as unknown[]).length).toBe(5);
    expect(await planOf(ana)).toEqual({ plan: "free", clients: 5 });
  });

  it("is only for signed-in coaches, who can't change it themselves", async () => {
    expect((await signedOut("GET", "/me/coach-plan")).status).toBe(401);
    expect((await client.call("GET", "/me/coach-plan")).status).toBe(403);
    expect((await ana.call("PUT", "/me/coach-plan", { plan: "plus" })).status).toBe(404);
    expect((await ana.call("PATCH", "/me", { coachPlan: "plus" })).status).toBe(422);
    expect(await planOf(ana)).toEqual({ plan: "pro", clients: 0 });
  });
});

describe("POST /invites/lookup", () => {
  it("shows who sent an open invite, without signing in or the coach's label", async () => {
    const { body } = await invite(ana, { clientName: "Mika" });
    const res = await lookup(body.token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      coachName: "Coach Ana",
      coachProfile: null,
      expiresAt: "2026-12-13T10:00:00.000Z",
    });
  });

  it("gives the same 404 for an unknown, used or expired link", async () => {
    const unknown = await lookup("a".repeat(43));
    expect(unknown.status).toBe(404);

    const used = await tokenFrom(ana);
    await accept(client, used);
    expect((await lookup(used)).status).toBe(404);

    const expired = await tokenFrom(ana);
    clock = new Date(START.getTime() + 14 * DAY);
    const res = await lookup(expired);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(await unknown.json());
  });

  it("still opens a link made before invites had codes", async () => {
    const token = `${ana.id.replaceAll("-", "")}Ab3_-Ab3_-x`;
    await models.Invite.create({
      coachId: ana.id,
      tokenHash: hashInviteToken(token),
      expiresAt: new Date("2026-12-01T10:00:00.000Z"),
    });
    expect((await lookup(token)).status).toBe(200);
  });

  it("rejects a malformed token", async () => {
    expect((await lookup("x")).status).toBe(422);
  });
});

describe("POST /invites/accept", () => {
  it("makes the inviting coach the client's active coach", async () => {
    const { body } = await invite(ana, { clientName: "Mika" });
    const res = await accept(client, body.token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ coachName: "Coach Ana" });
    expect(await clientsOf(ana)).toEqual([
      { clientId: client.id, name: "Mika", since: expect.any(String) },
    ]);
    expect(await coachesOf(client)).toEqual({
      trainingWith: ana.id,
      coaches: [{ coachId: ana.id, name: "Coach Ana", since: expect.any(String), profile: null }],
    });
  });

  it("shows the name the client set over the coach's label, and later renames", async () => {
    const { body } = await invite(ana, { clientName: "Mika" });
    await accept(client, body.token);
    await client.call("PATCH", "/me", { displayName: "Mikaela Santos" });
    await ana.call("PATCH", "/me", { displayName: "Ana Reyes" });
    expect(await clientsOf(ana)).toMatchObject([{ clientId: client.id, name: "Mikaela Santos" }]);
    expect(await coachesOf(client)).toMatchObject({ coaches: [{ name: "Ana Reyes" }] });
  });

  it("never shows a coach the label another coach put on their invite", async () => {
    await accept(client, (await invite(ana, { clientName: "Ana's label" })).body.token);
    await accept(client, await tokenFrom(ben));
    expect(await clientsOf(ben)).toMatchObject([{ clientId: client.id, name: null }]);
  });

  it("works once", async () => {
    const token = await tokenFrom(ana);
    await accept(client, token);
    expect((await accept(other, token)).status).toBe(404);
    expect(await coachIdsOf(other)).toEqual([]);
  });

  it("works once also when two people accept at the same time", async () => {
    const token = await tokenFrom(ana);
    const results = await Promise.all([accept(client, token), accept(other, token)]);
    expect(results.map((res) => res.status).toSorted()).toEqual([200, 404]);
    expect(await clientsOf(ana)).toHaveLength(1);
  });

  it("stops working after 14 days", async () => {
    const token = await tokenFrom(ana);
    clock = new Date(START.getTime() + 14 * DAY - 1);
    expect((await lookup(token)).status).toBe(200);
    clock = new Date(START.getTime() + 14 * DAY);
    expect((await accept(client, token)).status).toBe(404);
    expect(await coachIdsOf(client)).toEqual([]);
  });

  it("adds a second coach, training with them now unless the client keeps the current one", async () => {
    await accept(client, await tokenFrom(ana));
    expect((await accept(client, await tokenFrom(ben), false)).status).toBe(200);
    expect(await coachIdsOf(client)).toEqual([ana.id, ben.id]);
    expect(await trainingWith(client)).toBe(ana.id);
    // Ending and re-adding coach Ben, now training with them (the default).
    await client.call("DELETE", `/me/coaches/${ben.id}`);
    await accept(client, await tokenFrom(ben));
    expect(await trainingWith(client)).toBe(ben.id);
  });

  it("keeps a solo client solo when they start with a new coach later", async () => {
    await models.User.where({ id: client.id }).updateAndCount({ isCoach: true, selfCoached: true });
    expect(await trainingWith(client)).toBe(client.id);
    expect((await accept(client, await tokenFrom(ana), false)).status).toBe(200);
    expect(await trainingWith(client)).toBe(client.id);
  });

  it("refuses a coach who already coaches the client, and leaves the link usable", async () => {
    await accept(client, await tokenFrom(ana));
    const token = await tokenFrom(ana);
    const res = await accept(client, token);
    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("already_coached");
    expect((await accept(other, token)).status).toBe(200);
  });

  it("links a coach once when two of their invites are accepted at the same time", async () => {
    const tokens = [await tokenFrom(ana), await tokenFrom(ana)];
    const results = await Promise.all(tokens.map((token) => accept(client, token)));
    expect(results.map((res) => res.status).toSorted()).toEqual([200, 409]);
    expect(await clientsOf(ana)).toHaveLength(1);
    // The refused one was rolled back, so someone else can still use it.
    expect((await invitesOf(ana)).filter((row) => row.acceptedAt === null)).toHaveLength(1);
  });

  it("refuses a coach's own link, and anyone signed out", async () => {
    const token = await tokenFrom(ana);
    expect((await accept(ana, token)).status).toBe(409);
    expect(await coachIdsOf(ana)).toEqual([]);
    expect((await signedOut("POST", "/invites/accept", { token })).status).toBe(401);
  });
});

describe("coach clients", () => {
  beforeEach(async () => {
    await link(ana, client, "active");
  });

  it("lists only the coach's own active clients, oldest first", async () => {
    await link(ana, other, "ended");
    const newer = await person({ displayName: "Zed" });
    await link(ana, newer, "active");
    expect((await clientsOf(ana)).map((row) => row.clientId)).toEqual([client.id, newer.id]);
    expect(await clientsOf(ben)).toEqual([]);
  });

  it("are listed only for coaches", async () => {
    expect((await client.call("GET", "/coach/clients")).status).toBe(403);
    expect((await signedOut("GET", "/coach/clients")).status).toBe(401);
  });

  it("can't be ended by another coach", async () => {
    expect((await ben.call("DELETE", `/coach/clients/${client.id}`)).status).toBe(403);
    expect(await coachIdsOf(client)).toEqual([ana.id]);
  });

  it("can be ended by the coach, which removes coach access", async () => {
    const history = `/clients/${client.id}/sessions`;
    expect((await ana.call("GET", history)).status).toBe(200);
    expect((await ana.call("DELETE", `/coach/clients/${client.id}`)).status).toBe(204);
    expect(await clientsOf(ana)).toEqual([]);
    expect((await ana.call("GET", history)).status).toBe(403);
    expect((await ana.call("DELETE", `/coach/clients/${client.id}`)).status).toBe(403);
  });

  it("needs a valid client id", async () => {
    expect((await ana.call("DELETE", "/coach/clients/not-an-id")).status).toBe(422);
    expect((await signedOut("DELETE", `/coach/clients/${client.id}`)).status).toBe(401);
  });

  it("ends the coach's plan for the client too, and never touches history", async () => {
    const plan = await models.Plan.select("id").create({ ownerId: ana.id, title: "Strength" });
    const assignment = await models.Assignment.select("id").create({
      clientId: client.id,
      coachId: ana.id,
      planId: plan.id,
      startedAt: START,
      scheduleMode: "calendar",
    });
    const workout = (localDate: string) =>
      models.ScheduledWorkout.create({
        id: uuidv7(),
        assignmentId: assignment.id,
        dayTitle: "Legs",
        localDate,
      });
    await workout("2026-11-27");
    await workout("2026-12-04");
    const session = await models.WorkoutSession.select("id").create({
      id: uuidv7(),
      clientId: client.id,
      assignmentId: assignment.id,
      localDate: "2026-11-27",
      startedAt: START,
      completedAt: START,
      updatedAt: START,
    });
    await models.LoggedSet.create({
      id: uuidv7(),
      sessionId: session.id,
      exerciseId: await exercise("Squat"),
      exercisePosition: 0,
      position: 0,
      setType: "working",
      reps: 5,
      loadKg: new BigNumber(100),
      completedAt: START,
      updatedAt: START,
    });
    const history = () =>
      Promise.all([
        models.WorkoutSession.where({ clientId: client.id }).all(),
        models.LoggedSet.where({ sessionId: session.id }).all(),
      ]);
    const before = await history();

    expect((await ana.call("DELETE", `/coach/clients/${client.id}`)).status).toBe(204);
    expect(await models.Assignment.first({ id: assignment.id })).toMatchObject({ endedAt: START });
    const left = await models.ScheduledWorkout.where({ assignmentId: assignment.id }).all();
    expect(left.map((row) => row.localDate)).toEqual(["2026-11-27"]);
    expect(await history()).toEqual(before);
  });
});

describe("the client's coach", () => {
  it("can be switched by the client, only to one of their own coaches", async () => {
    await link(ana, client, "active");
    await link(ben, client, "active");
    await client.call("PUT", "/me/training-with", { coachId: ben.id });
    expect(await trainingWith(client)).toBe(ben.id);
    const put = (coachId: string) => client.call("PUT", "/me/training-with", { coachId });
    expect((await put(ana.id)).status).toBe(204);
    expect(await trainingWith(client)).toBe(ana.id);
    // Not someone else's coach, and not themselves with solo mode off.
    expect((await put(other.id)).status).toBe(409);
    expect((await put(client.id)).status).toBe(409);
    // Both coaches keep access: neither is told about the switch.
    expect(await clientsOf(ana)).toHaveLength(1);
    expect(await clientsOf(ben)).toHaveLength(1);
    // Ending the coach they train with falls back to the other one.
    expect((await client.call("DELETE", `/me/coaches/${ana.id}`)).status).toBe(204);
    expect(await trainingWith(client)).toBe(ben.id);
  });

  it("can be ended by the client, which removes coach access", async () => {
    await accept(client, await tokenFrom(ana));
    expect((await client.call("DELETE", `/me/coaches/${ana.id}`)).status).toBe(204);
    expect(await clientsOf(ana)).toEqual([]);
    expect(await coachesOf(client)).toEqual({ trainingWith: null, coaches: [] });
    // A new invite can start a new relationship; the ended one stays on record.
    await accept(client, await tokenFrom(ana));
    const links = await models.CoachClient.where({ clientId: client.id })
      .orderBy((row) => row.createdAt.asc())
      .all();
    expect(links).toMatchObject([
      { status: "ended", endedAt: START },
      { status: "active", endedAt: null },
    ]);
  });

  it("needs a signed-in user", async () => {
    expect((await signedOut("GET", "/me/coaches")).status).toBe(401);
    expect((await signedOut("DELETE", `/me/coaches/${ana.id}`)).status).toBe(401);
    expect((await signedOut("PUT", "/me/training-with", { coachId: ana.id })).status).toBe(401);
  });
});
