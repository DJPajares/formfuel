import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// A coach's Profile, on a real database: only they write it; the people they invite and their
// active clients read it.

const { person, link, signedOut } = useTestApp();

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

let coach: Awaited<ReturnType<typeof person>>;
let client: typeof coach;
beforeEach(async () => {
  [coach, client] = await Promise.all([
    person({ displayName: "Coach Ana", isCoach: true }),
    person({ displayName: "Mika" }),
  ]);
});

const read = async (who = coach) => (await who.call("GET", "/me/coach-profile")).json();

describe("a coach's own Profile", () => {
  it("is empty until saved, then saves trimmed text, blanks as null and specialties once", async () => {
    expect(await read()).toEqual({ profile: null });

    const saved = await coach.call("PUT", "/me/coach-profile", PROFILE);
    expect(saved.status).toBe(200);
    const expected = {
      ...PROFILE,
      headline: "Strength coach for busy people",
      specialties: ["Strength", "Fat loss"],
      certifications: null,
    };
    expect(await saved.json()).toEqual({ profile: expected });
    expect(await read()).toEqual({ profile: expected });
  });

  it("is replaced by the next save, parts left empty too", async () => {
    await coach.call("PUT", "/me/coach-profile", PROFILE);
    const empty = {
      headline: null,
      bio: null,
      location: null,
      format: null,
      specialties: [],
      experienceYears: null,
      checkIns: null,
      languages: null,
      certifications: null,
      takingClients: false,
    };
    expect((await coach.call("PUT", "/me/coach-profile", empty)).status).toBe(200);
    expect(await read()).toEqual({ profile: empty });
  });

  it("keeps emoji built with joiners, and turns a pasted tab or Windows line break plain", async () => {
    const res = await coach.call("PUT", "/me/coach-profile", {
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
    const other = await person({ isCoach: true });
    await coach.call("PUT", "/me/coach-profile", PROFILE);
    expect(await read(other)).toEqual({ profile: null });
  });

  it("refuses people who aren't coaches, and signed-out callers", async () => {
    expect((await client.call("GET", "/me/coach-profile")).status).toBe(403);
    expect((await client.call("PUT", "/me/coach-profile", PROFILE)).status).toBe(403);
    expect((await signedOut("GET", "/me/coach-profile")).status).toBe(401);
    expect((await signedOut("PUT", "/me/coach-profile", PROFILE)).status).toBe(401);
  });

  it("refuses text that is too long, hidden characters, or too many specialties", async () => {
    const bad = [
      { ...PROFILE, headline: "x".repeat(81) },
      { ...PROFILE, bio: "x".repeat(601) },
      { ...PROFILE, headline: "Hi\u200bthere" },
      { ...PROFILE, location: "Line\nbreak" },
      { ...PROFILE, bio: "Hidden\u200bspace" },
      { ...PROFILE, specialties: Array.from({ length: 9 }, (_, i) => `S${i}`) },
      { ...PROFILE, specialties: [" "] },
      { ...PROFILE, experienceYears: 61 },
      { ...PROFILE, format: "gym" },
      { ...PROFILE, extra: true },
    ];
    for (const body of bad) {
      expect((await coach.call("PUT", "/me/coach-profile", body)).status).toBe(422);
    }
  });
});

describe("who sees a coach's Profile", () => {
  beforeEach(async () => {
    await coach.call("PUT", "/me/coach-profile", PROFILE);
  });

  it("a person holding the coach's invite link, without signing in", async () => {
    const invite = await coach.call("POST", "/invites", {});
    const { token } = (await invite.json()) as { token: string };
    const res = await signedOut("POST", "/invites/lookup", { token });
    expect(await res.json()).toMatchObject({
      coachName: "Coach Ana",
      coachProfile: { headline: "Strength coach for busy people", location: "Singapore" },
    });
  });

  it("the coach's active clients, under Your coach", async () => {
    const past = await person();
    await link(coach, client, "active");
    await link(coach, past, "ended");
    expect(await (await client.call("GET", "/me/coaches")).json()).toMatchObject({
      coaches: [{ coachId: coach.id, profile: { specialties: ["Strength", "Fat loss"] } }],
    });
    // Someone who isn't their client any more gets no coach, so no Profile.
    expect(await (await past.call("GET", "/me/coaches")).json()).toEqual({
      trainingWith: null,
      coaches: [],
    });
  });
});
