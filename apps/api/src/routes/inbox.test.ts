import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../create-app";
import { CLIENT_1, CLIENT_2, COACH_A, COACH_B, memoryStore, testKeys } from "../test-support";

// GET /me/inbox and POST /me/inbox/seen: the caller's own notifications. A coach sees only their
// active clients' activity, a client only what their active coach added (PRD §3.6). Notes and
// pain flags never carry their text (PRD §20.3).

const NOW = new Date("2026-12-06T12:00:00.000Z");
const RECENT = "2026-12-06T09:00:00.000Z";
const OLD = "2026-11-01T09:00:00.000Z"; // Past the 14-day window.
const CLIENT_3 = "0193a8f0-0000-7000-8000-000000000003";
const ASSIGNMENT = "0193a8f0-0000-7000-8000-0000000000e1";

interface Inbox {
  items: { id: string; kind: string; view: string; personName: string; unread: boolean }[];
  unread: { coach: number; client: number };
}

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore(
    [
      { coachId: COACH_A, clientId: CLIENT_1, status: "active", createdAt: new Date(OLD) },
      // CLIENT_2 left COACH_A and trains with COACH_B: nothing of theirs reaches COACH_A.
      { coachId: COACH_A, clientId: CLIENT_2, status: "ended" },
      { coachId: COACH_B, clientId: CLIENT_2, status: "active", createdAt: new Date(OLD) },
    ],
    [],
    [
      { id: "s-1", clientId: CLIENT_1, localDate: "2026-12-06", completedAt: RECENT },
      { id: "s-old", clientId: CLIENT_1, localDate: "2026-11-01", completedAt: OLD },
      { id: "s-open", clientId: CLIENT_1, localDate: "2026-12-06", completedAt: null },
      {
        id: "s-gone",
        clientId: CLIENT_1,
        localDate: "2026-12-06",
        completedAt: RECENT,
        deletedAt: RECENT,
      },
      { id: "s-2", clientId: CLIENT_2, localDate: "2026-12-06", completedAt: RECENT },
    ],
  );
  for (const [id, name, coach] of [
    [COACH_A, "Ana", true],
    [COACH_B, "Ben", true],
    [CLIENT_1, "Cam", false],
    [CLIENT_2, "Dee", false],
    [CLIENT_3, "Eli", false],
  ] as const) {
    await mem.store.ensureUser(id, { displayName: name });
    if (coach) await mem.store.updateUser(id, { isCoach: true });
  }
  const note = (id: string, authorId: string, noteKind: "note" | "pain", createdAt: string) =>
    mem.notes.set(id, {
      id,
      subject: "session",
      subjectId: "s-1",
      subjectPosition: null,
      subjectName: "Push day",
      noteKind,
      body: "Left knee hurts on the way down",
      updatedAt: createdAt,
      deletedAt: null,
      authorId,
      createdAt,
      acknowledgedAt: null,
    });
  note("n-pain", CLIENT_1, "pain", "2026-12-06T09:05:00.000Z");
  note("n-note", CLIENT_1, "note", "2026-12-06T09:06:00.000Z");
  note("n-other", CLIENT_2, "pain", RECENT);
  mem.invites.push({
    id: "i-1",
    tokenHash: "hash",
    coachId: COACH_A,
    clientName: null,
    expiresAt: NOW,
    acceptedAt: new Date("2026-12-05T09:00:00.000Z"),
    acceptedByUserId: CLIENT_1,
  });
  mem.assignments.push({
    id: ASSIGNMENT,
    planId: "p-1",
    clientId: CLIENT_2,
    scheduleMode: "calendar",
    startedAt: new Date(OLD),
    endedAt: null,
  });
  const added = new Date("2026-12-06T10:00:00.000Z");
  for (const [i, localDate] of ["2026-12-07", "2026-12-09", "2026-12-11"].entries()) {
    mem.scheduled.push({
      id: `w-${i}`,
      assignmentId: ASSIGNMENT,
      planDayId: "d-1",
      dayTitle: "Legs",
      localDate,
      createdAt: added,
    });
  }
  const app = createApp({
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => NOW,
  });
  const auth = async (as: string | null) =>
    as ? { Authorization: `Bearer ${await keys.sign(as)}` } : {};
  const get = async (as: string | null) => app.request("/me/inbox", { headers: await auth(as) });
  const inbox = async (as: string) => (await (await get(as)).json()) as Inbox;
  const seen = async (as: string | null) =>
    app.request("/me/inbox/seen", { method: "POST", headers: await auth(as) });
  return { mem, get, seen, inbox };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("GET /me/inbox", () => {
  it("needs a signed-in user", async () => {
    expect((await s.get(null)).status).toBe(401);
    expect((await s.seen(null)).status).toBe(401);
  });

  it("shows a coach their active clients' recent activity, newest first", async () => {
    expect((await s.get(COACH_A)).status).toBe(200);
    const body = await s.inbox(COACH_A);
    expect(body.items.map((i) => i.id)).toEqual([
      "note:n-note",
      "painFlag:n-pain",
      "workoutFinished:s-1",
      "inviteAccepted:i-1",
    ]);
    expect(body.items.every((i) => i.personName === "Cam")).toBe(true);
    expect(body.unread).toEqual({ coach: 4, client: 0 });
  });

  it("never returns a note's or pain flag's text", async () => {
    const text = JSON.stringify(await s.inbox(COACH_A));
    expect(text).not.toContain("knee");
    expect(text).not.toContain("Push day");
  });

  it("leaves out an ended client and another coach's clients", async () => {
    const coachA = JSON.stringify(await s.inbox(COACH_A));
    expect(coachA).not.toContain(CLIENT_2);
    const coachB = await s.inbox(COACH_B);
    expect(coachB.items.map((i) => i.id)).toEqual(["painFlag:n-other", "workoutFinished:s-2"]);
  });

  it("shows a client the workouts their coach added, grouped", async () => {
    const body = await s.inbox(CLIENT_2);
    expect(body.items).toEqual([
      expect.objectContaining({
        kind: "workoutsScheduled",
        view: "client",
        personId: COACH_B,
        personName: "Ben",
        count: 3,
        unread: true,
      }),
    ]);
    expect(body.unread).toEqual({ coach: 0, client: 1 });
  });

  it("shows nothing to a client without a coach or without new workouts", async () => {
    expect((await s.inbox(CLIENT_3)).items).toEqual([]);
    // CLIENT_1's coach link is old, but no workouts were added for them.
    const self = await s.inbox(CLIENT_1);
    expect(self.items.filter((i) => i.view === "client")).toEqual([]);
  });

  it("marks everything read", async () => {
    expect((await s.seen(COACH_A)).status).toBe(204);
    const body = await s.inbox(COACH_A);
    expect(body.unread).toEqual({ coach: 0, client: 0 });
    expect(body.items.every((i) => !i.unread)).toBe(true);
    // Only the caller's own marker moves.
    expect((await s.inbox(COACH_B)).unread.coach).toBe(2);
  });
});
