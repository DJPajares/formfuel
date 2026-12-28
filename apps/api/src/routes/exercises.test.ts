import { BigNumber } from "@formfuel/db/orm-client";
import { uuidv7 } from "@formfuel/shared";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// The exercise library, coaches' custom exercises (PRD §7.1), and what a client logged last time.
// Test files share one library, so tests look only for the exercises they added.

const { exercise: addExercise, link, models, person, signedOut } = useTestApp();
type Person = Awaited<ReturnType<typeof person>>;
const newCoach = () => person({ isCoach: true });

const LANDMINE = {
  name: "  Landmine Press ",
  primaryMuscles: ["frontDelts", "frontDelts"],
  secondaryMuscles: ["triceps", "frontDelts"],
  equipment: "barbell",
  defaultCues: ["Press up and away", "  "],
  videoUrl: "",
};
interface Exercise {
  id: string;
  name: string;
  category: string;
  defaultCues: string[];
  isCustom: boolean;
}

const create = async (who: Person, patch: Record<string, unknown> = {}) => {
  const res = await who.call("POST", "/exercises", { ...LANDMINE, ...patch });
  expect(res.status).toBe(201);
  return (await res.json()) as Exercise;
};
const list = async (who: Person, query = "") =>
  (await (await who.call("GET", `/exercises${query}`)).json()) as {
    exercises: Exercise[];
    recentIds: string[];
  };
const recentOf = async (who: Person) => (await list(who, "?recent=1")).recentIds;
const stored = (id: string) => models.Exercise.first({ id });

const newPlan = async (who: Person) => {
  const res = await who.call("POST", "/plans", { title: "Push" });
  return ((await res.json()) as { id: string }).id;
};
const savePlan = (who: Person, planId: string, exerciseIds: string[]) =>
  who.call("PUT", `/plans/${planId}`, {
    title: "Push",
    description: null,
    weeklyTarget: null,
    days: [
      {
        title: "Day 1",
        description: null,
        exercises: exerciseIds.map((exerciseId) => ({
          exerciseId,
          restSeconds: 90,
          cues: [],
          sets: [
            { setType: "working", repMin: 8, repMax: 10, targetLoadKg: null, targetRir: null },
          ],
        })),
      },
    ],
  });

const at = (time: string) => new Date(`2026-11-30T${time}Z`);
const addSession = async (
  client: Person,
  completedAt: Date | null,
  more: { localDate?: string; deletedAt?: Date } = {},
) => {
  const id = uuidv7();
  await models.WorkoutSession.create({
    id,
    clientId: client.id,
    localDate: "2026-11-30",
    startedAt: at("01:00:00"),
    completedAt,
    updatedAt: at("04:00:00"),
    ...more,
  });
  return id;
};
const addSet = (
  sessionId: string,
  exerciseId: string,
  position: number,
  more: {
    reps?: number;
    exercisePosition?: number;
    setType?: "warmup";
    deletedAt?: Date;
    swappedFromExerciseId?: string;
  } = {},
) =>
  models.LoggedSet.create({
    id: uuidv7(),
    sessionId,
    exerciseId,
    exercisePosition: 0,
    position,
    setType: "working",
    loadKg: new BigNumber(42.5),
    reps: 8,
    completedAt: at("01:30:00"),
    updatedAt: at("01:30:00"),
    ...more,
  });

