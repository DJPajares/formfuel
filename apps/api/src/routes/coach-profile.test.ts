import { beforeEach, describe, expect, it } from "vitest";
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

const PROFILE = {
  headline: "  Strength coach for busy people ",
  bio: "Three sessions a week.\nHonest check-ins.",
  location: "Singapore",
  format: "both",
  specialties: ["Strength", "Fat loss", "strength"],
  experienceYears: 6,
  checkIns: "Weekly",
  languages: "English, Filipino",
  certifications: "",
  takingClients: true,
};

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore();
  const app = createApp({
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => new Date("2026-12-07T10:00:00.000Z"),
  });
  const call = async (method: string, path: string, as?: string, body?: unknown) => {
    const headers: Record<string, string> = {};
    if (as) headers.Authorization = `Bearer ${await keys.sign(as)}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return app.request(path, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  };
  for (const [id, name] of [
    [COACH_A, "Coach Ana"],
    [COACH_B, "Coach Ben"],
  ] as const) {
    await mem.store.ensureUser(id, { displayName: name });
    await mem.store.updateUser(id, { isCoach: true });
  }
  await mem.store.ensureUser(CLIENT_1, { displayName: "Mika" });
  await mem.store.ensureUser(CLIENT_2, { displayName: "Jo" });
  return { mem, call };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("a coach's own Profile", () => {
  it("is empty until saved, then saves trimmed text, blanks as null and specialties once", async () => {
    const before = await s.call("GET", "/me/coach-profile", COACH_A);
    expect(await before.json()).toEqual({ profile: null });

    const saved = await s.call("PUT", "/me/coach-profile", COACH_A, PROFILE);
    expect(saved.status).toBe(200);
    const expected = {
      ...PROFILE,
      headline: "Strength coach for busy people",
      specialties: ["Strength", "Fat loss"],
      certifications: null,
    };
    expect(await saved.json()).toEqual({ profile: expected });
    const after = await s.call("GET", "/me/coach-profile", COACH_A);
    expect(await after.json()).toEqual({ profile: expected });
  });

  it("keeps emoji built with joiners, and turns a pasted tab or Windows line break plain", async () => {
    const res = await s.call("PUT", "/me/coach-profile", COACH_A, {
      ...PROFILE,
      headline: "Lifter 🏋️\u200d♀️",
      bio: "Strong\tsteady\r\nEvery week",
      specialties: ["Family 👨\u200d👩\u200d👧"],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      profile: {
        headline: "Lifter 🏋️\u200d♀️",
        bio: "Strong steady\nEvery week",
        specialties: ["Family 👨\u200d👩\u200d👧"],
      },
    });
  });

  it("is only the caller's own: another coach's stays separate", async () => {
    await s.call("PUT", "/me/coach-profile", COACH_A, PROFILE);
    const other = await s.call("GET", "/me/coach-profile", COACH_B);
    expect(await other.json()).toEqual({ profile: null });
  });

  it("refuses people who aren't coaches, and signed-out callers", async () => {
    expect((await s.call("GET", "/me/coach-profile", CLIENT_1)).status).toBe(403);
    expect((await s.call("PUT", "/me/coach-profile", CLIENT_1, PROFILE)).status).toBe(403);
    expect((await s.call("GET", "/me/coach-profile")).status).toBe(401);
    expect((await s.call("PUT", "/me/coach-profile", undefined, PROFILE)).status).toBe(401);
  });

  it("refuses text that is too long, hidden characters, or too many specialties", async () => {
    const bad = [
      { ...PROFILE, headline: "x".repeat(81) },
      { ...PROFILE, bio: "x".repeat(601) },
      { ...PROFILE, headline: "Hi​there" },
      { ...PROFILE, location: "Line\nbreak" },
      { ...PROFILE, bio: "Hidden\u200bspace" },
      { ...PROFILE, specialties: Array.from({ length: 9 }, (_, i) => `S${i}`) },
      { ...PROFILE, specialties: [" "] },
      { ...PROFILE, experienceYears: 61 },
      { ...PROFILE, format: "gym" },
      { ...PROFILE, extra: true },
    ];
    for (const body of bad) {
      expect((await s.call("PUT", "/me/coach-profile", COACH_A, body)).status).toBe(422);
    }
  });
});

describe("who sees a coach's Profile", () => {
  it("a person holding the coach's invite link, without signing in", async () => {
    await s.call("PUT", "/me/coach-profile", COACH_A, PROFILE);
    const invite = await s.call("POST", "/invites", COACH_A, {});
    const { token } = (await invite.json()) as { token: string };
    const res = await s.call("POST", "/invites/lookup", undefined, { token });
    expect(await res.json()).toMatchObject({
      coachName: "Coach Ana",
      coachProfile: { headline: "Strength coach for busy people", location: "Singapore" },
    });
  });

  it("the coach's active clients, under Your coach", async () => {
    await s.call("PUT", "/me/coach-profile", COACH_A, PROFILE);
    const invite = await s.call("POST", "/invites", COACH_A, {});
    const { token } = (await invite.json()) as { token: string };
    await s.call("POST", "/invites/accept", CLIENT_1, { token });

    const mine = await s.call("GET", "/me/coaches", CLIENT_1);
    expect(await mine.json()).toMatchObject({
      coaches: [{ coachId: COACH_A, profile: { specialties: ["Strength", "Fat loss"] } }],
    });
    // Someone who isn't their client gets no coach, so no Profile.
    expect(await (await s.call("GET", "/me/coaches", CLIENT_2)).json()).toEqual({
      trainingWith: null,
      coaches: [],
    });
  });
});
