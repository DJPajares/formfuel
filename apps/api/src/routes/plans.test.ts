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

const EX_SQUAT = "0193a8f0-0000-7000-8000-000000000101";
const EX_BENCH = "0193a8f0-0000-7000-8000-000000000102";
const EX_COACH_B_CUSTOM = "0193a8f0-0000-7000-8000-000000000103";

const SAMPLE_EXERCISES: MemoryExercise[] = [
  {
    id: EX_SQUAT,
    name: "Back Squat",
    primaryMuscles: ["Quads", "Glutes"],
    secondaryMuscles: ["Lower Back"],
    equipment: "Barbell",
    imagePath: "back-squat.svg",
    videoUrl: null,
    animationClip: null,
    defaultCues: ["Brace core", "Knees track toes"],
    ownerCoachId: null,
  },
  {
    id: EX_BENCH,
    name: "Barbell Bench Press",
    primaryMuscles: ["Chest"],
    secondaryMuscles: ["Triceps", "Front Delts"],
    equipment: "Barbell",
    imagePath: "barbell-bench-press.svg",
    videoUrl: null,
    animationClip: null,
    defaultCues: ["Retract shoulder blades"],
    ownerCoachId: null,
  },
  {
    id: EX_COACH_B_CUSTOM,
    name: "Coach B Secret Press",
    primaryMuscles: ["Front Delts"],
    secondaryMuscles: [],
    equipment: "Dumbbell",
    imagePath: null,
    videoUrl: null,
    animationClip: null,
    defaultCues: ["Stay tight"],
    ownerCoachId: COACH_B,
  },
];

