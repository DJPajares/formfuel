import { BigNumber } from "@formfuel/db/orm-client";
import { uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// DELETE /me: only ever the caller's account (PRD §3.6), and never someone else's history (PRD §5).

const NOW = new Date("2026-12-22T02:00:00.000Z");

const { calendar, callAs, exercise, link, models, person, signedOut } = useTestApp({
  now: () => NOW,
});

/** A finished workout of the client's, with a set of each exercise. */
async function workout(clientId: string, exerciseIds: string[], links: object = {}) {
  const id = uuidv7();
  const times = { completedAt: NOW, updatedAt: NOW };
  await models.WorkoutSession.select("id").create({
    id,
    clientId,
    localDate: "2026-12-20",
    startedAt: NOW,
    ...times,
    ...links,
  });
  await models.LoggedSet.createAndCount(
    exerciseIds.map((exerciseId, exercisePosition) => ({
      id: uuidv7(),
      sessionId: id,
      exerciseId,
      exercisePosition,
      position: 0,
      setType: "working" as const,
      reps: 5,
      loadKg: new BigNumber(50),
      ...times,
    })),
  );
  return id;
}

async function setup() {
  const [coachA, coachB] = [await person({ isCoach: true }), await person({ isCoach: true })];
  const [client1, client2] = [await person(), await person()];
  await link(coachA, client1, "active");
  await link(coachB, client2, "active");
  return { coachA: coachA.id, coachB: coachB.id, client1: client1.id, client2: client2.id };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

const deleteMe = async (as: string) => expect((await callAs("DELETE", "/me", as)).status).toBe(204);
const userExists = async (id: string) => (await models.User.first({ id })) !== null;
const sets = (clientId: string) =>
  models.LoggedSet.where((set) => set.session.some({ clientId })).all();

describe("DELETE /me", () => {
  it("needs a signed-in user", async () => {
    expect((await signedOut("DELETE", "/me")).status).toBe(401);
  });

  it("deletes only the caller, and their coach loses access", async () => {
    const squat = await exercise("Squat");
    await workout(s.client1, [squat]);
    await workout(s.client2, [squat]);
    // What their coach planned for them, and typed on the invite, is about them too.
    const { plan } = await calendar(s.client1, s.coachA, ["Legs"], squat);
    const invite = await models.Invite.select("id").create({
      coachId: s.coachA,
      tokenHash: uuidv7(),
      clientName: "Cam",
      expiresAt: NOW,
      acceptedAt: NOW,
      acceptedByUserId: s.client1,
    });

    await deleteMe(s.client1);

    expect(await userExists(s.client1)).toBe(false);
    for (const id of [s.client2, s.coachA, s.coachB]) expect(await userExists(id)).toBe(true);
    expect(await sets(s.client1)).toEqual([]);
    expect(await sets(s.client2)).toHaveLength(1);
    expect(await models.Plan.first({ id: plan.id })).toBeNull();
    expect((await models.Invite.first({ id: invite.id }))!.clientName).toBeNull();
    const path = `/clients/${s.client1}/sessions`;
    expect((await callAs("GET", path, s.coachA)).status).toBe(403);
  });

  it("starts empty when the same person signs in again", async () => {
    await deleteMe(s.coachA);
    const me = (await (await callAs("GET", "/me", s.coachA)).json()) as { isCoach: boolean };
    expect(me.isCoach).toBe(false);
  });

  it("keeps a client's logs when their coach leaves, and hides the coach's exercises", async () => {
    const [logged, swappedAway, given, unused] = [
      await exercise("Pause squat", s.coachA),
      await exercise("Front squat", s.coachA),
      await exercise("Tempo squat", s.coachA),
      await exercise("Box squat", s.coachA),
    ];
    await models.Exercise.where({ id: logged }).updateAndCount({
      videoUrl: "https://example.com/demo",
    });
    // On their calendar, so a set of it may still be waiting on their phone.
    const { assignmentId, plan } = await calendar(s.client1, s.coachA, ["Legs"], given);
    const planDayId = plan.days[0]!.id;
    const scheduled = await models.ScheduledWorkout.select("id").create({
      id: uuidv7(),
      assignmentId,
      planDayId,
      dayTitle: "Legs",
      localDate: "2026-12-20",
    });
    const sessionId = await workout(s.client1, [logged], {
      assignmentId,
      planDayId,
      scheduledWorkoutId: scheduled.id,
    });

    const leg = await exercise("Leg press");
    await workout(s.client1, [leg]);
    await models.LoggedSet.where({ exerciseId: leg }).updateAndCount({
      swappedFromExerciseId: swappedAway,
    });

    await deleteMe(s.coachA);

    expect(await models.WorkoutSession.first({ id: sessionId })).toMatchObject({
      assignmentId: null,
      planDayId: null,
      scheduledWorkoutId: null,
    });
    expect((await sets(s.client1)).map((set) => set.exerciseId).toSorted()).toEqual(
      [logged, leg].toSorted(),
    );
    expect(await models.Plan.first({ id: plan.id })).toBeNull();
    const retired = { ownerCoachId: null, retiredAt: NOW, defaultCues: [], videoUrl: null };
    expect(await models.Exercise.first({ id: logged })).toMatchObject({
      name: "Pause squat",
      ...retired,
    });
    for (const id of [swappedAway, given]) {
      expect(await models.Exercise.first({ id })).toMatchObject(retired);
    }
    expect(await models.Exercise.first({ id: unused })).toBeNull();
  });

  it("removes a retired exercise with the last person who logged it", async () => {
    const drill = await exercise("Pause squat", s.coachA);
    await workout(s.client1, [drill]);
    await workout(s.client2, [drill]);
    await deleteMe(s.coachA);
    await deleteMe(s.client1);
    expect(await models.Exercise.first({ id: drill })).not.toBeNull();
    await deleteMe(s.client2);
    expect(await models.Exercise.first({ id: drill })).toBeNull();
  });
});
