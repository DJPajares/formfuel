import type { Orm } from "@formfuel/db/orm";
import { CLIENT_NOTE_SUBJECTS } from "@formfuel/shared";

// The notifications inbox, read from activity that is already stored. Reads and writes go through
// Prisma 8. Never a note's, pain flag's or reply's text, or what it is about (PRD §20.3): the
// inbox only points to it.

/** One line in the inbox. */
export interface InboxEvent {
  /** Stable across reads: the kind and the row it comes from. */
  id: string;
  kind:
    | "workoutFinished"
    | "painFlag"
    | "note"
    | "inviteAccepted"
    | "workoutsScheduled"
    | "workoutMoved"
    | "coachReplied";
  /** Which view it belongs to: a coach's client activity, or the client's own plan. */
  view: "coach" | "client";
  at: Date;
  /** The client (coach view) or the coach (client view) it is about. */
  personId: string;
  personName: string;
  /** The workout's day title, when there is one. */
  title: string | null;
  /** How many workouts, for workoutsScheduled. */
  count: number | null;
  /** The workout's new date, for workoutMoved. */
  date: string | null;
  /** The workout it is about, to open it. */
  sessionId: string | null;
}

/** What only some kinds of line have. */
const NOTHING = { title: null, count: null, date: null, sessionId: null };

