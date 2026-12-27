import { uuidv7 } from "@formfuel/shared";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// What a coach sets for a client (PRD §12): training and rest targets, the tracking level and meal
// picks. Each coach keeps their own; the client sees those of the plan they train with.

const { link, models, person, signedOut } = useTestApp();
type Person = Awaited<ReturnType<typeof person>>;

const DATE = "2026-11-30";
const TRAINING = { kcal: 2600, proteinG: 180, carbsG: 310.5, fatG: 70 };
const REST = { kcal: 2150, proteinG: 180, carbsG: 200, fatG: 70 };
const TARGETS = { effectiveFrom: "2026-11-01", training: TRAINING, rest: REST };
const PICK = { name: "Chicken and rice", kcal: 600, proteinG: 40, carbsG: 70, fatG: 15.5 };

const nutrition = (client: Person, path: string) => `/clients/${client.id}/nutrition/${path}`;
const dayPath = (client: Person, date = DATE) => nutrition(client, `targets?date=${date}`);
interface Day {
  hasWorkout: boolean;
  scheduled: boolean;
  dayType: string;
  training: { id: string; kcal: number } | null;
  rest: { id: string; kcal: number } | null;
  activeTarget: { kcal: number } | null;
  level: string;
  picks: { id: string; name: string }[];
}
const day = async (who: Person, client: Person, date?: string) => {
  const res = await who.call("GET", dayPath(client, date));
  expect(res.status).toBe(200);
  return (await res.json()) as Day;
};

/** A client with an active coach. */
async function coached() {
  const [client, coach] = await Promise.all([person(), person({ isCoach: true })]);
  await link(coach, client, "active");
  return { client, coach };
}

describe("who may read and set nutrition targets", () => {
  it("needs a signed-in user", async () => {
    const client = await person();
    expect((await signedOut("GET", "/clients")).status).toBe(401);
    expect((await signedOut("GET", dayPath(client))).status).toBe(401);
    for (const [method, path, body] of [
      ["PUT", "targets", TARGETS],
      ["PUT", "level", { level: "portions" }],
      ["POST", "picks", PICK],
      ["DELETE", `picks/${uuidv7()}`, undefined],
    ] as const) {
      expect((await signedOut(method, nutrition(client, path), body)).status).toBe(401);
    }
  });

  it("lets the active coach set them, and the client only read", async () => {
    const { client, coach } = await coached();
    const [other, invited, ended, stranger] = await Promise.all([
      person(),
      person({ isCoach: true }),
      person({ isCoach: true }),
      person({ isCoach: true }),
    ]);
    await link(invited, client, "invited");
    await link(ended, client, "ended");
    await link(stranger, other, "active");
    const added = await coach.call("POST", nutrition(client, "picks"), PICK);
    const pick = (await added.json()) as { id: string };

    for (const who of [client, coach]) await day(who, client);
    for (const who of [other, invited, ended, stranger]) {
      expect((await who.call("GET", dayPath(client))).status).toBe(403);
    }
    for (const who of [client, other, invited, ended, stranger]) {
      expect((await who.call("PUT", nutrition(client, "targets"), TARGETS)).status).toBe(403);
      expect((await who.call("PUT", nutrition(client, "level"), { level: "full" })).status).toBe(
        403,
      );
      expect((await who.call("POST", nutrition(client, "picks"), PICK)).status).toBe(403);
      expect((await who.call("DELETE", nutrition(client, `picks/${pick.id}`))).status).toBe(403);
    }
    expect(await day(client, client)).toMatchObject({
      training: null,
      rest: null,
      level: "calories_protein",
      picks: [{ id: pick.id }],
    });
  });

  it("lists only a coach's active clients", async () => {
    const { client, coach } = await coached();
    const [past, invitee] = await Promise.all([person(), person()]);
    await link(coach, past, "ended");
    await link(coach, invitee, "invited");
    expect((await client.call("GET", "/clients")).status).toBe(403);
    const res = await coach.call("GET", "/clients");
    expect(await res.json()).toMatchObject({ clients: [{ id: client.id }] });
  });
});

