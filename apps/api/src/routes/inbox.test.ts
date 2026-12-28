import { uuidv7 } from "@formfuel/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

// GET /me/inbox and POST /me/inbox/seen, on a real database: the caller's own notifications. A
// coach sees only their active clients' activity, a client only what their active coaches did
// (PRD §3.6). Notes, pain flags and replies never carry their text (PRD §20.3).

const NOW = new Date("2026-12-06T12:00:00.000Z");
const at = (time: string) => new Date(`2026-12-06T${time}:00.000Z`);
const OLD = new Date("2026-11-01T09:00:00.000Z"); // Past the 14-day window.
const { models, person, signedOut } = useTestApp({ now: () => NOW });

type Person = Awaited<ReturnType<typeof person>>;
let ana: Person;
let ben: Person;
let cam: Person;
let dee: Person;

interface Inbox {
  items: { id: string; kind: string; view: string; personName: string; unread: boolean }[];
  unread: { coach: number; client: number };
}
const inbox = async (who: Person) => (await (await who.call("GET", "/me/inbox")).json()) as Inbox;
const idsOf = async (who: Person) => (await inbox(who)).items.map((item) => item.id);
const seen = (who: Person, upTo = NOW.toISOString()) =>
  who.call("POST", "/me/inbox/seen", { upTo });

const connect = (coach: Person, client: Person, createdAt = OLD) =>
  models.CoachClient.create({
    coachId: coach.id,
    clientId: client.id,
    status: "active",
    createdAt,
  });
const endLink = (coach: Person, client: Person) =>
  models.CoachClient.where({ coachId: coach.id, clientId: client.id }).updateAndCount({
    status: "ended",
    endedAt: NOW,
  });

const session = async (
  client: Person,
  completedReceivedAt: Date | null,
  row: { deletedAt?: Date; completedAt?: Date } = {},
) =>
  (
    await models.WorkoutSession.select("id").create({
      id: uuidv7(),
      clientId: client.id,
      localDate: "2026-12-06",
      startedAt: at("07:00"),
      completedAt: completedReceivedAt,
      completedReceivedAt,
      planDayTitle: "Push day",
      updatedAt: NOW,
      ...row,
    })
  ).id;

const note = async (
  author: Person,
  subjectId: string,
  kind: "note" | "pain",
  createdAt: Date,
  deletedAt: Date | null = null,
) => {
  const id = uuidv7();
  await models.Note.create({
    id,
    authorId: author.id,
    subject: "session",
    subjectId,
    subjectName: "Push day",
    kind,
    body: "Left knee hurts on the way down",
    createdAt,
    updatedAt: createdAt,
    deletedAt,
  });
  return id;
};

const reply = (author: Person, noteId: string) =>
  models.NoteReply.select("id").create({
    noteId,
    authorId: author.id,
    body: "Go lighter",
    createdAt: at("10:00"),
  });

/** The coach's calendar for the client. */
const calendar = async (coach: Person, client: Person) => {
  const plan = await models.Plan.select("id").create({
    ownerId: coach.id,
    forClientId: client.id,
    title: "Calendar",
  });
  const { id } = await models.Assignment.select("id").create({
    planId: plan.id,
    coachId: coach.id,
    clientId: client.id,
    scheduleMode: "calendar",
  });
  return id;
};

const workout = async (
  assignmentId: string,
  localDate: string,
  createdAt: Date,
  moved: { clientMovedAt?: Date; clientMovedFrom?: string } = {},
) =>
  (
    await models.ScheduledWorkout.select("id").create({
      id: uuidv7(),
      assignmentId,
      dayTitle: "Legs",
      localDate,
      createdAt,
      ...moved,
    })
  ).id;

beforeEach(async () => {
  [ana, ben, cam, dee] = await Promise.all([
    person({ displayName: "Ana", isCoach: true }),
    person({ displayName: "Ben", isCoach: true }),
    person({ displayName: "Cam" }),
    person({ displayName: "Dee" }),
  ]);
  await connect(ana, cam);
  // Dee left Ana and trains with Ben: nothing of theirs reaches Ana.
  await connect(ana, dee);
  await endLink(ana, dee);
  await connect(ben, dee);
});