export function inboxService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  /** What the coach's active clients did. */
  async function coachEvents(coachId: string, since: Date, limit: number): Promise<InboxEvent[]> {
    const { CoachClient, Invite, Note, ScheduledWorkout, WorkoutSession } = models();
    const links = await CoachClient.select("clientId")
      .where({ coachId, status: "active" })
      .include("client", (client) => client.select("displayName"))
      .all();
    if (links.length === 0) return [];
    const names = new Map(links.map((link) => [link.clientId, link.client!.displayName]));
    const clientIds = [...names.keys()];
    const about = (clientId: string) => ({
      ...NOTHING,
      view: "coach" as const,
      personId: clientId,
      personName: names.get(clientId) ?? "",
    });
    const [finished, notes, invites, moved] = await Promise.all([
      WorkoutSession.select("id", "clientId", "completedReceivedAt", "planDayTitle")
        .where({ deletedAt: null })
        .where((session) => session.clientId.in(clientIds))
        .where((session) => session.completedReceivedAt.gte(since))
        .orderBy((session) => session.completedReceivedAt.desc())
        .limit(limit)
        .all(),
      Note.select("id", "authorId", "kind", "createdAt", "subjectId")
        .where({ deletedAt: null })
        .where((note) => note.authorId.in(clientIds))
        .where((note) => note.kind.in(["note", "pain"]))
        .where((note) => note.subject.in([...CLIENT_NOTE_SUBJECTS]))
        .where((note) => note.createdAt.gte(since))
        .orderBy((note) => note.createdAt.desc())
        .limit(limit)
        .all(),
      Invite.select("id", "acceptedAt", "acceptedByUserId")
        .where({ coachId })
        .where((invite) => invite.acceptedByUserId.in(clientIds))
        .where((invite) => invite.acceptedAt.gte(since))
        .orderBy((invite) => invite.acceptedAt.desc())
        .limit(limit)
        .all(),
      // Only on this coach's own calendar: they aren't told about another coach's (PRD §3.6).
      ScheduledWorkout.select("id", "clientMovedAt", "clientMovedFrom", "localDate", "dayTitle")
        .where((workout) => workout.clientMovedAt.gte(since))
        .where((workout) =>
          workout.assignment.some((assignment) => assignment.clientId.in(clientIds)),
        )
        .where((workout) => workout.assignment.some({ coachId }))
        .include("assignment", (assignment) => assignment.select("clientId"))
        .include("planDay", (day) => day.select("title"))
        .orderBy((workout) => workout.clientMovedAt.desc())
        .limit(limit)
        .all(),
    ]);
    return [
      ...finished.map((row) => ({
        ...about(row.clientId),
        id: `workoutFinished:${row.id}`,
        kind: "workoutFinished" as const,
        at: row.completedReceivedAt!,
        title: row.planDayTitle,
        sessionId: row.id,
      })),
      ...notes.map((row) => {
        const kind = row.kind === "pain" ? ("painFlag" as const) : ("note" as const);
        return {
          ...about(row.authorId),
          id: `${kind}:${row.id}`,
          kind,
          at: row.createdAt,
          sessionId: row.subjectId,
        };
      }),
      ...invites.map((row) => ({
        ...about(row.acceptedByUserId!),
        id: `inviteAccepted:${row.id}`,
        kind: "inviteAccepted" as const,
        at: row.acceptedAt!,
      })),
      // Not one they trained on its planned date after all.
      ...moved
        .filter((row) => row.clientMovedFrom !== row.localDate)
        .map((row) => ({
          ...about(row.assignment!.clientId),
          id: `workoutMoved:${row.id}`,
          kind: "workoutMoved" as const,
          at: row.clientMovedAt!,
          title: row.planDay?.title ?? row.dayTitle,
          date: row.localDate,
        })),
    ];
  }

  /** What the client's active coaches did for them. */
  async function clientEvents(clientId: string, since: Date, limit: number): Promise<InboxEvent[]> {
    const { CoachClient, NoteReply, ScheduledWorkout } = models();
    const links = await CoachClient.select("coachId", "createdAt")
      .where({ clientId, status: "active" })
      .include("coach", (coach) => coach.select("displayName"))
      .all();
    if (links.length === 0) return [];
    const names = new Map(links.map((link) => [link.coachId, link.coach!.displayName]));
    const about = (coachId: string) => ({
      ...NOTHING,
      view: "client" as const,
      personId: coachId,
      personName: names.get(coachId) ?? "",
    });
    const [replies, scheduled] = await Promise.all([
      NoteReply.select("id", "authorId", "createdAt")
        .where((reply) => reply.authorId.in([...names.keys()]))
        .where((reply) => reply.note.some({ authorId: clientId, deletedAt: null }))
        .where((reply) => reply.createdAt.gte(since))
        .include("note", (note) => note.select("subjectId"))
        .orderBy((reply) => reply.createdAt.desc())
        .limit(limit)
        .all(),
      // Each coach's own calendar (not one the client keeps while solo), and only what they
      // added since they started coaching, not workouts planned before.
      Promise.all(
        links.map(async (link) => {
          const from = since > link.createdAt ? since : link.createdAt;
          const groups = await ScheduledWorkout.where((workout) => workout.createdAt.gte(from))
            .where((workout) => workout.assignment.some({ clientId, coachId: link.coachId }))
            .groupBy("assignmentId", "createdAt")
            .aggregate((workouts) => ({ count: workouts.count() }));
          return groups.map((group) => ({ ...group, coachId: link.coachId }));
        }),
      ),
    ]);
    return [
      ...replies.map((row) => ({
        ...about(row.authorId),
        id: `coachReplied:${row.id}`,
        kind: "coachReplied" as const,
        at: row.createdAt,
        sessionId: row.note!.subjectId,
      })),
      ...scheduled.flat().map((row) => ({
        ...about(row.coachId),
        id: `workoutsScheduled:${row.assignmentId}:${row.createdAt.getTime()}`,
        kind: "workoutsScheduled" as const,
        at: row.createdAt,
        count: row.count,
      })),
    ];
  }

  return {
    /**
     * Activity since `since`, newest first, at most `limit`: for a coach, their active clients'
     * finished workouts, notes, pain flags and moved workouts, and accepted invites; for a client,
     * replies from their active coaches and workouts those coaches added to their calendar.
     */
    async list(userId: string, since: Date, limit: number): Promise<InboxEvent[]> {
      const events = await Promise.all([
        coachEvents(userId, since, limit),
        clientEvents(userId, since, limit),
      ]);
      // Ties by id, so the order is stable.
      return events
        .flat()
        .toSorted((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id))
        .slice(0, limit);
    },

    /** Up to when the user has read their inbox; null before the first time. */
    async seenAt(userId: string): Promise<Date | null> {
      const user = await models().User.select("inboxSeenAt").first({ id: userId });
      return user?.inboxSeenAt ?? null;
    },

    /** Marks read everything received up to `upTo`. */
    async markSeen(userId: string, upTo: Date): Promise<void> {
      await models().User.where({ id: userId }).updateAndCount({ inboxSeenAt: upTo });
    },
  };
}

export type InboxService = ReturnType<typeof inboxService>;
