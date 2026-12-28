import type { Orm, RowOf } from "@formfuel/db/orm";
import { and } from "@formfuel/db/orm-client";
import {
  CLIENT_NOTE_KINDS,
  CLIENT_NOTE_SUBJECTS,
  uuidv7,
  type WorkoutNoteKind,
  type WorkoutNoteRecord,
} from "@formfuel/shared";
import { lastWriteWins, type SyncStatus, syncTimes } from "./last-write-wins";
import type { Models } from "./plan-days";

// Clients' notes and pain flags on their workouts, and their coaches' replies (PRD §15). Reads and
// writes go through Prisma 8. Their text is sensitive: it never goes to a log (PRD §20.3).

export interface NoteReply {
  id: string;
  coachId: string;
  coachName: string;
  body: string;
  createdAt: Date;
}

/** A client's note or pain flag, as the history shows it. */
export interface SessionNote {
  id: string;
  /** The exercise's position in the day, or null for the whole workout. */
  exercisePosition: number | null;
  kind: WorkoutNoteKind;
  body: string;
  /** The exercise's name, or the workout's title, as the client saw it. */
  subjectName: string | null;
  createdAt: Date;
  acknowledgedAt: Date | null;
  /** Oldest first. */
  replies: NoteReply[];
}

/** A note or pain flag a client wrote during a workout, not deleted. */
const isClientNote = (note: RowOf<"Note">) =>
  and(
    note.kind.in([...CLIENT_NOTE_KINDS]),
    note.subject.in([...CLIENT_NOTE_SUBJECTS]),
    note.deletedAt.isNull(),
  );

/** Pain flags no coach has acknowledged. */
export const openPainFlags = (models: Models) =>
  models.Note.where(isClientNote).where({ kind: "pain", acknowledgedAt: null });

const toReply = ({
  authorId,
  author,
  ...reply
}: {
  id: string;
  authorId: string;
  body: string;
  createdAt: Date;
  author: { displayName: string } | null;
}): NoteReply => ({ ...reply, coachId: authorId, coachName: author!.displayName });

/**
 * Whether it was this reply that acknowledged the pain flag, not "Reviewed" or another coach's
 * reply: both then have the same time. Taking such a reply back opens the flag again.
 */
const isAcknowledgedBy = (reply: { createdAt: Date } | null, acknowledgedAt: Date | null) =>
  reply !== null && reply.createdAt.getTime() === acknowledgedAt?.getTime();

/**
 * The client's own notes on these workouts and their exercises, by workout, oldest first. With the
 * replies of coach `repliesBy`, or every coach's when null.
 */
export async function listSessionNotes(
  models: Models,
  clientId: string,
  sessionIds: string[],
  repliesBy: string | null,
): Promise<Map<string, SessionNote[]>> {
  const rows = await models.Note.select(
    "id",
    "subjectId",
    "subjectPosition",
    "subjectName",
    "kind",
    "body",
    "createdAt",
    "acknowledgedAt",
  )
    .where({ authorId: clientId })
    .where((note) => note.subjectId.in(sessionIds))
    .where(isClientNote)
    .include("replies", (replies) =>
      replies
        .select("id", "authorId", "body", "createdAt")
        .with((all) => repliesBy !== null && all.where({ authorId: repliesBy }))
        .include("author", (author) => author.select("displayName"))
        .orderBy((reply) => reply.createdAt.asc()),
    )
    // The id is a UUIDv7 from the device's clock: the order they were written, even offline.
    .orderBy((note) => note.id.asc())
    .all();
  const bySession = new Map<string, SessionNote[]>();
  for (const { subjectId, subjectPosition, kind, replies, ...row } of rows) {
    const note = {
      ...row,
      exercisePosition: subjectPosition,
      // Only the client's kinds are read.
      kind: kind as WorkoutNoteKind,
      replies: replies.map(toReply),
    };
    bySession.set(subjectId, [...(bySession.get(subjectId) ?? []), note]);
  }
  return bySession;
}

/** The client's own workouts that notes are on, by id. */
async function sessionsOf(models: Models, clientId: string, ids: string[]) {
  const rows = await models.WorkoutSession.select("id", "localDate", "planDayTitle")
    .where({ clientId })
    .where((session) => session.id.in(ids))
    .all();
  return new Map(
    rows.map(({ id, localDate, planDayTitle }) => [id, { id, localDate, title: planDayTitle }]),
  );
}

