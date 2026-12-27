import type { LoggedSetRecord } from "@formfuel/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../create-app";
import {
  CLIENT_1,
  COACH_A,
  COACH_B,
  type MemoryExercise,
  memoryStore,
  testKeys,
  noServices,
} from "../test-support";

const EX_SQUAT = "0193a8f0-0000-7000-8000-000000000201";
const EX_B_CUSTOM = "0193a8f0-0000-7000-8000-000000000202";

const LIBRARY: MemoryExercise[] = [
  {
    id: EX_SQUAT,
    name: "Back Squat",
    primaryMuscles: ["quads", "glutes"],
    secondaryMuscles: [],
    equipment: "barbell",
    imagePath: null,
    videoUrl: null,
    animationClip: null,
    defaultCues: ["Brace"],
    ownerCoachId: null,
  },
  {
    id: EX_B_CUSTOM,
    name: "Coach B Secret Press",
    primaryMuscles: ["frontDelts"],
    secondaryMuscles: [],
    equipment: "dumbbell",
    imagePath: null,
    videoUrl: null,
    animationClip: null,
    defaultCues: [],
    ownerCoachId: COACH_B,
  },
];

const LANDMINE = {
  name: "  Landmine Press ",
  primaryMuscles: ["frontDelts", "frontDelts"],
  secondaryMuscles: ["triceps", "frontDelts"],
  equipment: "barbell",
  defaultCues: ["Press up and away", "  "],
  videoUrl: "",
};

