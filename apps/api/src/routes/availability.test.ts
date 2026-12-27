import { BigNumber } from "@formfuel/db/orm-client";
import { GYM_LIMITS, uuidv7 } from "@formfuel/shared";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// Exercise availability by gym: a person names their gyms (/me/gyms), the client writes each
// exercise's gyms through /sync; they and their active coach read both.

const { models, person, signedOut } = useTestApp();
type Person = Awaited<ReturnType<typeof person>>;

interface Gym {
  id: string;
  name: string;
}
interface ListBody {
  gyms: Gym[];
  exercises: { exerciseId: string; name: string; gymIds: string[]; notGymIds: string[] }[];
}

const availability = (
  id: string,
  gymIds: string[],
  notGymIds: string[] = [],
  updatedAt = "2026-12-08T10:00:00.000Z",
) => ({ kind: "exerciseAvailability", id, gymIds, notGymIds, updatedAt });

const sync = (who: Person, ...records: unknown[]) => who.call("POST", "/sync", { records });
const statusesOf = async (res: Response) =>
  ((await res.json()) as { results: { status: string }[] }).results.map((row) => row.status);
const list = (who: Person, client: Person) =>
  who.call("GET", `/clients/${client.id}/exercise-availability`);
const listBody = async (who: Person, client: Person) =>
  (await (await list(who, client)).json()) as ListBody;
const addGym = async (who: Person, name: string) =>
  (await (await who.call("POST", "/me/gyms", { name })).json()) as Gym;
const gymsOf = (who: Person) => models.Gym.select("name").where({ userId: who.id }).all();
const codeOf = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;
const link = (coach: Person, client: Person, status: "active" | "invited" | "ended") =>
  models.CoachClient.create({ coachId: coach.id, clientId: client.id, status });
const addExercise = async (name: string, ownerCoachId: string | null = null) =>
  (
    await models.Exercise.select("id").create({
      name,
      category: "strength",
      equipment: "machine",
      primaryMuscles: ["quads"],
      ownerCoachId,
    })
  ).id;

describe("exercise availability API", () => {
  it("lets only the client and their active coach read it", async () => {
    const [client, other, coach, invited, ended, stranger] = await Promise.all([
      person(),
      person(),
      person(),
      person(),
      person(),
      person(),
    ]);
    await link(coach, client, "active");
    await link(invited, client, "invited");
    await link(ended, client, "ended");
    await link(stranger, other, "active");

    expect((await signedOut("GET", `/clients/${client.id}/exercise-availability`)).status).toBe(
      401,
    );
    expect((await list(client, client)).status).toBe(200);
    expect((await list(coach, client)).status).toBe(200);
    for (const who of [invited, ended, stranger, other]) {
      expect((await list(who, client)).status).toBe(403);
    }
  });

  it("stores the caller's own gyms per exercise, and the coach reads them", async () => {
    const [client, other, coach] = await Promise.all([person(), person(), person()]);
    await link(coach, client, "active");
    const squat = await addExercise("Hack Squat");
    const park = await addGym(client, "  Labrador   Park ");
    const home = await addGym(client, "Home");
    expect(park.name).toBe("Labrador Park");
    const res = await sync(client, availability(squat, [park.id], [home.id]));
    expect(await res.json()).toEqual({
      results: [{ kind: "exerciseAvailability", id: squat, status: "applied" }],
    });

    // Another client's record on the same exercise is their own and doesn't touch this one.
    const theirs = await addGym(other, "Condo gym");
    await sync(other, availability(squat, [theirs.id]));
    const body = await listBody(coach, client);
    expect(body.gyms).toEqual([park, home]);
    expect(body.exercises).toEqual([
      {
        exerciseId: squat,
        name: "Hack Squat",
        primaryMuscles: ["quads"],
        gymIds: [park.id],
        notGymIds: [home.id],
        updatedAt: "2026-12-08T10:00:00.000Z",
      },
    ]);
  });

  it("drops gym ids that aren't the client's, and skips deleted gyms on read", async () => {
    const [client, other] = await Promise.all([person(), person()]);
    const squat = await addExercise("Hack Squat");
    const park = await addGym(client, "Labrador Park");
    const home = await addGym(client, "Home");
    const theirs = await addGym(other, "Condo gym");
    await sync(client, availability(squat, [park.id, theirs.id], [home.id]));
    expect((await client.call("DELETE", `/me/gyms/${home.id}`)).status).toBe(204);
    const body = await listBody(client, client);
    expect(body.gyms).toEqual([park]);
    expect(body.exercises[0]).toMatchObject({ gymIds: [park.id], notGymIds: [] });
  });

  it("lists every exercise in the client's plans and logged history", async () => {
    const [client, other, coach] = await Promise.all([person(), person(), person()]);
    const [squat, press, sled, removed, othersOwn] = await Promise.all([
      addExercise("Hack Squat"),
      addExercise("Leg Press"),
      addExercise("Coach Sled", coach.id),
      addExercise("Removed Set"),
      addExercise("Someone Else's"),
    ]);
    const addPlan = async (exerciseId: string, forClientId: string | null) => {
      const plan = await models.Plan.create({ ownerId: coach.id, title: "Plan", forClientId });
      const day = await models.PlanDay.create({ planId: plan.id, position: 0, title: "Day" });
      await models.PlanExercise.create({
        planDayId: day.id,
        exerciseId,
        position: 0,
        restSeconds: 60,
      });
      return plan.id;
    };
    await addPlan(press, client.id);
    // A plan assigned directly (no client copy) counts too.
    const direct = await addPlan(squat, null);
    await models.Assignment.create({ planId: direct, clientId: client.id, coachId: coach.id });
    await addPlan(othersOwn, other.id);

    const now = new Date();
    const sessionId = uuidv7();
    await models.WorkoutSession.create({
      id: sessionId,
      clientId: client.id,
      planDayTitle: "Day",
      localDate: "2026-12-07",
      startedAt: now,
      updatedAt: now,
    });
    const set = (exerciseId: string, position: number, deletedAt: Date | null) =>
      models.LoggedSet.create({
        id: uuidv7(),
        sessionId,
        exerciseId,
        exercisePosition: 0,
        position,
        setType: "working",
        loadKg: new BigNumber(100),
        reps: 5,
        completedAt: now,
        updatedAt: now,
        deletedAt,
      });
    await set(sled, 1, null);
    await set(sled, 2, null);
    await set(removed, 3, now);

    const body = await listBody(client, client);
    expect(body.exercises.map((row) => [row.name, row.gymIds])).toEqual([
      ["Coach Sled", []],
      ["Hack Squat", []],
      ["Leg Press", []],
    ]);
  });

  it("keeps the latest change, replays as stale, and a clear syncs too", async () => {
    const client = await person();
    const squat = await addExercise("Hack Squat");
    const park = await addGym(client, "Labrador Park");
    const first = availability(squat, [park.id], [], "2026-12-08T10:00:00Z");
    expect(await statusesOf(await sync(client, first))).toEqual(["applied"]);
    expect(await statusesOf(await sync(client, first))).toEqual(["stale"]);
    const older = availability(squat, [], [park.id], "2026-12-08T09:00:00Z");
    expect(await statusesOf(await sync(client, older))).toEqual(["stale"]);
    const clear = availability(squat, [], [], "2026-12-08T11:00:00Z");
    expect(await statusesOf(await sync(client, clear))).toEqual(["applied"]);
    // Cleared: still listed (empty), so every device learns of the clear.
    const body = await listBody(client, client);
    expect(body.exercises.map((row) => [row.gymIds, row.notGymIds])).toEqual([[[], []]]);
  });

  it("stores one row when the same new record arrives several times at once", async () => {
    const client = await person();
    const squat = await addExercise("Hack Squat");
    const park = await addGym(client, "Labrador Park");
    const record = availability(squat, [park.id]);
    const answers = await Promise.all(
      Array.from({ length: 5 }, async () => statusesOf(await sync(client, record))),
    );
    expect(answers.flat().toSorted()).toEqual(["applied", "stale", "stale", "stale", "stale"]);
  });

  it("answers a free-text record from an older build as stale", async () => {
    const client = await person();
    const id = await addExercise("Hack Squat");
    const old = {
      kind: "exerciseAvailability",
      id,
      text: "Home",
      updatedAt: "2026-12-08T10:00:00Z",
    };
    expect(await statusesOf(await sync(client, old))).toEqual(["stale"]);
    expect(await models.ExerciseAvailability.where({ clientId: client.id }).first()).toBeNull();
  });

  it("refuses unknown exercises and other coaches' custom ones", async () => {
    const [client, coach, ended, stranger] = await Promise.all([
      person(),
      person(),
      person(),
      person(),
    ]);
    await link(coach, client, "active");
    await link(ended, client, "ended");
    const res = await sync(
      client,
      availability(uuidv7(), []),
      availability(await addExercise("Secret", stranger.id), []),
      availability(await addExercise("Sled", coach.id), []),
      availability(await addExercise("Old Sled", ended.id), []),
    );
    expect(await statusesOf(res)).toEqual(["forbidden", "forbidden", "applied", "applied"]);
  });
});