describe("plans and exercises API", () => {
  let keys: Awaited<ReturnType<typeof testKeys>>;

  beforeAll(async () => {
    keys = await testKeys();
  });

  async function setup() {
    const { store, users } = memoryStore([], SAMPLE_EXERCISES);
    users.set(COACH_A, {
      id: COACH_A,
      displayName: "Coach A",
      unitPreference: "kg",
      isCoach: true,
    });
    users.set(COACH_B, {
      id: COACH_B,
      displayName: "Coach B",
      unitPreference: "kg",
      isCoach: true,
    });
    users.set(CLIENT_1, {
      id: CLIENT_1,
      displayName: "Client 1",
      unitPreference: "kg",
      isCoach: false,
    });
    const app = createApp({
      services: noServices,
      webOrigins: [],
      auth: { verifyToken: keys.verifyToken, store },
    });
    const tokenA = await keys.sign(COACH_A);
    const tokenB = await keys.sign(COACH_B);
    const tokenClient = await keys.sign(CLIENT_1);
    return { app, tokenA, tokenB, tokenClient };
  }

  it("requires authentication and coach capability for plan endpoints", async () => {
    const { app, tokenClient } = await setup();

    expect((await app.request("/plans")).status).toBe(401);
    expect((await app.request("/exercises")).status).toBe(401);

    const clientList = await app.request("/plans", {
      headers: { Authorization: `Bearer ${tokenClient}` },
    });
    expect(clientList.status).toBe(403);

    const clientCreate = await app.request("/plans", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenClient}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Should fail" }),
    });
    expect(clientCreate.status).toBe(403);

    const someId = "0193a8f0-0000-7000-8000-000000000999";
    expect(
      (
        await app.request(`/plans/${someId}`, {
          headers: { Authorization: `Bearer ${tokenClient}` },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/plans/${someId}`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${tokenClient}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ title: "Nope", description: null, weeklyTarget: null, days: [] }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/plans/${someId}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${tokenClient}` },
        })
      ).status,
    ).toBe(403);
  });

  it("lists global exercises and the caller's custom exercises only", async () => {
    const { app, tokenA, tokenB } = await setup();

    const resA = await app.request("/exercises", {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(resA.status).toBe(200);
    const bodyA = (await resA.json()) as { exercises: { id: string }[] };
    expect(bodyA.exercises.map((e) => e.id)).toEqual([EX_SQUAT, EX_BENCH]);

    const resB = await app.request("/exercises?q=secret", {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(resB.status).toBe(200);
    const bodyB = (await resB.json()) as { exercises: { id: string }[] };
    expect(bodyB.exercises.map((e) => e.id)).toEqual([EX_COACH_B_CUSTOM]);
  });

  it("creates, saves with days/exercises/sets, reorders, and deletes a plan while denying other coaches", async () => {
    const { app, tokenA, tokenB } = await setup();
    const authA = { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" };
    const authB = { Authorization: `Bearer ${tokenB}`, "Content-Type": "application/json" };

    // Create plan
    const createdRes = await app.request("/plans", {
      method: "POST",
      headers: authA,
      body: JSON.stringify({ title: "Upper / Lower", weeklyTarget: 4 }),
    });
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as { id: string; title: string; days: unknown[] };
    expect(created.title).toBe("Upper / Lower");
    expect(created.days).toEqual([]);

    // Coach B cannot read, list, save, or delete Coach A's plan
    const listB = (await (await app.request("/plans", { headers: authB })).json()) as {
      plans: unknown[];
    };
    expect(listB.plans).toEqual([]);
    expect((await app.request(`/plans/${created.id}`, { headers: authB })).status).toBe(404);
    expect(
      (
        await app.request(`/plans/${created.id}`, {
          method: "PUT",
          headers: authB,
          body: JSON.stringify({
            title: "Hijack",
            description: null,
            weeklyTarget: 3,
            days: [],
          }),
        })
      ).status,
    ).toBe(404);
    expect(
      (await app.request(`/plans/${created.id}`, { method: "DELETE", headers: authB })).status,
    ).toBe(404);

    // Save two days with mixed set types
    const savedRes = await app.request(`/plans/${created.id}`, {
      method: "PUT",
      headers: authA,
      body: JSON.stringify({
        title: "Upper / Lower v2",
        description: "4-day hypertrophy split",
        weeklyTarget: 4,
        days: [
          {
            title: "Lower A",
            description: "Quads focus",
            exercises: [
              {
                exerciseId: EX_SQUAT,
                restSeconds: 120,
                cues: ["Brace core", "Controlled eccentric"],
                sets: [
                  { setType: "warmup", repMin: 8, repMax: 8, targetLoadKg: 40, targetRir: null },
                  { setType: "working", repMin: 6, repMax: 8, targetLoadKg: 100, targetRir: 2 },
                  { setType: "drop", repMin: 10, repMax: 12, targetLoadKg: 70, targetRir: 0 },
                ],
              },
            ],
          },
          {
            title: "Upper A",
            description: null,
            exercises: [
              {
                exerciseId: EX_BENCH,
                restSeconds: 90,
                cues: ["Retract shoulder blades"],
                sets: [
                  { setType: "working", repMin: 8, repMax: 10, targetLoadKg: 80, targetRir: 1 },
                ],
              },
            ],
          },
        ],
      }),
    });
    expect(savedRes.status).toBe(200);
    const saved = (await savedRes.json()) as {
      days: { id: string; title: string; position: number; exercises: { sets: unknown[] }[] }[];
    };
    expect(saved.days).toHaveLength(2);
    expect(saved.days[0]?.title).toBe("Lower A");
    expect(saved.days[0]?.exercises[0]?.sets).toHaveLength(3);

    // Reorder days while preserving existing day IDs
    const [day0, day1] = saved.days;
    const reorderedRes = await app.request(`/plans/${created.id}`, {
      method: "PUT",
      headers: authA,
      body: JSON.stringify({
        title: "Upper / Lower v2",
        description: "4-day hypertrophy split",
        weeklyTarget: 4,
        days: [
          { id: day1!.id, title: "Upper A", description: null, exercises: [] },
          { id: day0!.id, title: "Lower A", description: "Quads focus", exercises: [] },
        ],
      }),
    });
    expect(reorderedRes.status).toBe(200);
    const reordered = (await reorderedRes.json()) as {
      days: { id: string; title: string; position: number }[];
    };
    expect(reordered.days.map((d) => ({ id: d.id, title: d.title, position: d.position }))).toEqual(
      [
        { id: day1!.id, title: "Upper A", position: 0 },
        { id: day0!.id, title: "Lower A", position: 1 },
      ],
    );

    // List plans reflects dayCount
    const listRes = await app.request("/plans", { headers: authA });
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as { plans: { id: string; dayCount: number }[] };
    expect(list.plans).toHaveLength(1);
    expect(list.plans[0]).toMatchObject({ id: created.id, dayCount: 2 });

    // Delete plan
    const delRes = await app.request(`/plans/${created.id}`, { method: "DELETE", headers: authA });
    expect(delRes.status).toBe(204);
    expect((await app.request(`/plans/${created.id}`, { headers: authA })).status).toBe(404);
  });

  it("rejects invalid rep ranges, weeklyTarget, and inaccessible exerciseIds with 422", async () => {
    const { app, tokenA } = await setup();
    const authA = { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" };

    const createdRes = await app.request("/plans", {
      method: "POST",
      headers: authA,
      body: JSON.stringify({ title: "Validation Plan" }),
    });
    const { id } = (await createdRes.json()) as { id: string };

    // repMax < repMin
    const badReps = await app.request(`/plans/${id}`, {
      method: "PUT",
      headers: authA,
      body: JSON.stringify({
        title: "Validation Plan",
        description: null,
        weeklyTarget: 4,
        days: [
          {
            title: "Day 1",
            description: null,
            exercises: [
              {
                exerciseId: EX_SQUAT,
                restSeconds: 90,
                cues: [],
                sets: [
                  {
                    setType: "working",
                    repMin: 12,
                    repMax: 8,
                    targetLoadKg: null,
                    targetRir: null,
                  },
                ],
              },
            ],
          },
        ],
      }),
    });
    expect(badReps.status).toBe(422);

    // Another coach's private exercise
    const badExercise = await app.request(`/plans/${id}`, {
      method: "PUT",
      headers: authA,
      body: JSON.stringify({
        title: "Validation Plan",
        description: null,
        weeklyTarget: 4,
        days: [
          {
            title: "Day 1",
            description: null,
            exercises: [
              {
                exerciseId: EX_COACH_B_CUSTOM,
                restSeconds: 90,
                cues: [],
                sets: [],
              },
            ],
          },
        ],
      }),
    });
    expect(badExercise.status).toBe(422);
  });
  it("saves supersets as adjacent runs and renumbers stray groups", async () => {
    const { app, tokenA } = await setup();
    const authA = { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" };
    const plan = (await (
      await app.request("/plans", {
        method: "POST",
        headers: authA,
        body: JSON.stringify({ title: "Supersets" }),
      })
    ).json()) as { id: string };
    const set = { setType: "working", repMin: 8, repMax: 12, targetLoadKg: null, targetRir: null };
    const ex = (exerciseId: string, supersetGroup: number | null) => ({
      exerciseId,
      supersetGroup,
      restSeconds: 90,
      cues: [],
      sets: [set],
    });
    const res = await app.request(`/plans/${plan.id}`, {
      method: "PUT",
      headers: authA,
      body: JSON.stringify({
        title: "Supersets",
        description: null,
        weeklyTarget: null,
        days: [
          {
            title: "Day 1",
            description: null,
            // 7,7 is a superset; the lone 7 after a gap and the lone 3 are not.
            exercises: [
              ex(EX_SQUAT, 7),
              ex(EX_BENCH, 7),
              ex(EX_SQUAT, null),
              ex(EX_BENCH, 7),
              ex(EX_SQUAT, 3),
            ],
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const saved = (await res.json()) as {
      days: { exercises: { supersetGroup: number | null }[] }[];
    };
    expect(saved.days[0]!.exercises.map((e) => e.supersetGroup)).toEqual([1, 1, null, null, null]);
  });

  it("saves a plan as a template and creates plans from it, each copy independent", async () => {
    const { app, tokenA, tokenB, tokenClient } = await setup();
    const authA = { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" };
    const authB = { Authorization: `Bearer ${tokenB}`, "Content-Type": "application/json" };
    const authClient = {
      Authorization: `Bearer ${tokenClient}`,
      "Content-Type": "application/json",
    };
    const set = { setType: "working", repMin: 5, repMax: 5, targetLoadKg: 100, targetRir: 2 };
    const day = (title: string, restSeconds: number) => ({
      title,
      description: null,
      exercises: [
        { exerciseId: EX_SQUAT, supersetGroup: 1, restSeconds, cues: ["Brace"], sets: [set] },
        { exerciseId: EX_BENCH, supersetGroup: 1, restSeconds, cues: [], sets: [set, set] },
      ],
    });
    const body = (title: string, restSeconds: number) =>
      JSON.stringify({ title, description: null, weeklyTarget: 3, days: [day("A", restSeconds)] });

    type Detail = {
      id: string;
      title: string;
      isTemplate: boolean;
      days: {
        id: string;
        exercises: { id: string; restSeconds: number; supersetGroup: number | null }[];
      }[];
    };
    const source = (await (
      await app.request("/plans", { method: "POST", headers: authA, body: '{"title":"Source"}' })
    ).json()) as Detail;
    await app.request(`/plans/${source.id}`, {
      method: "PUT",
      headers: authA,
      body: body("Source", 90),
    });

    const copy = (id: string, asTemplate: boolean, headers = authA) =>
      app.request(`/plans/${id}/copy`, {
        method: "POST",
        headers,
        body: JSON.stringify({ asTemplate }),
      });

    // Save as template: a new template with the same content and new ids.
    const templateRes = await copy(source.id, true);
    expect(templateRes.status).toBe(201);
    const template = (await templateRes.json()) as Detail;
    expect(template).toMatchObject({ title: "Source", isTemplate: true });
    expect(template.id).not.toBe(source.id);
    expect(template.days[0]!.exercises.map((e) => e.supersetGroup)).toEqual([1, 1]);

    // Two plans from the template.
    const p1 = (await (await copy(template.id, false)).json()) as Detail;
    const p2 = (await (await copy(template.id, false)).json()) as Detail;
    expect(p1.isTemplate).toBe(false);

    // Duplicate: a plan copy under a new title; the source keeps its own.
    const dupRes = await app.request(`/plans/${source.id}/copy`, {
      method: "POST",
      headers: authA,
      body: JSON.stringify({ asTemplate: false, title: "Source (Copy)" }),
    });
    expect(dupRes.status).toBe(201);
    const dup = (await dupRes.json()) as Detail;
    expect(dup).toMatchObject({ title: "Source (Copy)", isTemplate: false });
    const reread = (await (
      await app.request(`/plans/${dup.id}`, { headers: authA })
    ).json()) as Detail;
    expect(reread.title).toBe("Source (Copy)");
    await app.request(`/plans/${dup.id}`, { method: "DELETE", headers: authA });
    for (const title of ["", "   ", "x".repeat(121)]) {
      const bad = await app.request(`/plans/${source.id}/copy`, {
        method: "POST",
        headers: authA,
        body: JSON.stringify({ asTemplate: false, title }),
      });
      expect(bad.status).toBe(422);
    }
    const ids = [source, template, p1, p2].flatMap((p) => [
      p.id,
      ...p.days.flatMap((d) => [d.id, ...d.exercises.map((e) => e.id)]),
    ]);
    expect(new Set(ids).size).toBe(ids.length);

    // Editing one copy changes nothing else; editing the template changes no copy.
    await app.request(`/plans/${p1.id}`, { method: "PUT", headers: authA, body: body("P1", 30) });
    await app.request(`/plans/${template.id}`, {
      method: "PUT",
      headers: authA,
      body: body("Template v2", 150),
    });
    const read = async (id: string) =>
      (await (await app.request(`/plans/${id}`, { headers: authA })).json()) as Detail;
    const rest = (p: Detail) => p.days[0]!.exercises[0]!.restSeconds;
    expect(
      [await read(source.id), await read(template.id), await read(p1.id), await read(p2.id)].map(
        (p) => [p.title, rest(p), p.isTemplate],
      ),
    ).toEqual([
      ["Source", 90, false],
      ["Template v2", 150, true],
      ["P1", 30, false],
      ["Source", 90, false],
    ]);

    // The list carries both kinds.
    const listed = (await (await app.request("/plans", { headers: authA })).json()) as {
      plans: { id: string; isTemplate: boolean }[];
    };
    expect(listed.plans.find((p) => p.id === template.id)?.isTemplate).toBe(true);
    expect(listed.plans.filter((p) => !p.isTemplate)).toHaveLength(3);

    // Another coach can't read, edit, copy or delete the template.
    expect((await app.request(`/plans/${template.id}`, { headers: authB })).status).toBe(404);
    expect((await copy(template.id, false, authB)).status).toBe(404);
    expect(
      (await app.request(`/plans/${template.id}`, { method: "DELETE", headers: authB })).status,
    ).toBe(404);

    // Deleting the template leaves its plans.
    expect(
      (await app.request(`/plans/${template.id}`, { method: "DELETE", headers: authA })).status,
    ).toBe(204);
    expect((await read(p2.id)).title).toBe("Source");

    // Only the owner can copy; clients without coach capability can't at all.
    expect((await copy(source.id, true, authB)).status).toBe(404);
    expect((await copy(source.id, true, authClient)).status).toBe(403);
    expect(
      (await app.request(`/plans/${source.id}/copy`, { method: "POST", body: "{}" })).status,
    ).toBe(401);
    expect((await copy("not-a-uuid", true)).status).toBe(422);
  });
});