async function create(app: ReturnType<typeof createApp>, headers: Record<string, string>) {
  const res = await app.request("/exercises", {
    method: "POST",
    headers,
    body: JSON.stringify(LANDMINE),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string } & Record<string, unknown>;
}

const withExercise = (exerciseIds: string[]) =>
  JSON.stringify({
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

const set = (id: string, exerciseId: string, swappedFromExerciseId: string | null) =>
  ({
    id,
    sessionId: "0193a8f0-0000-7000-8000-000000000300",
    exerciseId,
    exercisePosition: 0,
    position: 0,
    setType: "working",
    reps: 8,
    loadKg: 40,
    prescribedRepMin: null,
    prescribedRepMax: null,
    prescribedLoadKg: null,
    prescribedRir: null,
    swappedFromExerciseId,
  }) as unknown as LoggedSetRecord;

describe("custom exercises API", () => {
  let keys: Awaited<ReturnType<typeof testKeys>>;

  beforeAll(async () => {
    keys = await testKeys();
  });

  async function setup() {
    const mem = memoryStore(
      [],
      LIBRARY.map((e) => ({ ...e })),
    );
    for (const [id, isCoach] of [
      [COACH_A, true],
      [COACH_B, true],
      [CLIENT_1, false],
    ] as const) {
      mem.users.set(id, { id, displayName: id, unitPreference: "kg", isCoach });
    }
    const app = createApp({
      services: noServices,
      webOrigins: [],
      auth: { verifyToken: keys.verifyToken, store: mem.store },
    });
    const headers = async (id: string) => ({
      Authorization: `Bearer ${await keys.sign(id)}`,
      "Content-Type": "application/json",
    });
    return {
      app,
      mem,
      a: await headers(COACH_A),
      b: await headers(COACH_B),
      client: await headers(CLIENT_1),
    };
  }

  it("requires sign-in and coach capability for every write", async () => {
    const { app, client } = await setup();
    const body = JSON.stringify(LANDMINE);
    expect((await app.request("/exercises", { method: "POST", body })).status).toBe(401);
    expect((await app.request(`/exercises/${EX_B_CUSTOM}`, { method: "PUT", body })).status).toBe(
      401,
    );
    expect((await app.request(`/exercises/${EX_B_CUSTOM}`, { method: "DELETE" })).status).toBe(401);

    expect(
      (await app.request("/exercises", { method: "POST", headers: client, body })).status,
    ).toBe(403);
    expect(
      (await app.request(`/exercises/${EX_B_CUSTOM}`, { method: "PUT", headers: client, body }))
        .status,
    ).toBe(403);
    expect(
      (await app.request(`/exercises/${EX_B_CUSTOM}`, { method: "DELETE", headers: client }))
        .status,
    ).toBe(403);
  });

  it("creates a normalized custom exercise that only its coach lists", async () => {
    const { app, a, b, client } = await setup();
    const created = await create(app, a);
    expect(created).toMatchObject({
      name: "Landmine Press",
      primaryMuscles: ["frontDelts"],
      secondaryMuscles: ["triceps"],
      defaultCues: ["Press up and away"],
      videoUrl: null,
      imagePath: null,
      isCustom: true,
    });

    const listA = (await (await app.request("/exercises", { headers: a })).json()) as {
      exercises: { id: string; isCustom: boolean }[];
    };
    expect(listA.exercises.map((e) => [e.id, e.isCustom])).toEqual([
      [EX_SQUAT, false],
      [created.id, true],
    ]);

    const listB = (await (await app.request("/exercises", { headers: b })).json()) as {
      exercises: { id: string }[];
    };
    expect(listB.exercises.map((e) => e.id)).not.toContain(created.id);

    // A client only meets a coach's exercise through an assigned plan, never in the library.
    const listClient = (await (await app.request("/exercises", { headers: client })).json()) as {
      exercises: { id: string }[];
    };
    expect(listClient.exercises.map((e) => e.id)).toEqual([EX_SQUAT]);
  });

  it("refuses invalid exercises", async () => {
    const { app, a } = await setup();
    for (const patch of [
      { name: "   " },
      { primaryMuscles: [] },
      { primaryMuscles: ["neck"] },
      { equipment: "rowingMachine" },
      { videoUrl: "http://youtube.com/watch?v=abcdefghijk" },
      { videoUrl: "https://example.com/page" },
      // Library clip names are for seeded exercises only.
      { videoUrl: "pull-up.mp4" },
      { defaultCues: Array.from({ length: 9 }, () => "cue") },
    ]) {
      const res = await app.request("/exercises", {
        method: "POST",
        headers: a,
        body: JSON.stringify({ ...LANDMINE, ...patch }),
      });
      expect({ patch, status: res.status }).toEqual({ patch, status: 422 });
    }
    const ok = await app.request("/exercises", {
      method: "POST",
      headers: a,
      body: JSON.stringify({ ...LANDMINE, videoUrl: "https://youtu.be/dQw4w9WgXcQ" }),
    });
    expect(ok.status).toBe(201);
  });

  it("edits only the coach's own exercises; library and other coaches' are untouchable", async () => {
    const { app, mem, a, b } = await setup();
    const created = await create(app, a);
    const edit = JSON.stringify({ ...LANDMINE, defaultCues: ["Lock out overhead"] });

    const saved = await app.request(`/exercises/${created.id}`, {
      method: "PUT",
      headers: a,
      body: edit,
    });
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { defaultCues: string[] }).defaultCues).toEqual([
      "Lock out overhead",
    ]);

    // Another coach, a library exercise, and someone else's custom one all look missing.
    expect(
      (await app.request(`/exercises/${created.id}`, { method: "PUT", headers: b, body: edit }))
        .status,
    ).toBe(404);
    expect(
      (await app.request(`/exercises/${EX_SQUAT}`, { method: "PUT", headers: a, body: edit }))
        .status,
    ).toBe(404);
    expect(
      (await app.request(`/exercises/${EX_B_CUSTOM}`, { method: "PUT", headers: a, body: edit }))
        .status,
    ).toBe(404);
    expect(mem.exercises.get(EX_SQUAT)?.defaultCues).toEqual(["Brace"]);
    expect(mem.exercises.get(EX_B_CUSTOM)?.name).toBe("Coach B Secret Press");
  });

  it("deletes only unused own exercises, and refuses while a plan uses one", async () => {
    const { app, mem, a, b } = await setup();
    const created = await create(app, a);

    expect(
      (await app.request(`/exercises/${EX_SQUAT}`, { method: "DELETE", headers: a })).status,
    ).toBe(404);
    expect(
      (await app.request(`/exercises/${EX_B_CUSTOM}`, { method: "DELETE", headers: a })).status,
    ).toBe(404);
    expect(
      (await app.request(`/exercises/${created.id}`, { method: "DELETE", headers: b })).status,
    ).toBe(404);

    // Coach A adds it to a plan from the plan builder.
    const plan = (await (
      await app.request("/plans", {
        method: "POST",
        headers: a,
        body: JSON.stringify({ title: "Push" }),
      })
    ).json()) as { id: string };
    const savedPlan = await app.request(`/plans/${plan.id}`, {
      method: "PUT",
      headers: a,
      body: withExercise([created.id]),
    });
    expect(savedPlan.status).toBe(200);
    // Coach B can't put Coach A's exercise in a plan.
    const planB = (await (
      await app.request("/plans", {
        method: "POST",
        headers: b,
        body: JSON.stringify({ title: "B" }),
      })
    ).json()) as { id: string };
    expect(
      (
        await app.request(`/plans/${planB.id}`, {
          method: "PUT",
          headers: b,
          body: withExercise([created.id]),
        })
      ).status,
    ).toBe(422);

    const refused = await app.request(`/exercises/${created.id}`, { method: "DELETE", headers: a });
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe(
      "exercise_in_use",
    );
    expect(mem.exercises.has(created.id)).toBe(true);

    await app.request(`/plans/${plan.id}`, {
      method: "PUT",
      headers: a,
      body: withExercise([EX_SQUAT]),
    });
    expect(
      (await app.request(`/exercises/${created.id}`, { method: "DELETE", headers: a })).status,
    ).toBe(204);
    expect(mem.exercises.has(created.id)).toBe(false);
  });

  it("lists as recent only the exercises in the caller's own plans", async () => {
    const { app, a, b } = await setup();
    const recentOf = async (headers: Record<string, string>) =>
      (
        (await (await app.request("/exercises?recent=1", { headers })).json()) as {
          recentIds: string[];
        }
      ).recentIds;
    expect(await recentOf(a)).toEqual([]);

    const plan = (await (
      await app.request("/plans", {
        method: "POST",
        headers: a,
        body: JSON.stringify({ title: "P" }),
      })
    ).json()) as { id: string };
    await app.request(`/plans/${plan.id}`, {
      method: "PUT",
      headers: a,
      body: withExercise([EX_SQUAT, EX_SQUAT]),
    });
    expect(await recentOf(a)).toEqual([EX_SQUAT]);
    expect(await recentOf(b)).toEqual([]);

    // Coach B's own exercise in B's plan never shows in A's recent list.
    const planB = (await (
      await app.request("/plans", {
        method: "POST",
        headers: b,
        body: JSON.stringify({ title: "B" }),
      })
    ).json()) as { id: string };
    await app.request(`/plans/${planB.id}`, {
      method: "PUT",
      headers: b,
      body: withExercise([EX_B_CUSTOM]),
    });
    expect(await recentOf(b)).toEqual([EX_B_CUSTOM]);
    expect(await recentOf(a)).toEqual([EX_SQUAT]);
    // Only when asked: the library and plain searches don't pay for it.
    const plain = (await (await app.request("/exercises", { headers: a })).json()) as {
      recentIds: string[];
    };
    expect(plain.recentIds).toEqual([]);
  });

  it("lists the exercises of the most recently saved plan first", async () => {
    const { app, a } = await setup();
    const custom = await create(app, a);
    const newPlan = async () =>
      (
        (await (
          await app.request("/plans", {
            method: "POST",
            headers: a,
            body: JSON.stringify({ title: "P" }),
          })
        ).json()) as { id: string }
      ).id;
    const save = (id: string, exerciseIds: string[]) =>
      app.request(`/plans/${id}`, { method: "PUT", headers: a, body: withExercise(exerciseIds) });
    const first = await newPlan();
    const second = await newPlan();
    await save(first, [EX_SQUAT]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await save(second, [custom.id]);
    const recentOf = async () =>
      (
        (await (await app.request("/exercises?recent=1", { headers: a })).json()) as {
          recentIds: string[];
        }
      ).recentIds;
    expect(await recentOf()).toEqual([custom.id, EX_SQUAT]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await save(first, [EX_SQUAT]);
    expect(await recentOf()).toEqual([EX_SQUAT, custom.id]);
  });

  it("refuses to delete an exercise in logged history, performed or swapped from", async () => {
    const { app, mem, a } = await setup();
    const performed = await create(app, a);
    const swappedFrom = await create(app, a);
    mem.loggedSets.set("s1", set("0193a8f0-0000-7000-8000-000000000301", performed.id, null));
    mem.loggedSets.set("s2", set("0193a8f0-0000-7000-8000-000000000302", EX_SQUAT, swappedFrom.id));

    expect(
      (await app.request(`/exercises/${performed.id}`, { method: "DELETE", headers: a })).status,
    ).toBe(409);
    expect(
      (await app.request(`/exercises/${swappedFrom.id}`, { method: "DELETE", headers: a })).status,
    ).toBe(409);
    expect(mem.loggedSets.size).toBe(2);
  });

  it("defaults category to strength, persists category on create/update, and rejects unknown categories", async () => {
    const { app, a } = await setup();

    const defaultCreated = await create(app, a);
    expect(defaultCreated.category).toBe("strength");

    const cardioRes = await app.request("/exercises", {
      method: "POST",
      headers: a,
      body: JSON.stringify({
        name: "Sled Sprint",
        primaryMuscles: ["quads"],
        secondaryMuscles: [],
        equipment: "machine",
        category: "cardio",
        defaultCues: ["Drive low"],
        videoUrl: null,
      }),
    });
    expect(cardioRes.status).toBe(201);
    const cardio = (await cardioRes.json()) as { id: string; category: string };
    expect(cardio.category).toBe("cardio");

    const updatedRes = await app.request(`/exercises/${cardio.id}`, {
      method: "PUT",
      headers: a,
      body: JSON.stringify({
        name: "Sled Sprint",
        primaryMuscles: ["quads"],
        secondaryMuscles: [],
        equipment: "machine",
        category: "warmup",
        defaultCues: ["Drive low"],
        videoUrl: null,
      }),
    });
    expect(updatedRes.status).toBe(200);
    expect(((await updatedRes.json()) as { category: string }).category).toBe("warmup");

    const badRes = await app.request("/exercises", {
      method: "POST",
      headers: a,
      body: JSON.stringify({
        name: "Bad Category",
        primaryMuscles: ["quads"],
        secondaryMuscles: [],
        equipment: "bodyweight",
        category: "invalid-category",
        defaultCues: [],
        videoUrl: null,
      }),
    });
    expect(badRes.status).toBe(422);
  });
});