describe("a coach's inbox", () => {
  it("shows their active clients' recent activity, newest first", async () => {
    const done = await session(cam, at("09:00"));
    const pain = await note(cam, done, "pain", at("09:05"));
    const plain = await note(cam, done, "note", at("09:06"));
    const invite = await models.Invite.select("id").create({
      tokenHash: uuidv7(),
      coachId: ana.id,
      expiresAt: NOW,
      acceptedAt: new Date("2026-12-05T09:00:00.000Z"),
      acceptedByUserId: cam.id,
    });
    // Left out: too old, not finished, deleted.
    await session(cam, OLD);
    await session(cam, null);
    await session(cam, at("09:00"), { deletedAt: NOW });
    await note(cam, done, "pain", OLD);
    await note(cam, done, "note", at("09:07"), NOW);

    const line = { view: "coach", personId: cam.id, personName: "Cam", count: null, date: null };
    expect(await inbox(ana)).toEqual({
      items: [
        { kind: "note", id: `note:${plain}`, title: null, sessionId: done, at: at("09:06") },
        { kind: "painFlag", id: `painFlag:${pain}`, title: null, sessionId: done, at: at("09:05") },
        {
          kind: "workoutFinished",
          id: `workoutFinished:${done}`,
          title: "Push day",
          sessionId: done,
          at: at("09:00"),
        },
        {
          kind: "inviteAccepted",
          id: `inviteAccepted:${invite.id}`,
          title: null,
          sessionId: null,
          at: new Date("2026-12-05T09:00:00.000Z"),
        },
      ].map((item) => ({ ...line, ...item, at: item.at.toISOString(), unread: true })),
      unread: { coach: 4, client: 0 },
    });
  });

  it("leaves out an ended client and another coach's clients", async () => {
    const done = await session(dee, at("09:00"));
    const pain = await note(dee, done, "pain", at("09:05"));
    expect(await idsOf(ana)).toEqual([]);
    expect(await idsOf(ben)).toEqual([`painFlag:${pain}`, `workoutFinished:${done}`]);
    // The client's own workouts aren't news to them.
    expect(await idsOf(dee)).toEqual([]);
  });

  it("never returns a note's or pain flag's text, or what it is about", async () => {
    const done = await session(cam, null);
    await note(cam, done, "pain", at("09:05"));
    const text = await (await ana.call("GET", "/me/inbox")).text();
    expect(text).toContain("painFlag:");
    expect(text).not.toContain("knee");
    expect(text).not.toContain("Push day");
  });

  it("shows a workout the client moved, only to the coach whose calendar it is on", async () => {
    await connect(ben, cam);
    const assignment = await calendar(ana, cam);
    const moved = { clientMovedAt: at("08:00"), clientMovedFrom: "2026-12-05" };
    const id = await workout(assignment, "2026-12-08", OLD, moved);
    // Trained on its planned date after all, and one the client never moved.
    await workout(assignment, "2026-12-05", OLD, moved);
    await workout(assignment, "2026-12-09", OLD);
    expect((await inbox(ana)).items).toMatchObject([
      { id: `workoutMoved:${id}`, title: "Legs", date: "2026-12-08", personId: cam.id },
    ]);
    expect(await idsOf(ben)).toEqual([]);
  });

  it("follows a workout the client moves in the app, until it is moved back or by the coach", async () => {
    const id = uuidv7();
    const added = await ana.call("POST", `/clients/${cam.id}/calendar`, {
      entries: [{ id, localDate: "2026-12-08", title: "Legs" }],
      calendarTitle: "Calendar",
      localDate: "2026-12-06",
    });
    expect(added.status).toBe(201);
    const move = (localDate: string, who = cam) =>
      who.call("PATCH", `/clients/${cam.id}/schedule/${id}`, { localDate });
    expect((await move("2026-12-09")).status).toBe(204);
    expect((await inbox(ana)).items).toMatchObject([{ kind: "workoutMoved", date: "2026-12-09" }]);
    expect((await move("2026-12-08")).status).toBe(204);
    expect(await idsOf(ana)).toEqual([]);
    await move("2026-12-10");
    expect(await idsOf(ana)).toHaveLength(1);
    // The coach's own move isn't news to them.
    expect((await move("2026-12-11", ana)).status).toBe(204);
    expect(await idsOf(ana)).toEqual([]);
  });
});

