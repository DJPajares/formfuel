import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../create-app";
import {
  CLIENT_1,
  CLIENT_2,
  COACH_A,
  COACH_B,
  memoryStore,
  testKeys,
  noServices,
} from "../test-support";

describe("clients and nutrition targets API", () => {
  let keys: Awaited<ReturnType<typeof testKeys>>;

  beforeAll(async () => {
    keys = await testKeys();
  });

  async function setup() {
    const { store, users, sessions } = memoryStore([
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_A, clientId: CLIENT_2, status: "ended" },
      { coachId: COACH_B, clientId: CLIENT_2, status: "invited" },
    ]);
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
      displayName: "Client One",
      unitPreference: "kg",
      isCoach: false,
    });
    users.set(CLIENT_2, {
      id: CLIENT_2,
      displayName: "Client Two",
      unitPreference: "lb",
      isCoach: false,
    });
    const app = createApp({
      services: noServices,
      webOrigins: [],
      auth: { verifyToken: keys.verifyToken, store },
    });
    const tokenCoachA = await keys.sign(COACH_A);
    const tokenCoachB = await keys.sign(COACH_B);
    const tokenClient1 = await keys.sign(CLIENT_1);
    const tokenClient2 = await keys.sign(CLIENT_2);
    return { app, sessions, tokenCoachA, tokenCoachB, tokenClient1, tokenClient2 };
  }

  it("enforces authentication, coach capability, and active coach-client access", async () => {
    const { app, tokenCoachA, tokenCoachB, tokenClient1, tokenClient2 } = await setup();

    // Unauthenticated -> 401
    expect((await app.request("/clients")).status).toBe(401);
    expect(
      (await app.request(`/clients/${CLIENT_1}/nutrition/targets?date=2026-11-30`)).status,
    ).toBe(401);
    expect(
      (
        await app.request(`/clients/${CLIENT_1}/nutrition/targets`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            effectiveFrom: "2026-11-30",
            rest: { kcal: 2000, proteinG: 160, carbsG: 180, fatG: 65 },
          }),
        })
      ).status,
    ).toBe(401);

    // Non-coach cannot list clients or write targets -> 403
    expect(
      (await app.request("/clients", { headers: { Authorization: `Bearer ${tokenClient1}` } }))
        .status,
    ).toBe(403);
    expect(
      (
        await app.request(`/clients/${CLIENT_1}/nutrition/targets`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${tokenClient1}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            effectiveFrom: "2026-11-30",
            training: { kcal: 2500, proteinG: 180, carbsG: 280, fatG: 70 },
          }),
        })
      ).status,
    ).toBe(403);

    // Another coach cannot read or write Coach A's active client -> 403
    expect(
      (
        await app.request(`/clients/${CLIENT_1}/nutrition/targets?date=2026-11-30`, {
          headers: { Authorization: `Bearer ${tokenCoachB}` },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/clients/${CLIENT_1}/nutrition/targets`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${tokenCoachB}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            effectiveFrom: "2026-11-30",
            rest: { kcal: 2000, proteinG: 160, carbsG: 180, fatG: 65 },
          }),
        })
      ).status,
    ).toBe(403);

    // Ended coach and invited coach cannot read or write CLIENT_2 -> 403
    expect(
      (
        await app.request(`/clients/${CLIENT_2}/nutrition/targets?date=2026-11-30`, {
          headers: { Authorization: `Bearer ${tokenCoachA}` },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/clients/${CLIENT_2}/nutrition/targets`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${tokenCoachA}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            effectiveFrom: "2026-11-30",
            rest: { kcal: 2000, proteinG: 160, carbsG: 180, fatG: 65 },
          }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/clients/${CLIENT_2}/nutrition/targets?date=2026-11-30`, {
          headers: { Authorization: `Bearer ${tokenCoachB}` },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/clients/${CLIENT_2}/nutrition/targets`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${tokenCoachB}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            effectiveFrom: "2026-11-30",
            rest: { kcal: 2000, proteinG: 160, carbsG: 180, fatG: 65 },
          }),
        })
      ).status,
    ).toBe(403);

    // Another client cannot read or write CLIENT_1's targets -> 403
    expect(
      (
        await app.request(`/clients/${CLIENT_1}/nutrition/targets?date=2026-11-30`, {
          headers: { Authorization: `Bearer ${tokenClient2}` },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/clients/${CLIENT_1}/nutrition/targets`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${tokenClient2}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            effectiveFrom: "2026-11-30",
            rest: { kcal: 2000, proteinG: 160, carbsG: 180, fatG: 65 },
          }),
        })
      ).status,
    ).toBe(403);

    // Coach A's active client list includes only CLIENT_1 (not ended CLIENT_2); Coach B has none
    const clientsRes = await app.request("/clients", {
      headers: { Authorization: `Bearer ${tokenCoachA}` },
    });
    expect(clientsRes.status).toBe(200);
    const clientsBody = (await clientsRes.json()) as { clients: { id: string }[] };
    expect(clientsBody.clients.map((c) => c.id)).toEqual([CLIENT_1]);

    const clientsBRes = await app.request("/clients", {
      headers: { Authorization: `Bearer ${tokenCoachB}` },
    });
    expect(clientsBRes.status).toBe(200);
    const clientsBBody = (await clientsBRes.json()) as { clients: { id: string }[] };
    expect(clientsBBody.clients).toEqual([]);
  });

  it("sets training and rest targets and switches today to the training target once a workout exists", async () => {
    const { app, sessions, tokenCoachA, tokenClient1 } = await setup();

    const putRes = await app.request(`/clients/${CLIENT_1}/nutrition/targets`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${tokenCoachA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        effectiveFrom: "2026-11-01",
        training: { kcal: 2600, proteinG: 180, carbsG: 310, fatG: 70 },
        rest: { kcal: 2150, proteinG: 180, carbsG: 200, fatG: 70 },
      }),
    });
    expect(putRes.status).toBe(200);

    // Before workout: rest day target applies
    const beforeRes = await app.request(`/clients/${CLIENT_1}/nutrition/targets?date=2026-11-30`, {
      headers: { Authorization: `Bearer ${tokenClient1}` },
    });
    expect(beforeRes.status).toBe(200);
    const before = (await beforeRes.json()) as {
      dayType: string;
      hasWorkout: boolean;
      activeTarget: { kcal: number } | null;
    };
    expect(before.hasWorkout).toBe(false);
    expect(before.dayType).toBe("rest");
    expect(before.activeTarget?.kcal).toBe(2150);

    // Record a workout on 2026-11-30 -> switches to training target
    sessions.push({ clientId: CLIENT_1, localDate: "2026-11-30" });
    const afterRes = await app.request(`/clients/${CLIENT_1}/nutrition/targets?date=2026-11-30`, {
      headers: { Authorization: `Bearer ${tokenClient1}` },
    });
    expect(afterRes.status).toBe(200);
    const after = (await afterRes.json()) as {
      dayType: string;
      hasWorkout: boolean;
      activeTarget: { kcal: number } | null;
    };
    expect(after.hasWorkout).toBe(true);
    expect(after.dayType).toBe("training");
    expect(after.activeTarget?.kcal).toBe(2600);
  });

  it("rejects invalid dates and empty or negative target payloads with 422", async () => {
    const { app, tokenCoachA } = await setup();
    const auth = { Authorization: `Bearer ${tokenCoachA}`, "Content-Type": "application/json" };

    expect(
      (
        await app.request(`/clients/${CLIENT_1}/nutrition/targets?date=not-a-date`, {
          headers: auth,
        })
      ).status,
    ).toBe(422);

    expect(
      (
        await app.request(`/clients/${CLIENT_1}/nutrition/targets`, {
          method: "PUT",
          headers: auth,
          body: JSON.stringify({ effectiveFrom: "2026-11-30" }),
        })
      ).status,
    ).toBe(422);

    expect(
      (
        await app.request(`/clients/${CLIENT_1}/nutrition/targets`, {
          method: "PUT",
          headers: auth,
          body: JSON.stringify({
            effectiveFrom: "2026-11-30",
            training: { kcal: -100, proteinG: 150, carbsG: 200, fatG: 60 },
          }),
        })
      ).status,
    ).toBe(422);
  });
});