describe("custom exercises", () => {
  it("need a signed-in coach for every write", async () => {
    const [coach, client] = await Promise.all([newCoach(), person()]);
    const path = `/exercises/${await addExercise("Sled", coach.id)}`;
    expect((await signedOut("GET", "/exercises")).status).toBe(401);
    for (const [method, url, body] of [
      ["POST", "/exercises", LANDMINE],
      ["PUT", path, LANDMINE],
      ["DELETE", path, undefined],
    ] as const) {
      expect((await signedOut(method, url, body)).status).toBe(401);
      expect((await client.call(method, url, body)).status).toBe(403);
    }
  });

  it("are stored normalized, and only their coach lists them", async () => {
    const [coach, other, client] = await Promise.all([newCoach(), newCoach(), person()]);
    await link(coach, client, "active");
    const created = await create(coach);
    expect(created).toEqual({
      id: created.id,
      name: "Landmine Press",
      primaryMuscles: ["frontDelts"],
      secondaryMuscles: ["triceps"],
      equipment: "barbell",
      category: "strength",
      imagePath: null,
      videoUrl: null,
      animationClip: null,
      defaultCues: ["Press up and away"],
      isCustom: true,
    });
    expect((await list(coach)).exercises).toContainEqual(created);
    // A client only meets a coach's exercise through an assigned plan, never in the library.
    for (const who of [other, client]) {
      expect((await list(who)).exercises.map((e) => e.id)).not.toContain(created.id);
    }
  });

  it("refuses invalid exercises", async () => {
    const coach = await newCoach();
    for (const patch of [
      { name: "   " },
      { primaryMuscles: [] },
      { primaryMuscles: ["neck"] },
      { equipment: "rowingMachine" },
      { category: "invalid-category" },
      { videoUrl: "http://youtube.com/watch?v=abcdefghijk" },
      { videoUrl: "https://example.com/page" },
      // Library clip names are for seeded exercises only.
      { videoUrl: "pull-up.mp4" },
      { defaultCues: Array.from({ length: 9 }, () => "cue") },
    ]) {
      const res = await coach.call("POST", "/exercises", { ...LANDMINE, ...patch });
      expect({ patch, status: res.status }).toEqual({ patch, status: 422 });
    }
    await create(coach, { videoUrl: "https://youtu.be/dQw4w9WgXcQ" });
  });

  it("can be edited by their own coach only, and the library by nobody", async () => {
    const [coach, other] = await Promise.all([newCoach(), newCoach()]);
    const created = await create(coach);
    const before = await stored(created.id);
    const edit = { ...LANDMINE, category: "warmup", defaultCues: ["Lock out overhead"] };
    const saved = await coach.call("PUT", `/exercises/${created.id}`, edit);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({
      ...created,
      category: "warmup",
      defaultCues: ["Lock out overhead"],
    });
    const after = await stored(created.id);
    expect(after!.updatedAt.getTime()).toBeGreaterThan(before!.updatedAt.getTime());

    const library = await addExercise("Back Squat");
    for (const [who, id] of [
      [other, created.id],
      [coach, library],
    ] as const) {
      const untouched = await stored(id);
      expect((await who.call("PUT", `/exercises/${id}`, edit)).status).toBe(404);
      expect((await who.call("DELETE", `/exercises/${id}`)).status).toBe(404);
      expect(await stored(id)).toEqual(untouched);
    }
  });

  it("can be deleted only while no plan uses them", async () => {
    const [coach, other] = await Promise.all([newCoach(), newCoach()]);
    const [created, squat] = [await create(coach), await addExercise("Back Squat")];
    const planId = await newPlan(coach);
    expect((await savePlan(coach, planId, [created.id])).status).toBe(200);
    // Another coach can't put it in a plan.
    expect((await savePlan(other, await newPlan(other), [created.id])).status).toBe(422);

    const refused = await coach.call("DELETE", `/exercises/${created.id}`);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "exercise_in_use" } });
    expect(await stored(created.id)).not.toBeNull();

    await savePlan(coach, planId, [squat]);
    expect((await coach.call("DELETE", `/exercises/${created.id}`)).status).toBe(204);
    expect(await stored(created.id)).toBeNull();
  });

  it("can't be deleted once logged, performed or swapped from", async () => {
    const [coach, client] = await Promise.all([newCoach(), person()]);
    const performed = await addExercise("Performed", coach.id);
    const swappedFrom = await addExercise("Swapped from", coach.id);
    const sessionId = await addSession(client, null);
    await addSet(sessionId, performed, 0, { deletedAt: at("02:00:00") });
    await addSet(sessionId, await addExercise("Back Squat"), 1, {
      swappedFromExerciseId: swappedFrom,
    });
    for (const id of [performed, swappedFrom]) {
      expect((await coach.call("DELETE", `/exercises/${id}`)).status).toBe(409);
      expect(await stored(id)).not.toBeNull();
    }
  });
});