describe("gyms API", () => {
  it("needs a signed-in user", async () => {
    expect((await signedOut("POST", "/me/gyms")).status).toBe(401);
  });

  it("adds, renames and removes the caller's own gyms", async () => {
    const client = await person();
    const created = await client.call("POST", "/me/gyms", { name: "Home" });
    expect(created.status).toBe(201);
    const gym = (await created.json()) as Gym;
    const renamed = await client.call("PATCH", `/me/gyms/${gym.id}`, { name: "Home gym" });
    expect(await renamed.json()).toEqual({ id: gym.id, name: "Home gym" });
    expect((await client.call("DELETE", `/me/gyms/${gym.id}`)).status).toBe(204);
    expect(await gymsOf(client)).toEqual([]);
  });

  it("never lets one person rename or remove another's gym", async () => {
    const [client, other] = await Promise.all([person(), person()]);
    const gym = await addGym(client, "Home");
    expect((await other.call("PATCH", `/me/gyms/${gym.id}`, { name: "Mine" })).status).toBe(404);
    expect((await other.call("DELETE", `/me/gyms/${gym.id}`)).status).toBe(404);
    expect(await gymsOf(client)).toEqual([{ name: "Home" }]);
  });

  it("refuses a repeated name (any case), blank names and more than the limit", async () => {
    const [client, other] = await Promise.all([person(), person()]);
    await addGym(client, "Home");
    const repeat = await client.call("POST", "/me/gyms", { name: "home" });
    expect(repeat.status).toBe(409);
    expect(await codeOf(repeat)).toBe("gym_exists");
    // Another person can use the same name.
    expect((await other.call("POST", "/me/gyms", { name: "Home" })).status).toBe(201);
    expect((await client.call("POST", "/me/gyms", { name: "   " })).status).toBe(422);
    for (let i = 1; i < GYM_LIMITS.maxPerUser; i++) await addGym(client, `Gym ${i}`);
    expect(await codeOf(await client.call("POST", "/me/gyms", { name: "One more" }))).toBe(
      "too_many_gyms",
    );
  });
});
