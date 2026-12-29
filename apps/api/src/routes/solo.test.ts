import { uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// Solo mode (PRD §19): a user coaches themselves, and a coach they later accept sees their
// history only after accepting.

const TODAY = "2026-11-30";
const TARGETS = {
  effectiveFrom: TODAY,
  training: { kcal: 2600, proteinG: 180, carbsG: 300, fatG: 70 },
  rest: { kcal: 2200, proteinG: 180, carbsG: 200, fatG: 70 },
};

const { link, person } = useTestApp();
type Person = Awaited<ReturnType<typeof person>>;

let solo: Person;
let coach: Person;
beforeEach(async () => {
  solo = await person({ displayName: "Sam", isCoach: true });
  coach = await person({ displayName: "Coach Ana", isCoach: true });
});

/** Puts a workout of `by`'s on a client's calendar, which starts it when they have none. */
const plan = (by: Person, clientId: string, calendarTitle: string, planId?: string) =>
  by.call("POST", `/clients/${clientId}/calendar`, {
    entries: [{ id: uuidv7(), localDate: TODAY, title: "Full body" }],
    calendarTitle,
    localDate: TODAY,
    planId,
  });
const planOwn = (planId?: string) => plan(solo, solo.id, "My training", planId);
const setTargets = () => solo.call("PUT", `/clients/${solo.id}/nutrition/targets`, TARGETS);

async function goSolo() {
  const res = await solo.call("PATCH", "/me", { selfCoached: true });
  expect(res.status).toBe(200);
  return res.json();
}

async function ownPlan() {
  const res = await solo.call("POST", "/plans", { title: "My split", weeklyTarget: 3 });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

describe("solo mode", () => {
  it("sees their own last time for an exercise only while solo", async () => {
    const path = `/clients/${solo.id}/exercises/0193a8f0-0000-7000-8000-000000000999/last`;
    expect((await solo.call("GET", path)).status).toBe(403);
    await goSolo();
    const res = await solo.call("GET", path);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ last: null });
  });

  it("is only for coaches: a client can't plan their own training", async () => {
    const client = await person();
    const res = await client.call("PATCH", "/me", { selfCoached: true });
    expect(res.status).toBe(403);
    expect(await (await client.call("GET", "/me")).json()).toMatchObject({
      isCoach: false,
      selfCoached: false,
    });
    expect((await plan(client, client.id, "Mine")).status).toBe(403);
    expect((await client.call("POST", "/plans", { title: "Mine" })).status).toBe(403);
  });

  it("can be turned on and off by a coach", async () => {
    expect(await goSolo()).toMatchObject({
      isCoach: true,
      selfCoached: true,
      hasActiveCoach: false,
    });
    const off = await solo.call("PATCH", "/me", { selfCoached: false });
    expect(await off.json()).toMatchObject({ isCoach: true, selfCoached: false });
  });

  it("lets a solo user follow their own plan and set their own targets", async () => {
    await goSolo();
    const planId = await ownPlan();
    expect((await planOwn(planId)).status).toBe(201);
    expect((await setTargets()).status).toBe(200);

    const overview = await solo.call("GET", `/clients/${solo.id}/assignment?date=${TODAY}`);
    expect(await overview.json()).toMatchObject({ assignment: { planTitle: "My training" } });
    const targets = await solo.call("GET", `/clients/${solo.id}/nutrition/targets?date=${TODAY}`);
    expect(await targets.json()).toMatchObject({ training: { kcal: 2600 }, rest: { kcal: 2200 } });
    // The plans list shows the solo user as training on their own plan.
    const list = await solo.call("GET", "/plans");
    expect(await list.json()).toMatchObject({
      plans: [{ id: planId, assignees: [{ id: solo.id, displayName: "Sam", isSelf: true }] }],
    });
  });

  it("refuses planning for yourself and own targets when solo mode is off", async () => {
    const planId = await ownPlan();
    expect((await planOwn(planId)).status).toBe(403);
    expect((await setTargets()).status).toBe(403);
  });

  it("never reaches anyone else's plan or targets", async () => {
    await goSolo();
    const other = coach.id;
    expect((await plan(solo, other, "Theirs")).status).toBe(403);
    expect((await solo.call("PUT", `/clients/${other}/nutrition/targets`, TARGETS)).status).toBe(
      403,
    );
  });

  it("pauses while the user trains with a coach's plan, and resumes when they switch back", async () => {
    await goSolo();
    const planId = await ownPlan();
    await link(coach, solo, "active");
    expect((await planOwn(planId)).status).toBe(403);
    expect((await setTargets()).status).toBe(403);
    // The coach still can.
    expect((await coach.call("PUT", `/clients/${solo.id}/nutrition/targets`, TARGETS)).status).toBe(
      200,
    );

    expect((await solo.call("PUT", "/me/training-with", { coachId: solo.id })).status).toBe(204);
    expect((await planOwn(planId)).status).toBe(201);
    // Back to the coach's plan, then ending the coach resumes solo too.
    expect((await solo.call("PUT", "/me/training-with", { coachId: coach.id })).status).toBe(204);
    expect((await planOwn(planId)).status).toBe(403);
    expect((await solo.call("DELETE", `/me/coaches/${coach.id}`)).status).toBe(204);
    expect((await planOwn(planId)).status).toBe(201);
  });

  it("keeps each plan when switching: the client sees the one they train with", async () => {
    await goSolo();
    expect((await planOwn()).status).toBe(201);
    const { token } = (await (await coach.call("POST", "/invites", {})).json()) as {
      token: string;
    };
    await solo.call("POST", "/invites/accept", { token });
    expect((await plan(coach, solo.id, "Ana's block")).status).toBe(201);
    const mine = async () =>
      (await (await solo.call("GET", `/clients/${solo.id}/assignment?date=${TODAY}`)).json()) as {
        assignment: { planTitle: string } | null;
      };
    expect((await mine()).assignment?.planTitle).toBe("Ana's block");
    await solo.call("PUT", "/me/training-with", { coachId: solo.id });
    expect((await mine()).assignment?.planTitle).toBe("My training");
    // The coach still sees their own plan for the client, so the switch shows nothing to them.
    const coachView = await coach.call("GET", `/clients/${solo.id}/assignment?date=${TODAY}`);
    expect(await coachView.json()).toMatchObject({ assignment: { planTitle: "Ana's block" } });
  });

  it("hides history from a coach until the invite is accepted, then shows it", async () => {
    await goSolo();
    const planId = await ownPlan();
    await planOwn(planId);
    await setTargets();
    const entryId = uuidv7();
    const sync = await solo.call("POST", "/sync", {
      records: [
        {
          kind: "foodEntry",
          id: entryId,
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
      `/clients/${solo.id}/assignment?date=${TODAY}`,
      `/clients/${solo.id}/nutrition/targets?date=${TODAY}`,
      `/clients/${solo.id}/nutrition/entries?from=${TODAY}&to=${TODAY}`,
    ];

    // Invited, not yet accepted: the coach sees nothing.
    const invite = await coach.call("POST", "/invites", {});
    const { token } = (await invite.json()) as { token: string };
    for (const path of history) expect((await coach.call("GET", path)).status).toBe(403);
    expect(await (await coach.call("GET", "/coach/clients")).json()).toEqual([]);

    // Accepted: everything logged before is visible.
    expect((await solo.call("POST", "/invites/accept", { token })).status).toBe(200);
    for (const path of history) expect((await coach.call("GET", path)).status).toBe(200);
    const entries = await coach.call("GET", history[2]!);
    expect(await entries.json()).toMatchObject({ entries: [{ id: entryId, kcal: 389 }] });
    // The coach plans their own calendar: the client's own plan stays theirs, for when they
    // switch back to it, and solo writes wait until they do.
    const overview = await coach.call("GET", history[0]!);
    expect(await overview.json()).toEqual({ assignment: null });
    expect((await planOwn(planId)).status).toBe(403);
  });
});