describe("a client's inbox", () => {
  it("shows the workouts their coach added, grouped", async () => {
    const assignment = await calendar(ben, dee);
    for (const date of ["2026-12-07", "2026-12-09", "2026-12-11"]) {
      await workout(assignment, date, at("10:00"));
    }
    await workout(assignment, "2026-12-14", at("11:00"));
    await workout(assignment, "2026-11-02", OLD);
    const line = {
      kind: "workoutsScheduled",
      view: "client",
      personId: ben.id,
      personName: "Ben",
      title: null,
      date: null,
      sessionId: null,
      unread: true,
    };
    const id = (time: Date) => `workoutsScheduled:${assignment}:${time.getTime()}`;
    expect(await inbox(dee)).toEqual({
      items: [
        { ...line, id: id(at("11:00")), at: at("11:00").toISOString(), count: 1 },
        { ...line, id: id(at("10:00")), at: at("10:00").toISOString(), count: 3 },
      ],
      unread: { coach: 0, client: 2 },
    });
    await endLink(ben, dee);
    expect(await idsOf(dee)).toEqual([]);
  });

  it("leaves out workouts added before the coach, or on a calendar that isn't theirs", async () => {
    const eli = await person();
    await connect(ben, eli, at("11:00"));
    await workout(await calendar(ben, eli), "2026-12-07", at("10:00"));
    await workout(await calendar(ana, dee), "2026-12-07", at("10:00"));
    expect(await idsOf(eli)).toEqual([]);
    expect(await idsOf(dee)).toEqual([]);
  });

  it("points to the workout their coach replied about, never with the text", async () => {
    const done = await session(dee, OLD);
    const written = await note(dee, done, "pain", OLD);
    const { id } = await reply(ben, written);
    // From a coach who isn't theirs any more, and on a note they deleted.
    await reply(ana, written);
    await reply(ben, await note(dee, done, "note", OLD, NOW));
    const text = await (await dee.call("GET", "/me/inbox")).text();
    expect((JSON.parse(text) as Inbox).items).toMatchObject([
      { id: `coachReplied:${id}`, view: "client", personId: ben.id, sessionId: done },
    ]);
    expect(text).not.toContain("lighter");
    expect(text).not.toContain("knee");
  });
});

describe("reading the inbox", () => {
  it("needs a signed-in user", async () => {
    expect((await signedOut("GET", "/me/inbox")).status).toBe(401);
    expect((await signedOut("POST", "/me/inbox/seen", { upTo: NOW })).status).toBe(401);
  });

  it("marks only the caller's own as read", async () => {
    await connect(ben, cam);
    await session(cam, at("09:00"));
    expect((await seen(ana)).status).toBe(204);
    const mine = await inbox(ana);
    expect(mine.unread).toEqual({ coach: 0, client: 0 });
    expect(mine.items.map((item) => item.unread)).toEqual([false]);
    expect((await inbox(ben)).unread.coach).toBe(1);
  });

  it("keeps a workout synced late, after the inbox was read, as new", async () => {
    await session(cam, at("09:00"));
    await seen(ana, at("10:00").toISOString());
    // Finished offline in the morning, received by the server after the coach looked.
    const late = await session(cam, at("11:00"), { completedAt: at("08:00") });
    const body = await inbox(ana);
    expect(body.items[0]).toMatchObject({ id: `workoutFinished:${late}`, unread: true });
    expect(body.unread.coach).toBe(1);
  });

  it("only marks read up to the newest line shown, never past now", async () => {
    await session(cam, at("09:00"));
    await session(cam, at("09:06"));
    await seen(ana, "2026-12-06T09:05:30.000Z");
    expect((await inbox(ana)).unread.coach).toBe(1);
    await seen(ana, "2030-01-01T00:00:00.000Z");
    expect((await inbox(ana)).unread.coach).toBe(0);
    expect(await models.User.first({ id: ana.id })).toMatchObject({ inboxSeenAt: NOW });
    expect((await seen(ana, "yesterday")).status).toBe(422);
  });
});