describe("targets", () => {
  it("uses the rest target until the client trains that day", async () => {
    const { client, coach } = await coached();
    const res = await coach.call("PUT", nutrition(client, "targets"), TARGETS);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ date: "2026-11-01", training: TRAINING, rest: REST });
    expect(await day(client, client)).toMatchObject({
      hasWorkout: false,
      dayType: "rest",
      activeTarget: REST,
    });

    const now = new Date();
    const addSession = (deletedAt: Date | null) =>
      models.WorkoutSession.create({
        id: uuidv7(),
        clientId: client.id,
        planDayTitle: "Day",
        localDate: DATE,
        startedAt: now,
        updatedAt: now,
        deletedAt,
      });
    await addSession(now);
    expect((await day(client, client)).hasWorkout).toBe(false);
    await addSession(null);
    expect(await day(client, client)).toMatchObject({
      hasWorkout: true,
      dayType: "training",
      activeTarget: TRAINING,
    });
    expect((await day(client, client, "2026-12-01")).dayType).toBe("rest");
  });

  it("makes a date on the coach's calendar a training day", async () => {
    const { client, coach } = await coached();
    const plan = await models.Plan.create({
      ownerId: coach.id,
      title: "Calendar",
      forClientId: client.id,
    });
    const planDay = await models.PlanDay.create({ planId: plan.id, position: 0, title: "Day" });
    const assignment = await models.Assignment.create({
      planId: plan.id,
      clientId: client.id,
      coachId: coach.id,
      scheduleMode: "calendar",
    });
    const schedule = (localDate: string, planDayId: string | null) =>
      models.ScheduledWorkout.create({
        id: uuidv7(),
        assignmentId: assignment.id,
        planDayId,
        dayTitle: "Day",
        localDate,
      });
    await schedule(DATE, planDay.id);
    // Its workout was deleted from the plan.
    await schedule("2026-12-01", null);
    for (const who of [client, coach]) {
      expect(await day(who, client)).toMatchObject({ scheduled: true, dayType: "training" });
      expect(await day(who, client, "2026-12-01")).toMatchObject({
        scheduled: false,
        dayType: "rest",
      });
    }
    // Another active coach's view follows their own calendar, not this one.
    const second = await person({ isCoach: true });
    await link(second, client, "active");
    expect((await day(second, client)).scheduled).toBe(false);

    // Only a calendar the client is on now counts: not a queued, rotation or ended plan.
    const current = { queued: false, scheduleMode: "calendar", endedAt: null } as const;
    for (const change of [
      { queued: true },
      { scheduleMode: "rotation" },
      { endedAt: new Date() },
    ] as const) {
      const update = models.Assignment.where({ id: assignment.id });
      await update.updateFirst({ ...current, ...change });
      expect((await day(coach, client)).scheduled).toBe(false);
      await update.updateFirst(current);
      expect((await day(coach, client)).scheduled).toBe(true);
    }
  });

  it("replaces a target set for the same date, and keeps the earlier ones", async () => {
    const { client, coach } = await coached();
    const set = (body: unknown) => coach.call("PUT", nutrition(client, "targets"), body);
    await set(TARGETS);
    const first = await day(coach, client);
    // Only the training target changes; saved twice at once, it is still one row.
    const change = { effectiveFrom: "2026-11-01", training: { ...TRAINING, kcal: 2700 } };
    const saves = await Promise.all([set(change), set(change)]);
    expect(saves.map((res) => res.status)).toEqual([200, 200]);
    expect(await day(coach, client)).toMatchObject({
      training: { id: first.training!.id, kcal: 2700 },
      rest: { id: first.rest!.id, kcal: 2150 },
    });

    await set({ effectiveFrom: "2026-12-01", rest: { ...REST, kcal: 2000 } });
    expect((await day(client, client, "2026-11-30")).rest?.kcal).toBe(2150);
    expect(await day(client, client, "2026-12-01")).toMatchObject({
      training: { kcal: 2700 },
      rest: { kcal: 2000 },
    });
    expect((await day(client, client, "2026-10-31")).rest).toBeNull();
  });

  it("keeps each coach's own, and shows the client those they train with", async () => {
    const { client, coach } = await coached();
    const second = await person({ isCoach: true });
    await link(second, client, "active");
    await coach.call("PUT", nutrition(client, "targets"), TARGETS);
    await coach.call("PUT", nutrition(client, "level"), { level: "portions" });
    await second.call("PUT", nutrition(client, "targets"), {
      ...TARGETS,
      rest: { ...REST, kcal: 1900 },
    });
    await second.call("POST", nutrition(client, "picks"), PICK);

    expect(await day(coach, client)).toMatchObject({
      rest: { kcal: 2150 },
      level: "portions",
      picks: [],
    });
    expect(await day(second, client)).toMatchObject({
      rest: { kcal: 1900 },
      level: "calories_protein",
      picks: [{ name: PICK.name }],
    });
    for (const [who, kcal] of [
      [coach, 2150],
      [second, 1900],
    ] as const) {
      const res = await client.call("PUT", "/me/training-with", { coachId: who.id });
      expect(res.status).toBe(204);
      expect((await day(client, client)).rest?.kcal).toBe(kcal);
    }
  });

  it("shows no targets to a client nobody plans for", async () => {
    const client = await person();
    expect(await day(client, client)).toEqual({
      date: DATE,
      hasWorkout: false,
      scheduled: false,
      dayType: "rest",
      training: null,
      rest: null,
      activeTarget: null,
      level: "calories_protein",
      picks: [],
    });
  });

  it("refuses a bad date, and targets that are missing or negative", async () => {
    const { client, coach } = await coached();
    expect((await coach.call("GET", dayPath(client, "not-a-date"))).status).toBe(422);
    for (const body of [
      { effectiveFrom: DATE },
      { effectiveFrom: DATE, training: { ...TRAINING, kcal: -100 } },
    ]) {
      expect((await coach.call("PUT", nutrition(client, "targets"), body)).status).toBe(422);
    }
  });
});