export function noteService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  return {
    /**
     * Upserts the client's note by id when it is newer than the stored one (last write wins).
     * `retry` when its workout hasn't synced yet; `forbidden` when the note or the workout is
     * someone else's. Never changes a coach's acknowledgement.
     */
    async sync(clientId: string, record: WorkoutNoteRecord): Promise<SyncStatus> {
      const { Note, WorkoutSession } = models();
      const { id, subjectId } = record;
      const session = await WorkoutSession.select("clientId").first({ id: subjectId });
      if (!session) return "retry";
      if (session.clientId !== clientId) return "forbidden";
      const data = {
        subject: record.subject,
        subjectPosition: record.subjectPosition,
        subjectName: record.subjectName || null,
        kind: record.noteKind,
        body: record.body,
        ...syncTimes(record),
      };
      return lastWriteWins(clientId, record.updatedAt, {
        // A note never moves to another workout or author: the update matches both.
        updateIfOlder: () =>
          Note.where({ id, authorId: clientId, subjectId })
            .where((note) => note.updatedAt.lt(data.updatedAt))
            .updateAndCount(data),
        find: async () => {
          const row = await Note.select("authorId", "subjectId", "updatedAt").first({ id });
          if (!row) return null;
          const mine = row.authorId === clientId && row.subjectId === subjectId;
          return { clientId: mine ? clientId : "", updatedAt: row.updatedAt };
        },
        create: () => Note.select("id").create({ id, authorId: clientId, subjectId, ...data }),
      });
    },

    /**
     * The client's pain flags not acknowledged yet, oldest first, from any of their workouts,
     * finished or not (and from one they dropped), so a flag always reaches the coach.
     */
    async listOpenPainFlags(clientId: string) {
      const flags = await openPainFlags(models())
        .select("id", "body", "createdAt", "subject", "subjectName", "subjectId")
        .where({ authorId: clientId })
        .orderBy((note) => note.id.asc())
        .all();
      const sessions = await sessionsOf(
        models(),
        clientId,
        flags.map((flag) => flag.subjectId),
      );
      return flags.flatMap(({ subjectId, subject, ...flag }) => {
        const session = sessions.get(subjectId);
        if (!session) return [];
        const { localDate, title } = session;
        return [{ ...flag, wholeWorkout: subject === "session", localDate, sessionTitle: title }];
      });
    },

    /**
     * Marks a pain flag the client wrote as acknowledged, once: acknowledging again keeps the first
     * time. Returns that time, or null when the client has no such pain flag.
     */
    async acknowledgePainFlag(clientId: string, noteId: string, now: Date): Promise<Date | null> {
      await openPainFlags(models())
        .where({ id: noteId, authorId: clientId })
        .updateAndCount({ acknowledgedAt: now });
      const note = await models()
        .Note.select("acknowledgedAt")
        .where({ id: noteId, authorId: clientId, kind: "pain" })
        .where(isClientNote)
        .first();
      return note?.acknowledgedAt ?? null;
    },

    /**
     * The coach's reply to a note or pain flag the client wrote, in place of their earlier one. It
     * acknowledges a pain flag too. Null when the client has no such note.
     */
    async reply(coachId: string, clientId: string, noteId: string, body: string, now: Date) {
      return getOrm().transaction(async (tx) => {
        const { Note, NoteReply } = tx.orm.formfuel;
        const note = await Note.select("kind", "acknowledgedAt")
          .where({ id: noteId, authorId: clientId })
          .where(isClientNote)
          .first();
        if (!note) return null;
        const last = await NoteReply.select("createdAt").first({ noteId, authorId: coachId });
        const saved = await NoteReply.select("id", "authorId", "body", "createdAt")
          .include("author", (author) => author.select("displayName"))
          .upsert({
            conflictOn: ["noteId", "authorId"],
            create: { noteId, authorId: coachId, body, createdAt: now },
            // A changed reply is news again, under a new id: putting the old one away can't hide it.
            update: { id: uuidv7(), body, createdAt: now, seenAt: null },
          });
        const acknowledges =
          note.kind === "pain" &&
          (note.acknowledgedAt === null || isAcknowledgedBy(last, note.acknowledgedAt));
        if (acknowledges) await Note.where({ id: noteId }).updateAndCount({ acknowledgedAt: now });
        return {
          reply: toReply(saved),
          acknowledgedAt: acknowledges ? now : note.acknowledgedAt,
        };
      });
    },

    /**
     * Takes the coach's reply back; already gone is fine. It opens a pain flag again that this reply
     * acknowledged. Returns when the note is still acknowledged since, or null.
     */
    async removeReply(coachId: string, clientId: string, noteId: string): Promise<Date | null> {
      return getOrm().transaction(async (tx) => {
        const { Note, NoteReply } = tx.orm.formfuel;
        const note = await Note.select("acknowledgedAt")
          .where({ id: noteId, authorId: clientId })
          .where(isClientNote)
          .first();
        if (!note) return null;
        const reply = await NoteReply.select("createdAt")
          .where({ noteId, authorId: coachId })
          .deleteFirst();
        if (!isAcknowledgedBy(reply, note.acknowledgedAt)) return note.acknowledgedAt;
        await Note.where({ id: noteId }).updateAndCount({ acknowledgedAt: null });
        return null;
      });
    },

    /** Replies since `since` the client hasn't put away, newest first, with what they answer. */
    async listUnseenReplies(clientId: string, since: Date) {
      const rows = await models()
        .NoteReply.select("id", "authorId", "body", "createdAt")
        .where({ seenAt: null })
        .where((reply) => reply.createdAt.gte(since))
        .where((reply) => reply.note.some({ authorId: clientId }))
        .where((reply) => reply.note.some(isClientNote))
        .include("author", (author) => author.select("displayName"))
        .include("note", (note) =>
          note.select("kind", "body", "subject", "subjectId", "subjectName"),
        )
        .orderBy([(reply) => reply.createdAt.desc(), (reply) => reply.id.desc()])
        .all();
      const sessions = await sessionsOf(
        models(),
        clientId,
        rows.map((row) => row.note!.subjectId),
      );
      return rows.flatMap(({ note, ...row }) => {
        const { kind, body, subject, subjectId, subjectName } = note!;
        const session = sessions.get(subjectId);
        if (!session) return [];
        return [
          {
            ...toReply(row),
            note: {
              kind: kind as WorkoutNoteKind,
              body,
              subjectName,
              wholeWorkout: subject === "session",
            },
            session,
          },
        ];
      });
    },

    /** The client put a reply away. False when it isn't on one of their notes. */
    async markReplySeen(clientId: string, replyId: string, now: Date): Promise<boolean> {
      const reply = models()
        .NoteReply.where({ id: replyId })
        .where((row) => row.note.some({ authorId: clientId }));
      await reply.where({ seenAt: null }).updateAndCount({ seenAt: now });
      return (await reply.select("id").first()) !== null;
    },
  };
}

export type NoteService = ReturnType<typeof noteService>;