describe("listing exercises", () => {
  it("gives the library and the caller's own by name, without retired ones", async () => {
    const coach = await newCoach();
    const tag = uuidv7();
    const own = await addExercise(`${tag} B`, coach.id);
    const last = await addExercise(`${tag} C`);
    const first = await addExercise(`${tag} A`);
    const retired = await addExercise(`${tag} D`);
    await models.Exercise.where({ id: retired }).updateFirst({ retiredAt: new Date() });
    const { exercises, recentIds } = await list(coach, `?q=${tag}`);
    expect(exercises.map((e) => [e.id, e.isCustom])).toEqual([
      [first, false],
      [own, true],
      [last, false],
    ]);
    expect(recentIds).toEqual([]);
  });

  it("searches names in any letter case, and takes % and _ as they are", async () => {
    const coach = await newCoach();
    const percent = await addExercise("50% Squat", coach.id);
    const plain = await addExercise("500 Squat", coach.id);
    const search = async (q: string) => {
      const { exercises } = await list(coach, `?q=${encodeURIComponent(q)}`);
      return exercises
        .filter((e) => e.isCustom)
        .map((e) => e.id)
        .toSorted();
    };
    expect(await search("SQUAT")).toEqual([percent, plain].toSorted());
    expect(await search("50% s")).toEqual([percent]);
    expect(await search("50_")).toEqual([]);
    expect(await search("\\")).toEqual([]);
  });

  it("lists as recent the exercises in the caller's own plans, last saved plan first", async () => {
    const [coach, other] = await Promise.all([newCoach(), newCoach()]);
    const [squat, press, theirs] = await Promise.all([
      addExercise("Back Squat"),
      addExercise("Press", coach.id),
      addExercise("Secret", other.id),
    ]);
    expect(await recentOf(coach)).toEqual([]);
    const [first, second] = [await newPlan(coach), await newPlan(coach)];
    await savePlan(coach, first, [squat, squat]);
    await savePlan(coach, second, [press, squat]);
    await savePlan(other, await newPlan(other), [theirs]);
    expect(await recentOf(coach)).toEqual([press, squat]);
    expect(await recentOf(other)).toEqual([theirs]);
    await savePlan(coach, first, [squat]);
    expect(await recentOf(coach)).toEqual([squat, press]);
  });

  it("lists at most 12 as recent", async () => {
    const coach = await newCoach();
    const ids = await Promise.all(Array.from({ length: 13 }, (_, i) => addExercise(`Ex ${i}`)));
    await savePlan(coach, await newPlan(coach), ids);
    expect(await recentOf(coach)).toEqual(ids.slice(0, 12));
  });
});

const last = (who: Person, client: Person, exerciseId: string) =>
  who.call("GET", `/clients/${client.id}/exercises/${exerciseId}/last`);

describe("what a client logged last time", () => {
  it("is only for the client's active coach", async () => {
    const [client, other, coach, ended, invited] = await Promise.all([
      person(),
      person(),
      newCoach(),
      newCoach(),
      newCoach(),
    ]);
    await link(coach, client, "active");
    await link(ended, client, "ended");
    await link(invited, client, "invited");
    const squat = await addExercise("Back Squat");
    expect((await signedOut("GET", `/clients/${client.id}/exercises/${squat}/last`)).status).toBe(
      401,
    );
    // The client too, unless they're in solo mode (solo.test.ts).
    for (const who of [client, other, ended, invited]) {
      expect((await last(who, client, squat)).status).toBe(403);
    }
    const res = await last(coach, client, squat);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ last: null });
  });

  it("is the sets of their last finished session with the exercise, in order", async () => {
    const [client, other, coach] = await Promise.all([person(), person(), newCoach()]);
    await link(coach, client, "active");
    const [squat, press] = [await addExercise("Back Squat"), await addExercise("Press")];

    const latest = await addSession(client, at("01:40:00"));
    await addSet(latest, squat, 0, { exercisePosition: 1, reps: 6 });
    await addSet(latest, squat, 1, { reps: 7 });
    await addSet(latest, squat, 0, { setType: "warmup" });
    await addSet(latest, squat, 2, { reps: 9, deletedAt: at("01:41:00") });
    await addSet(latest, press, 3, { reps: 10 });
    // Not these: an earlier session, and later ones that are open, deleted, without the exercise
    // or another client's.
    const skipped = await Promise.all([
      addSession(client, at("01:20:00"), { localDate: "2026-11-20" }),
      addSession(client, null),
      addSession(client, at("03:00:00"), { deletedAt: at("03:01:00") }),
      addSession(other, at("03:00:00")),
    ]);
    for (const sessionId of skipped) await addSet(sessionId, squat, 0, { reps: 1 });
    const without = await addSession(client, at("03:00:00"));
    await addSet(without, squat, 0, { deletedAt: at("03:01:00") });

    const sets = [
      { setType: "warmup", reps: 8, loadKg: 42.5, durationSeconds: null },
      { setType: "working", reps: 7, loadKg: 42.5, durationSeconds: null },
      { setType: "working", reps: 6, loadKg: 42.5, durationSeconds: null },
    ];
    expect(await (await last(coach, client, squat)).json()).toEqual({
      last: { localDate: "2026-11-30", sets },
    });
  });
});