describe("tracking level", () => {
  it("is set by the coach, or by the client in solo mode", async () => {
    const { client, coach } = await coached();
    const path = nutrition(client, "level");
    expect((await coach.call("PUT", path, { level: "lots" })).status).toBe(422);
    for (const level of ["check_in", "full"]) {
      const res = await coach.call("PUT", path, { level });
      expect(await res.json()).toEqual({ level });
      expect((await day(client, client)).level).toBe(level);
      expect((await day(coach, client)).level).toBe(level);
    }

    const solo = await person();
    expect((await solo.call("PATCH", "/me", { selfCoached: true })).status).toBe(200);
    const own = await solo.call("PUT", nutrition(solo, "level"), { level: "full" });
    expect(own.status).toBe(200);
    expect((await day(solo, solo)).level).toBe("full");
  });
});

describe("meal picks", () => {
  it("are added and removed by the coach, and the client sees them", async () => {
    const { client, coach } = await coached();
    const path = nutrition(client, "picks");
    expect((await coach.call("POST", path, { ...PICK, name: " " })).status).toBe(422);
    expect((await coach.call("POST", path, { ...PICK, kcal: 1.5 })).status).toBe(422);

    const res = await coach.call("POST", path, PICK);
    expect(res.status).toBe(201);
    const pick = (await res.json()) as { id: string };
    expect(pick).toEqual({ id: pick.id, ...PICK });
    await coach.call("POST", path, { ...PICK, name: "Yogurt" });
    expect((await day(client, client)).picks).toEqual([
      pick,
      expect.objectContaining({ name: "Yogurt" }),
    ]);

    // Another of the client's active coaches can't remove it.
    const second = await person({ isCoach: true });
    await link(second, client, "active");
    expect((await second.call("DELETE", `${path}/${pick.id}`)).status).toBe(404);
    expect((await coach.call("DELETE", `${path}/${pick.id}`)).status).toBe(204);
    expect((await coach.call("DELETE", `${path}/${pick.id}`)).status).toBe(404);
    expect((await day(coach, client)).picks.map((row) => row.name)).toEqual(["Yogurt"]);
  });

  it("are capped at 20 per client", async () => {
    const { client, coach } = await coached();
    const add = () => coach.call("POST", nutrition(client, "picks"), PICK);
    for (let i = 0; i < 20; i++) expect((await add()).status).toBe(201);
    expect((await add()).status).toBe(409);
  });
});
