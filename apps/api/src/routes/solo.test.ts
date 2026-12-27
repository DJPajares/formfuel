import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../create-app";
import { CLIENT_1, COACH_A, memoryStore, testKeys, noServices } from "../test-support";

// Solo mode (PRD §19): a user coaches themselves, and a coach they later accept sees their
// history only after accepting.

const TODAY = "2026-11-30";
const SOLO = CLIENT_1;
const ENTRY_ID = "0193a8f0-1111-7000-8000-000000000001";
const TARGETS = {
  effectiveFrom: TODAY,
  training: { kcal: 2600, proteinG: 180, carbsG: 300, fatG: 70 },
  rest: { kcal: 2200, proteinG: 180, carbsG: 200, fatG: 70 },
};

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore();
  const app = createApp({
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => new Date("2026-11-30T02:00:00.000Z"),
  });
  const call = async (method: string, path: string, as: string, body?: unknown) => {
    const headers: Record<string, string> = { Authorization: `Bearer ${await keys.sign(as)}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return app.request(path, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  };
  await mem.store.ensureUser(COACH_A, { displayName: "Coach Ana" });
  await mem.store.updateUser(COACH_A, { isCoach: true });
  await mem.store.ensureUser(SOLO, { displayName: "Sam" });
  return { mem, call };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

const assign = (planId: string) => s.call("PUT", `/clients/${SOLO}/assignment`, SOLO, { planId });
const setTargets = () => s.call("PUT", `/clients/${SOLO}/nutrition/targets`, SOLO, TARGETS);

async function goSolo() {
  const res = await s.call("PATCH", "/me", SOLO, { selfCoached: true });
  expect(res.status).toBe(200);
  return res.json();
}

async function ownPlan() {
  const res = await s.call("POST", "/plans", SOLO, { title: "My split", weeklyTarget: 3 });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

describe("solo mode", () => {
  it("sees their own last time for an exercise only while solo", async () => {
    const path = `/clients/${SOLO}/exercises/0193a8f0-0000-7000-8000-000000000999/last`;
    expect((await s.call("GET", path, SOLO)).status).toBe(403);
    await goSolo();
    const res = await s.call("GET", path, SOLO);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ last: null });
  });

  it("turning it on adds the coach capability, and it can be turned off", async () => {
    expect(await goSolo()).toMatchObject({
      isCoach: true,
      selfCoached: true,
      hasActiveCoach: false,
    });
    const off = await s.call("PATCH", "/me", SOLO, { selfCoached: false });
    expect(await off.json()).toMatchObject({ isCoach: true, selfCoached: false });
  });

  it("lets a solo user assign their own plan and set their own targets", async () => {
    await goSolo();
    const planId = await ownPlan();
    expect((await assign(planId)).status).toBe(200);
    expect((await setTargets()).status).toBe(200);

    const overview = await s.call("GET", `/clients/${SOLO}/assignment?date=${TODAY}`, SOLO);
    expect(await overview.json()).toMatchObject({ assignment: { planTitle: "My split" } });
    const targets = await s.call("GET", `/clients/${SOLO}/nutrition/targets?date=${TODAY}`, SOLO);
    expect(await targets.json()).toMatchObject({ training: { kcal: 2600 }, rest: { kcal: 2200 } });
    // The plans list shows the solo user as training on their own plan.
    const list = await s.call("GET", "/plans", SOLO);
    expect(await list.json()).toMatchObject({
      plans: [{ id: planId, assignees: [{ id: SOLO, displayName: "Sam", isSelf: true }] }],
    });
  });

  it("refuses self-assignment and own targets when solo mode is off", async () => {
    // A coach without solo mode can't assign to themselves either.
    await s.mem.store.updateUser(SOLO, { isCoach: true });
    const planId = await ownPlan();
    expect((await assign(planId)).status).toBe(403);
    expect((await setTargets()).status).toBe(403);
  });

  it("never reaches anyone else's plan or targets", async () => {
    await goSolo();
    const planId = await ownPlan();
    const other = COACH_A;
    expect((await s.call("PUT", `/clients/${other}/assignment`, SOLO, { planId })).status).toBe(
      403,
    );
    expect((await s.call("PUT", `/clients/${other}/nutrition/targets`, SOLO, TARGETS)).status).toBe(
      403,
    );
  });

  it("pauses while the user trains with a coach's plan, and resumes when they switch back", async () => {
    await goSolo();
    const planId = await ownPlan();
    s.mem.links.push({ coachId: COACH_A, clientId: SOLO, status: "active" });
    expect((await assign(planId)).status).toBe(403);
    expect((await setTargets()).status).toBe(403);
    // The coach still can.
    expect(
      (await s.call("PUT", `/clients/${SOLO}/nutrition/targets`, COACH_A, TARGETS)).status,
    ).toBe(200);

    expect((await s.call("PUT", "/me/training-with", SOLO, { coachId: SOLO })).status).toBe(204);
    expect((await assign(planId)).status).toBe(200);
    // Back to the coach's plan, then ending the coach resumes solo too.
    expect((await s.call("PUT", "/me/training-with", SOLO, { coachId: COACH_A })).status).toBe(204);
    expect((await assign(planId)).status).toBe(403);
    expect((await s.call("DELETE", `/me/coaches/${COACH_A}`, SOLO)).status).toBe(204);
    expect((await assign(planId)).status).toBe(200);
  });

  it("keeps each plan when switching: the client sees the one they train with", async () => {
    await goSolo();
    expect((await assign(await ownPlan())).status).toBe(200);
    const { token } = (await (await s.call("POST", "/invites", COACH_A, {})).json()) as {
      token: string;
    };
    await s.call("POST", "/invites/accept", SOLO, { token });
    const coachPlan = (await (
      await s.call("POST", "/plans", COACH_A, { title: "Ana's block" })
    ).json()) as { id: string };
    expect(
      (await s.call("PUT", `/clients/${SOLO}/assignment`, COACH_A, { planId: coachPlan.id }))
        .status,
    ).toBe(200);
    const mine = async () =>
      (await (await s.call("GET", `/clients/${SOLO}/assignment?date=${TODAY}`, SOLO)).json()) as {
        assignment: { planTitle: string } | null;
      };
    expect((await mine()).assignment?.planTitle).toBe("Ana's block");
    await s.call("PUT", "/me/training-with", SOLO, { coachId: SOLO });
    expect((await mine()).assignment?.planTitle).toBe("My split");
    // The coach still sees their own plan for the client, so the switch shows nothing to them.
    const coachView = await s.call("GET", `/clients/${SOLO}/assignment?date=${TODAY}`, COACH_A);
    expect(await coachView.json()).toMatchObject({ assignment: { planTitle: "Ana's block" } });
  });

  it("hides history from a coach until the invite is accepted, then shows it", async () => {
    await goSolo();
    const planId = await ownPlan();
    await assign(planId);
    await setTargets();
    const sync = await s.call("POST", "/sync", SOLO, {
      records: [
        {
          kind: "foodEntry",
          id: ENTRY_ID,
          localDate: TODAY,
          name: "Oats",
          kcal: 389,
          proteinG: 16.9,
          carbsG: 66.3,
          fatG: 6.9,
          updatedAt: "2026-11-30T01:00:00.000Z",
          deletedAt: null,
        },
      ],
    });
    expect(sync.status).toBe(200);

    const history = [
      `/clients/${SOLO}/assignment?date=${TODAY}`,
      `/clients/${SOLO}/nutrition/targets?date=${TODAY}`,
      `/clients/${SOLO}/nutrition/entries?from=${TODAY}&to=${TODAY}`,
    ];

    // Invited, not yet accepted: the coach sees nothing.
    const invite = await s.call("POST", "/invites", COACH_A, {});
    const { token } = (await invite.json()) as { token: string };
    for (const path of history) expect((await s.call("GET", path, COACH_A)).status).toBe(403);
    expect(await (await s.call("GET", "/coach/clients", COACH_A)).json()).toEqual([]);

    // Accepted: everything logged before is visible.
    expect((await s.call("POST", "/invites/accept", SOLO, { token })).status).toBe(200);
    for (const path of history) expect((await s.call("GET", path, COACH_A)).status).toBe(200);
    const entries = await s.call("GET", history[2]!, COACH_A);
    expect(await entries.json()).toMatchObject({ entries: [{ id: ENTRY_ID, kcal: 389 }] });
    // The coach plans their own calendar: the client's own plan stays theirs, for when they
    // switch back to it, and solo writes wait until they do.
    const overview = await s.call("GET", history[0]!, COACH_A);
    expect(await overview.json()).toEqual({ assignment: null });
    expect((await assign(planId)).status).toBe(403);
  });
});
