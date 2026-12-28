import { Prisma, type PrismaClient } from "@formfuel/db";
import {
  isTrackingMode,
  isWorkoutSection,
  uuidv7,
  E1RM_MAX_REPS,
  CLIENT_NOTE_KINDS,
  CLIENT_NOTE_SUBJECTS,
  incomingWins,
  type LoggedSetRecord,
  type WorkoutDayRecord,
  type WorkoutNoteKind,
  type WorkoutNoteRecord,
  type WorkoutCopy,
  type WorkoutSessionRecord,
  type RecordSet,
  resolveTrainingWith,
  type SetType,
  swapSuggestions,
  type ExerciseProgressSet,
  type WeeklyTargetChangeRecord,
} from "@formfuel/shared";
import { type ScheduledWorkoutRecord, toScheduledRecord } from "./services/calendar";

/** The user fields the API returns and authorizes with. */
export interface UserRecord {
  id: string;
  displayName: string;
  unitPreference: "kg" | "lb";
  isCoach: boolean;
  /** Solo mode (PRD §19). Only in effect while the user has no active coach. */
  selfCoached: boolean;
  /** Days a week they said they can train (1 to 7). Nothing sets it any more. */
  trainingDaysPerWeek: number | null;
}

export interface UserUpdate {
  displayName?: string | undefined;
  unitPreference?: "kg" | "lb" | undefined;
  isCoach?: true | undefined;
  selfCoached?: boolean | undefined;
}

export interface ExerciseRecord {
  id: string;
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string;
  category: string;
  imagePath: string | null;
  videoUrl: string | null;
  /** A licensed library clip's file name (seeded exercises only). */
  animationClip: string | null;
  defaultCues: string[];
}

export interface ClientSummaryRecord {
  id: string;
  displayName: string;
  unitPreference: "kg" | "lb";
  /** The client trains on one of this coach's plans now: their calendar. */
  hasPlan: boolean;
}

/** One active client's week, for the coach's client list (PRD §13). */
export interface ClientActivityRecord {
  clientId: string;
  /** Whether this coach has a plan running for them. */
  hasPlan: boolean;
  /** The date of the plan's last scheduled workout, or null. */
  lastScheduledDate: string | null;
  /** The active assignment's scheduled workouts in the week. */
  scheduled: ScheduledWorkoutRecord[];
  /** Non-deleted sessions started in the week. */
  sessions: { localDate: string; completed: boolean }[];
  /** The local date of the last finished session, or null. */
  lastSessionDate: string | null;
  /** Days in the week with at least one food entry or an answered check-in (PRD §12.3). */
  foodLogDays: number;
  /** Pain flags on the client's sessions the coach hasn't acknowledged, from any week. */
  openPainFlags: number;
}

/** A finished session with its sets, for session history (PRD §13). */
/** A workout in a digest week: deleted ones only count for their pain flags. */
export interface DigestSessionRecord {
  id: string;
  localDate: string;
  title: string | null;
  completedAt: Date | null;
  deleted: boolean;
  readinessEnergy: number | null;
  readinessSoreness: number | null;
  /** Its sets that are not deleted, with the exercise's name. */
  sets: (RecordSet & { exerciseName: string })[];
  /** The client's pain flags on the workout and its exercises. */
  painFlags: { acknowledged: boolean }[];
}

/** A finished workout with sets and muscle metadata, oldest first, for client progress. */
export interface ProgressSessionRecord {
  id: string;
  localDate: string;
  sets: ExerciseProgressSet[];
}

export interface SessionHistoryRecord {
  id: string;
  localDate: string;
  title: string | null;
  startedAt: Date;
  completedAt: Date;
  readinessEnergy: number | null;
  readinessSoreness: number | null;
  /** The client's notes on the session and its exercises, oldest first. */
  notes: SessionNoteRecord[];
  sets: {
    id: string;
    exerciseId: string;
    exerciseName: string;
    swappedFromName: string | null;
    exercisePosition: number;
    position: number;
    setType: SetType;
    reps: number;
    loadKg: number;
    durationSeconds: number | null;
    prescribedRepMin: number | null;
    prescribedRepMax: number | null;
    prescribedLoadKg: number | null;
    prescribedRir: number | null;
    prescribedDurationSeconds: number | null;
    category?: string;
  }[];
}

/** A client's note or pain flag in session history (PRD §15). */
export interface SessionNoteRecord {
  id: string;
  /** The exercise's position in the day, or null for the whole session. */
  exercisePosition: number | null;
  kind: WorkoutNoteKind;
  body: string;
  /** The exercise's name, or the workout's title, as the client saw it. */
  subjectName: string | null;
  createdAt: Date;
  acknowledgedAt: Date | null;
  /** Their coaches' replies, oldest first; only their own for a coach. */
  replies: NoteReplyRecord[];
}

export interface NoteReplyRecord {
  id: string;
  coachId: string;
  coachName: string;
  body: string;
  createdAt: Date;
}

/** A reply the client hasn't put away yet, with what it answers (PRD §15). */
export interface UnseenReplyRecord extends NoteReplyRecord {
  note: { kind: WorkoutNoteKind; body: string; subjectName: string | null; wholeWorkout: boolean };
  session: { id: string; localDate: string; title: string | null };
}

/** One of the client's workouts, also one in progress, never finished or dropped with a note. */
export type SessionDetailRecord = Omit<SessionHistoryRecord, "completedAt"> & {
  completedAt: Date | null;
};

/** A pain flag the coach hasn't acknowledged, with the workout it was written in (PRD §15). */
export interface PainFlagRecord {
  id: string;
  body: string;
  createdAt: Date;
  wholeWorkout: boolean;
  subjectName: string | null;
  localDate: string;
  sessionTitle: string | null;
}

/** The outcome of one synced record (PRD §20.1). */
export type SyncStatus = "applied" | "stale" | "forbidden" | "retry";

/**
 * Data access the API routes need. Routes depend on this interface, so tests run against an
 * in-memory store and production against Prisma.
 */
export interface Store {
  /** Returns the user, creating the row on their first request. */
  ensureUser(id: string, defaults: { displayName: string }): Promise<UserRecord>;
  updateUser(id: string, update: UserUpdate): Promise<UserRecord>;
  /**
   * Deletes the user and everything that is theirs, including the plans they made for clients.
   * Other people's logs stay: a custom exercise they were given is retired, not deleted.
   */
  deleteUser(id: string, now: Date): Promise<void>;
  /** True only while `coachId` is the client's coach with status `active`. */
  isActiveCoachOf(coachId: string, clientId: string): Promise<boolean>;
  /** True while the user has an active coach. */
  hasActiveCoach(clientId: string): Promise<boolean>;
  /**
   * Whose plan the client trains with: their chosen active coach, or their own id in solo mode.
   * With no valid choice, their oldest active coach, else themselves when solo, else null.
   */
  trainingWith(clientId: string): Promise<string | null>;

  /** The client's non-deleted sessions whose start date is between `from` and `to`, inclusive. */
  listSessionsBetween(
    clientId: string,
    from: string,
    to: string,
  ): Promise<{ localDate: string; completed: boolean }[]>;
  /** How many of the client's non-deleted sessions are finished, only those dated on or after
   * `from` when it is given. */
  countFinishedSessions(clientId: string, from?: string): Promise<number>;
  /** Local dates of every finished, non-deleted session for the client. */
  listFinishedSessionDates(clientId: string): Promise<string[]>;
  /** Historical weekly target changes for the client under `coachId`, oldest first. */
  listWeeklyTargetChanges(
    clientId: string,
    coachId: string | null,
  ): Promise<WeeklyTargetChangeRecord[]>;
  /** Every finished, non-deleted session for the client, oldest first, with sets and muscles. */
  listProgressSessions(clientId: string): Promise<ProgressSessionRecord[]>;
  /** For the coach's profile: their active clients, their plans, and the workouts those clients
   * finished with a date between `from` and `to`, inclusive. Counts only. */
  coachCounts(
    coachId: string,
    from: string,
    to: string,
  ): Promise<{ activeClients: number; plans: number; clientWorkouts: number }>;
  /** Lists active clients of `coachId`. */
  listActiveClients(coachId: string): Promise<ClientSummaryRecord[]>;
  /**
   * A day of the client's active plan with, for each of its exercises, the sets of the last
   * finished session that logged it. Null when the day isn't in their active plan.
   */
  getWorkoutDay(clientId: string, dayId: string): Promise<WorkoutDayRecord | null>;
  /**
   * The client's latest unfinished session started since `since`, and session `known` if it is
   * theirs, finished or deleted too. Each with all its sets, deleted ones included.
   */
  listOpenWorkouts(clientId: string, since: Date, known?: string): Promise<WorkoutCopy[]>;
  /**
   * Upserts the client's record by id when it is newer than the stored one (last write wins);
   * `forbidden` when the id is another user's. A link to an assignment or plan day that isn't the
   * client's is dropped (stored as null), so history never points at someone else's plan.
   */
  syncWorkoutSession(clientId: string, record: WorkoutSessionRecord): Promise<SyncStatus>;
  /**
   * Like syncWorkoutSession, for a set in one of the client's sessions. `retry` when the session
   * hasn't synced yet; `forbidden` when it is someone else's or the exercise doesn't exist.
   */
  syncLoggedSet(clientId: string, record: LoggedSetRecord): Promise<SyncStatus>;
  /**
   * Like syncLoggedSet, for the client's note on one of their sessions. The client is the
   * author. A coach's acknowledgement is never changed by the client's sync.
   */
  syncNote(clientId: string, record: WorkoutNoteRecord): Promise<SyncStatus>;
  /**
   * Marks a pain flag the client wrote as acknowledged, once: acknowledging again keeps the first
   * time. Returns that time, or null when the client has no such pain flag.
   */
  acknowledgePainFlag(clientId: string, noteId: string, now: Date): Promise<Date | null>;
  /**
   * The coach's reply to a note or pain flag the client wrote, in place of their earlier one. It
   * acknowledges a pain flag too. Null when the client has no such note.
   */
  replyToNote(
    coachId: string,
    clientId: string,
    noteId: string,
    body: string,
    now: Date,
  ): Promise<{ reply: NoteReplyRecord; acknowledgedAt: Date | null } | null>;
  /**
   * Takes the coach's reply back; already gone is fine. It opens a pain flag again that this reply
   * acknowledged. Returns when the note is still acknowledged since, or null.
   */
  removeReply(coachId: string, clientId: string, noteId: string): Promise<Date | null>;
  /** Replies since `since` the client hasn't put away, newest first. */
  listUnseenReplies(clientId: string, since: Date): Promise<UnseenReplyRecord[]>;
  /** The client put a reply away. False when it isn't on one of their notes. */
  markReplySeen(clientId: string, replyId: string, now: Date): Promise<boolean>;
  /**
   * The client's pain flags not acknowledged yet, oldest first, from any of their workouts,
   * finished or not (and from one they dropped), so a flag always reaches the coach.
   */
  listOpenPainFlags(clientId: string): Promise<PainFlagRecord[]>;
  /** The weekly target the client's week ending `weekEnd` counts against (see targetForWeek). */
  /** The weekly target `coachId`'s plan set for the client in the week ending `weekEnd`. */
  weeklyTargetFor(
    clientId: string,
    coachId: string | null,
    weekEnd: string,
  ): Promise<number | null>;
  /**
   * The client's workouts started from `from` to `to`, inclusive, deleted ones too (marked), in
   * the order they were done.
   */
  listDigestSessions(clientId: string, from: string, to: string): Promise<DigestSessionRecord[]>;
  /** For each active client of `coachId`, their week from `from` to `to`, inclusive. */
  clientActivity(coachId: string, from: string, to: string): Promise<ClientActivityRecord[]>;
  /**
   * The client's finished sessions completed before `before` (all when null), newest first, at
   * most `limit`, with their sets in workout order.
   */
  listSessionHistory(
    clientId: string,
    before: Date | null,
    limit: number,
    /** Whose replies to the client's notes to include; null for every coach's. */
    repliesBy: string | null,
  ): Promise<SessionHistoryRecord[]>;
  /** One workout with its sets and notes. A dropped one only while a note on it stays. */
  getSessionDetail(
    clientId: string,
    sessionId: string,
    repliesBy: string | null,
  ): Promise<SessionDetailRecord | null>;
  /** The best working sets of these exercises (most reps at each load, overall and within the
   *  estimated-1RM range) from the client's sessions finished before `before`: enough for PRs. */
  listWorkingSetsBefore(
    clientId: string,
    exerciseIds: readonly string[],
    before: Date,
  ): Promise<RecordSet[]>;
}

/** Drops keys whose value is undefined, so an update only sets the fields it was given. */
export function definedFields<T extends object>(
  value: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

/** A unique index refused the write: a racing first request, or a client who already has a coach. */
const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/**
 * Whether it was this reply that acknowledged the pain flag, not "Reviewed" or another coach's
 * reply: both then have the same time. Taking such a reply back opens the flag again.
 */
export const isAcknowledgedBy = (reply: { createdAt: Date } | null, acknowledgedAt: Date | null) =>
  reply !== null && reply.createdAt.getTime() === acknowledgedAt?.getTime();

const userSelect = {
  id: true,
  displayName: true,
  unitPreference: true,
  isCoach: true,
  selfCoached: true,
  trainingDaysPerWeek: true,
} satisfies Prisma.UserSelect;

function toUtcDate(localDate: string): Date {
  return new Date(`${localDate}T00:00:00.000Z`);
}

function fromUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function prismaStore(getDb: () => PrismaClient): Store {
  return {
    ...prismaAssignmentStore(getDb),
    ...prismaWorkoutStore(getDb),
    async deleteUser(id, now) {
      await getDb().$transaction(
        async (tx) => {
          // Before their plans go: which of their exercises other people logged or were given. A
          // client may still have sets to sync for one of those, so being in a plan is enough.
          const others = { clientId: { not: id } };
          await tx.exercise.updateMany({
            where: {
              ownerCoachId: id,
              OR: [
                { loggedSets: { some: { session: others } } },
                { swappedFrom: { some: { session: others } } },
                {
                  planExercises: {
                    some: { planDay: { plan: { assignments: { some: others } } } },
                  },
                },
              ],
            },
            data: {
              ownerCoachId: null,
              retiredAt: now,
              defaultCues: [],
              videoUrl: null,
              imagePath: null,
            },
          });
          // Exercises a coach left retired that maybe only this person's history still uses.
          const mine = { clientId: id };
          const leftBehind = await tx.exercise.findMany({
            where: {
              retiredAt: { not: null },
              OR: [
                { loggedSets: { some: { session: mine } } },
                { swappedFrom: { some: { session: mine } } },
              ],
            },
            select: { id: true },
          });
          // Their own use of the rest would block deleting it (Restrict).
          await tx.workoutSession.deleteMany({ where: { clientId: id } });
          // Clients keep their sessions of these plans.
          const theirs = { OR: [{ ownerId: id }, { forClientId: id }] };
          await unlinkSessions(tx, theirs);
          await tx.plan.deleteMany({ where: theirs });
          await tx.exercise.deleteMany({ where: { ownerCoachId: id } });
          await tx.exercise.deleteMany({
            where: {
              id: { in: leftBehind.map((exercise) => exercise.id) },
              ownerCoachId: null,
              loggedSets: { none: {} },
              swappedFrom: { none: {} },
              planExercises: { none: {} },
            },
          });
          // The name a coach typed on the invite is about them too.
          await tx.invite.updateMany({
            where: { acceptedByUserId: id },
            data: { clientName: null },
          });
          // Everything else cascades. deleteMany: already gone is fine.
          await tx.user.deleteMany({ where: { id } });
        },
        { timeout: 20_000 },
      );
    },
    async ensureUser(id, { displayName }) {
      const db = getDb();
      const existing = await db.user.findUnique({ where: { id }, select: userSelect });
      if (existing) return existing;
      try {
        return await db.user.create({
          data: { id, displayName },
          select: userSelect,
        });
      } catch (err) {
        // Two first requests raced: the other one created the row.
        if (isUniqueViolation(err)) {
          return db.user.findUniqueOrThrow({ where: { id }, select: userSelect });
        }
        throw err;
      }
    },

    updateUser(id, update) {
      return getDb().user.update({
        where: { id },
        data: definedFields(update),
        select: userSelect,
      });
    },

    async isActiveCoachOf(coachId, clientId) {
      const link = await getDb().coachClient.findFirst({
        where: { coachId, clientId, status: "active" },
        select: { id: true },
      });
      return link !== null;
    },

    async trainingWith(clientId) {
      const db = getDb();
      const [user, links] = await Promise.all([
        db.user.findUnique({
          where: { id: clientId },
          select: { trainingWithId: true, isCoach: true, selfCoached: true },
        }),
        db.coachClient.findMany({
          where: { clientId, status: "active" },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { coachId: true },
        }),
      ]);
      if (!user) return null;
      return resolveTrainingWith({
        clientId,
        chosen: user.trainingWithId,
        solo: user.isCoach && user.selfCoached,
        coachIds: links.map((link) => link.coachId),
      });
    },

    async hasActiveCoach(clientId) {
      const link = await getDb().coachClient.findFirst({
        where: { clientId, status: "active" },
        select: { id: true },
      });
      return link !== null;
    },

    async listActiveClients(coachId) {
      const links = await getDb().coachClient.findMany({
        where: { coachId, status: "active" },
        orderBy: { client: { displayName: "asc" } },
        select: {
          client: {
            select: {
              id: true,
              displayName: true,
              unitPreference: true,
              invitesAccepted: {
                where: { coachId },
                orderBy: { acceptedAt: "desc" },
                take: 1,
                select: { clientName: true },
              },
              assignments: {
                where: { endedAt: null, plan: { ownerId: coachId } },
                take: 1,
                select: { id: true },
              },
            },
          },
        },
      });
      // Same name as the coach's client list: the client's own, else the coach's invite label.
      return links.map(({ client: { invitesAccepted, assignments, ...client } }) => ({
        ...client,
        hasPlan: assignments.length > 0,
        displayName: client.displayName || invitesAccepted[0]?.clientName || "",
      }));
    },
  };
}

/** What a client wrote during a workout (add the author). */
const clientNoteWhere = {
  kind: { in: [...CLIENT_NOTE_KINDS] },
  subject: { in: [...CLIENT_NOTE_SUBJECTS] },
  deletedAt: null,
};

/** A client's pain flag the coach hasn't acknowledged (add the author). */
const openPainFlagWhere = {
  kind: "pain" as const,
  subject: { in: [...CLIENT_NOTE_SUBJECTS] },
  acknowledgedAt: null,
  deletedAt: null,
};

/**
 * Unacknowledged pain flags each client wrote, from any workout, finished or not (sync only
 * accepts a client's note on their own session).
 */
async function countOpenPainFlags(
  db: PrismaClient,
  clientIds: readonly string[],
): Promise<Map<string, number>> {
  const rows = await db.note.groupBy({
    by: ["authorId"],
    where: { ...openPainFlagWhere, authorId: { in: [...clientIds] } },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.authorId, row._count._all]));
}

/** A workout as history shows it, with its logged sets in workout order. */
const sessionDetailSelect = {
  id: true,
  localDate: true,
  planDayTitle: true,
  startedAt: true,
  completedAt: true,
  readinessEnergy: true,
  readinessSoreness: true,
  sets: {
    where: { deletedAt: null },
    orderBy: [{ exercisePosition: "asc" }, { position: "asc" }],
    select: {
      id: true,
      exerciseId: true,
      exercisePosition: true,
      position: true,
      setType: true,
      reps: true,
      loadKg: true,
      durationSeconds: true,
      prescribedRepMin: true,
      prescribedRepMax: true,
      prescribedLoadKg: true,
      prescribedRir: true,
      prescribedDurationSeconds: true,
      exercise: { select: { name: true, category: true } },
      swappedFrom: { select: { name: true } },
    },
  },
} satisfies Prisma.WorkoutSessionSelect;

const toSessionDetail = (
  row: Prisma.WorkoutSessionGetPayload<{ select: typeof sessionDetailSelect }>,
  notes: SessionNoteRecord[],
): SessionDetailRecord => ({
  id: row.id,
  localDate: fromUtcDate(row.localDate),
  title: row.planDayTitle,
  startedAt: row.startedAt,
  completedAt: row.completedAt,
  readinessEnergy: row.readinessEnergy,
  readinessSoreness: row.readinessSoreness,
  notes,
  sets: row.sets.map(({ exercise, swappedFrom, ...set }) => ({
    ...set,
    exerciseName: exercise.name,
    category: exercise.category,
    swappedFromName: swappedFrom?.name ?? null,
    loadKg: Number(set.loadKg),
    prescribedLoadKg: toNumber(set.prescribedLoadKg),
  })),
});

const replySelect = {
  id: true,
  authorId: true,
  body: true,
  createdAt: true,
  author: { select: { displayName: true } },
} as const;

const toReplyRecord = (row: {
  id: string;
  authorId: string;
  body: string;
  createdAt: Date;
  author: { displayName: string };
}): NoteReplyRecord => ({
  id: row.id,
  coachId: row.authorId,
  coachName: row.author.displayName,
  body: row.body,
  createdAt: row.createdAt,
});

/** The client's own notes on these sessions and their exercises, by session, oldest first. */
async function listSessionNotes(
  db: PrismaClient,
  clientId: string,
  sessionIds: readonly string[],
  repliesBy: string | null,
): Promise<Map<string, SessionNoteRecord[]>> {
  if (sessionIds.length === 0) return new Map();
  const rows = await db.note.findMany({
    where: {
      authorId: clientId,
      subjectId: { in: [...sessionIds] },
      subject: { in: [...CLIENT_NOTE_SUBJECTS] },
      kind: { in: [...CLIENT_NOTE_KINDS] },
      deletedAt: null,
    },
    // The id is a UUIDv7 from the device's clock: the order they were written, even offline.
    orderBy: { id: "asc" },
    select: {
      id: true,
      subjectId: true,
      subjectPosition: true,
      subjectName: true,
      kind: true,
      body: true,
      createdAt: true,
      acknowledgedAt: true,
      replies: {
        where: repliesBy === null ? {} : { authorId: repliesBy },
        orderBy: { createdAt: "asc" },
        select: replySelect,
      },
    },
  });
  const bySession = new Map<string, SessionNoteRecord[]>();
  for (const row of rows) {
    const list = bySession.get(row.subjectId) ?? [];
    list.push({
      id: row.id,
      exercisePosition: row.subjectPosition,
      subjectName: row.subjectName,
      // Filtered to the client's kinds above.
      kind: row.kind as WorkoutNoteKind,
      body: row.body,
      createdAt: row.createdAt,
      acknowledgedAt: row.acknowledgedAt,
      replies: row.replies.map(toReplyRecord),
    });
    bySession.set(row.subjectId, list);
  }
  return bySession;
}

const scheduledSelect = {
  id: true,
  assignmentId: true,
  planDayId: true,
  dayTitle: true,
  localDate: true,
  originalLocalDate: true,
  clientMovedFrom: true,
  planDay: { select: { title: true } },
  sessions: {
    where: { deletedAt: null },
    orderBy: { startedAt: "asc" },
    select: { localDate: true, completedAt: true },
  },
} as const;

/**
 * Sessions let go of these plans before the plans are deleted, so logged history stays (PRD §5).
 * Leaving it to SET NULL fails: a session has three links into its plan, and Postgres checks the
 * others while clearing one.
 */
async function unlinkSessions(
  tx: Prisma.TransactionClient,
  plan: Prisma.PlanWhereInput,
): Promise<void> {
  await tx.workoutSession.updateMany({
    where: {
      OR: [
        { assignment: { plan } },
        { planDay: { plan } },
        { scheduledWorkout: { assignment: { plan } } },
      ],
    },
    data: { assignmentId: null, planDayId: null, scheduledWorkoutId: null },
  });
}

export function prismaAssignmentStore(
  getDb: () => PrismaClient,
): Pick<
  Store,
  | "listSessionsBetween"
  | "countFinishedSessions"
  | "listFinishedSessionDates"
  | "listWeeklyTargetChanges"
  | "listProgressSessions"
  | "coachCounts"
  | "clientActivity"
  | "weeklyTargetFor"
  | "listDigestSessions"
  | "listSessionHistory"
  | "getSessionDetail"
  | "listWorkingSetsBefore"
> {
  return {
    async listSessionsBetween(clientId, from, to) {
      const sessions = await getDb().workoutSession.findMany({
        where: {
          clientId,
          deletedAt: null,
          localDate: { gte: toUtcDate(from), lte: toUtcDate(to) },
        },
        select: { localDate: true, completedAt: true },
      });
      return sessions.map((s) => ({
        localDate: fromUtcDate(s.localDate),
        completed: s.completedAt !== null,
      }));
    },

    async countFinishedSessions(clientId, from) {
      return getDb().workoutSession.count({
        where: {
          clientId,
          deletedAt: null,
          completedAt: { not: null },
          ...(from !== undefined && { localDate: { gte: toUtcDate(from) } }),
        },
      });
    },

    async listFinishedSessionDates(clientId) {
      const rows = await getDb().workoutSession.findMany({
        where: { clientId, deletedAt: null, completedAt: { not: null } },
        select: { localDate: true },
      });
      return rows.map((row) => fromUtcDate(row.localDate));
    },

    async listWeeklyTargetChanges(clientId, coachId) {
      if (coachId === null) return [];
      const rows = await getDb().weeklyTargetChange.findMany({
        where: { clientId, coachId },
        orderBy: { effectiveFrom: "asc" },
        select: { effectiveFrom: true, weeklyTarget: true },
      });
      return rows.map((row) => ({
        effectiveFrom: fromUtcDate(row.effectiveFrom),
        weeklyTarget: row.weeklyTarget,
      }));
    },

    async listProgressSessions(clientId) {
      const rows = await getDb().workoutSession.findMany({
        where: { clientId, deletedAt: null, completedAt: { not: null } },
        orderBy: [{ completedAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          localDate: true,
          sets: {
            where: { deletedAt: null },
            orderBy: [{ exercisePosition: "asc" }, { position: "asc" }],
            select: {
              exerciseId: true,
              setType: true,
              reps: true,
              loadKg: true,
              durationSeconds: true,
              exercise: { select: { name: true, primaryMuscles: true, category: true } },
            },
          },
        },
      });
      return rows.map((row) => ({
        id: row.id,
        localDate: fromUtcDate(row.localDate),
        sets: row.sets.map((set) => ({
          exerciseId: set.exerciseId,
          exerciseName: set.exercise.name,
          primaryMuscles: set.exercise.primaryMuscles,
          category: set.exercise.category,
          setType: set.setType,
          reps: set.reps,
          loadKg: Number(set.loadKg),
          durationSeconds: set.durationSeconds,
        })),
      }));
    },

    async coachCounts(coachId, from, to) {
      const db = getDb();
      const [activeClients, plans, clientWorkouts] = await Promise.all([
        db.coachClient.count({ where: { coachId, status: "active" } }),
        db.plan.count({ where: { ownerId: coachId, forClientId: null } }),
        db.workoutSession.count({
          where: {
            client: { clientLinks: { some: { coachId, status: "active" } } },
            deletedAt: null,
            completedAt: { not: null },
            localDate: { gte: toUtcDate(from), lte: toUtcDate(to) },
          },
        }),
      ]);
      return { activeClients, plans, clientWorkouts };
    },

    async clientActivity(coachId, from, to) {
      const db = getDb();
      const links = await db.coachClient.findMany({
        where: { coachId, status: "active" },
        select: { clientId: true },
      });
      const clientIds = links.map((link) => link.clientId);
      if (clientIds.length === 0) return [];
      const week = { gte: toUtcDate(from), lte: toUtcDate(to) };
      // One query each, for every client at once.
      const [sessions, last, food, checkIns, assignments, lastScheduled] = await Promise.all([
        db.workoutSession.findMany({
          where: { clientId: { in: clientIds }, deletedAt: null, localDate: week },
          select: { clientId: true, localDate: true, completedAt: true },
        }),
        db.workoutSession.groupBy({
          by: ["clientId"],
          where: { clientId: { in: clientIds }, deletedAt: null, completedAt: { not: null } },
          _max: { localDate: true },
        }),
        db.foodEntry.groupBy({
          by: ["clientId", "localDate"],
          where: { clientId: { in: clientIds }, deletedAt: null, localDate: week },
        }),
        db.nutritionCheckIn.groupBy({
          by: ["clientId", "localDate"],
          where: {
            clientId: { in: clientIds },
            deletedAt: null,
            result: { not: null },
            localDate: week,
          },
        }),
        db.assignment.findMany({
          where: { clientId: { in: clientIds }, coachId, endedAt: null },
          select: {
            id: true,
            clientId: true,
            scheduled: { where: { localDate: week }, select: scheduledSelect },
          },
        }),
        db.scheduledWorkout.groupBy({
          by: ["assignmentId"],
          where: {
            assignment: { clientId: { in: clientIds }, coachId, endedAt: null },
          },
          _max: { localDate: true },
        }),
      ]);
      const openPainFlags = await countOpenPainFlags(db, clientIds);
      return clientIds.map((clientId) => {
        const lastDate = last.find((row) => row.clientId === clientId)?._max.localDate;
        const assignment = assignments.find((row) => row.clientId === clientId);
        const lastPlanned = lastScheduled.find((row) => row.assignmentId === assignment?.id)?._max
          .localDate;
        return {
          clientId,
          hasPlan: assignment !== undefined,
          lastScheduledDate: lastPlanned ? fromUtcDate(lastPlanned) : null,
          scheduled:
            assignment?.scheduled.map((row) =>
              toScheduledRecord({
                ...row,
                localDate: fromUtcDate(row.localDate),
                originalLocalDate: row.originalLocalDate && fromUtcDate(row.originalLocalDate),
                clientMovedFrom: row.clientMovedFrom && fromUtcDate(row.clientMovedFrom),
                sessions: row.sessions.map((session) => ({
                  ...session,
                  localDate: fromUtcDate(session.localDate),
                })),
              }),
            ) ?? [],
          sessions: sessions
            .filter((row) => row.clientId === clientId)
            .map((row) => ({
              localDate: fromUtcDate(row.localDate),
              completed: row.completedAt !== null,
            })),
          lastSessionDate: lastDate ? fromUtcDate(lastDate) : null,
          foodLogDays: new Set(
            [...food, ...checkIns]
              .filter((row) => row.clientId === clientId)
              .map((row) => row.localDate.getTime()),
          ).size,
          openPainFlags: openPainFlags.get(clientId) ?? 0,
        };
      });
    },

    // The query form of targetForWeek (packages/shared): keep the two in step.
    async weeklyTargetFor(clientId, coachId, weekEnd) {
      if (coachId === null) return null;
      const row = await getDb().weeklyTargetChange.findFirst({
        where: { clientId, coachId, effectiveFrom: { lte: toUtcDate(weekEnd) } },
        orderBy: { effectiveFrom: "desc" },
        select: { weeklyTarget: true },
      });
      return row?.weeklyTarget ?? null;
    },

    async listDigestSessions(clientId, from, to) {
      const db = getDb();
      const rows = await db.workoutSession.findMany({
        where: { clientId, localDate: { gte: toUtcDate(from), lte: toUtcDate(to) } },
        orderBy: [{ completedAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
        select: {
          id: true,
          localDate: true,
          planDayTitle: true,
          completedAt: true,
          deletedAt: true,
          readinessEnergy: true,
          readinessSoreness: true,
          sets: {
            where: { deletedAt: null },
            orderBy: [{ exercisePosition: "asc" }, { position: "asc" }],
            select: {
              exerciseId: true,
              setType: true,
              reps: true,
              loadKg: true,
              durationSeconds: true,
              exercise: { select: { name: true, category: true } },
            },
          },
        },
      });
      const flags =
        rows.length === 0
          ? []
          : await db.note.findMany({
              where: {
                authorId: clientId,
                kind: "pain",
                subject: { in: [...CLIENT_NOTE_SUBJECTS] },
                subjectId: { in: rows.map((row) => row.id) },
                deletedAt: null,
              },
              select: { subjectId: true, acknowledgedAt: true },
            });
      return rows.map((row) => ({
        id: row.id,
        localDate: fromUtcDate(row.localDate),
        title: row.planDayTitle,
        completedAt: row.completedAt,
        deleted: row.deletedAt !== null,
        readinessEnergy: row.readinessEnergy,
        readinessSoreness: row.readinessSoreness,
        sets: row.sets.map(({ exercise, ...set }) => ({
          ...set,
          loadKg: Number(set.loadKg),
          exerciseName: exercise.name,
          category: exercise.category,
        })),
        painFlags: flags
          .filter((flag) => flag.subjectId === row.id)
          .map((flag) => ({ acknowledged: flag.acknowledgedAt !== null })),
      }));
    },

    async listSessionHistory(clientId, before, limit, repliesBy) {
      const rows = await getDb().workoutSession.findMany({
        where: {
          clientId,
          deletedAt: null,
          completedAt: before ? { lt: before } : { not: null },
        },
        orderBy: [{ completedAt: "desc" }, { id: "desc" }],
        take: limit,
        select: sessionDetailSelect,
      });
      const ids = rows.map((row) => row.id);
      const notes = await listSessionNotes(getDb(), clientId, ids, repliesBy);
      return rows.map((row) => ({
        ...toSessionDetail(row, notes.get(row.id) ?? []),
        completedAt: row.completedAt!,
      }));
    },

    async getSessionDetail(clientId, sessionId, repliesBy) {
      const row = await getDb().workoutSession.findFirst({
        where: { id: sessionId, clientId },
        select: { ...sessionDetailSelect, deletedAt: true },
      });
      if (!row) return null;
      const notes = (await listSessionNotes(getDb(), clientId, [row.id], repliesBy)).get(row.id);
      if (row.deletedAt !== null && !notes) return null;
      return toSessionDetail(row, notes ?? []);
    },

    async listWorkingSetsBefore(clientId, exerciseIds, before) {
      if (exerciseIds.length === 0) return [];
      // Only what a PR is measured against, as for the workout day: the most reps at each load,
      // and the most within the estimated-1RM range. Bounded by distinct loads, not by sets.
      const db = getDb();
      const where = {
        exerciseId: { in: [...exerciseIds] },
        setType: "working" as const,
        durationSeconds: null,
        exercise: { category: "strength" },
        deletedAt: null,
        session: { clientId, deletedAt: null, completedAt: { lt: before } },
      };
      const best = (reps: Prisma.IntFilter<"LoggedSet">) =>
        db.loggedSet.groupBy({
          by: ["exerciseId", "loadKg"],
          where: { ...where, reps },
          _max: { reps: true },
        });
      const rows = await Promise.all([best({ gt: 0 }), best({ gt: 0, lte: E1RM_MAX_REPS })]);
      return rows.flat().flatMap((row) =>
        row._max.reps === null
          ? []
          : [
              {
                exerciseId: row.exerciseId,
                setType: "working" as const,
                reps: row._max.reps,
                loadKg: Number(row.loadKg),
              },
            ],
      );
    },
  };
}

const syncTimes = (record: { updatedAt: string; deletedAt: string | null }) => ({
  updatedAt: new Date(record.updatedAt),
  deletedAt: record.deletedAt === null ? null : new Date(record.deletedAt),
});

/**
 * Last-write-wins upsert keyed by the client's id, without a read-then-write race: a guarded
 * update applies only when the stored row is the caller's and older; otherwise the row is
 * created, or the outcome is `stale` (the caller's, not newer) or `forbidden` (someone else's).
 */
/** Whether a set was deleted only after its workout was finished. */
export const removedAfterFinish = (
  set: { deletedAt: string | null; updatedAt: string },
  completedAt: Date | string | null | undefined,
): boolean =>
  set.deletedAt !== null && !!completedAt && new Date(set.updatedAt) > new Date(completedAt);

async function lwwUpsert(ops: {
  updateIfOlder: () => Promise<{ count: number }>;
  create: () => Promise<unknown>;
  findOwner: () => Promise<{ clientId: string; updatedAt: Date } | null>;
  clientId: string;
  updatedAt: string;
}): Promise<SyncStatus> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if ((await ops.updateIfOlder()).count > 0) return "applied";
    const existing = await ops.findOwner();
    if (existing) {
      if (existing.clientId !== ops.clientId) return "forbidden";
      // A concurrent write may have landed between the two calls; compare again.
      if (!incomingWins({ updatedAt: existing.updatedAt.toISOString() }, ops.updatedAt)) {
        return "stale";
      }
      continue;
    }
    try {
      await ops.create();
      return "applied";
    } catch (err) {
      // Another request created it meanwhile; decide again against that row.
      if (!isUniqueViolation(err)) throw err;
    }
  }
  return "stale";
}

const toNumber = (value: Prisma.Decimal | null) => (value === null ? null : Number(value));

export function prismaWorkoutStore(
  getDb: () => PrismaClient,
): Pick<
  Store,
  | "getWorkoutDay"
  | "listOpenWorkouts"
  | "syncWorkoutSession"
  | "syncLoggedSet"
  | "syncNote"
  | "acknowledgePainFlag"
  | "replyToNote"
  | "removeReply"
  | "listUnseenReplies"
  | "markReplySeen"
  | "listOpenPainFlags"
> {
  return {
    async getWorkoutDay(clientId, dayId) {
      const db = getDb();
      const day = await db.planDay.findFirst({
        where: {
          id: dayId,
          plan: { assignments: { some: { clientId, endedAt: null } } },
        },
        select: {
          id: true,
          title: true,
          description: true,
          plan: {
            select: {
              assignments: {
                where: { clientId, endedAt: null },
                select: { id: true },
              },
            },
          },
          exercises: {
            orderBy: { position: "asc" },
            select: {
              position: true,
              supersetGroup: true,
              restSeconds: true,
              trackingMode: true,
              section: true,
              activeRest: true,
              cues: true,
              exercise: {
                select: {
                  id: true,
                  name: true,
                  category: true,
                  equipment: true,
                  imagePath: true,
                  videoUrl: true,
                  animationClip: true,
                  primaryMuscles: true,
                  secondaryMuscles: true,
                  defaultCues: true,
                },
              },
              sets: {
                orderBy: { position: "asc" },
                select: {
                  position: true,
                  setType: true,
                  repMin: true,
                  repMax: true,
                  targetLoadKg: true,
                  targetRir: true,
                  targetDurationSeconds: true,
                },
              },
            },
          },
        },
      });
      const assignment = day?.plan.assignments[0];
      if (!day || !assignment) return null;

      // Last time: for each exercise, the most recent finished session that logged it, and its
      // sets. A session in progress (this one) never counts.
      const exerciseIds = [...new Set(day.exercises.map((pe) => pe.exercise.id))];
      const logged = {
        deletedAt: null,
        session: { clientId, deletedAt: null, completedAt: { not: null } },
      };
      // Swap candidates: library exercises and the client's own (solo), sharing a muscle with the
      // day. Fetched alongside last time's sets.
      const poolQuery = db.exercise.findMany({
        where: {
          OR: [{ ownerCoachId: null, retiredAt: null }, { ownerCoachId: clientId }],
          primaryMuscles: {
            hasSome: [...new Set(day.exercises.flatMap((pe) => pe.exercise.primaryMuscles))],
          },
        },
        select: {
          id: true,
          name: true,
          category: true,
          equipment: true,
          primaryMuscles: true,
          imagePath: true,
          videoUrl: true,
          animationClip: true,
          defaultCues: true,
        },
      });
      const previousQuery = Promise.all(
        exerciseIds.map(async (exerciseId) => {
          const latest = await db.loggedSet.findFirst({
            where: { exerciseId, ...logged },
            orderBy: { completedAt: "desc" },
            select: { sessionId: true },
          });
          if (!latest) return [];
          return db.loggedSet.findMany({
            where: { exerciseId, sessionId: latest.sessionId, ...logged },
            select: {
              exerciseId: true,
              sessionId: true,
              position: true,
              setType: true,
              reps: true,
              loadKg: true,
              durationSeconds: true,
              exercisePosition: true,
              prescribedLoadKg: true,
              prescribedRepMin: true,
              prescribedRepMax: true,
              swappedFromExerciseId: true,
              completedAt: true,
            },
          });
        }),
      ).then(async (groups) => {
        const sets = groups.flat();
        // Pain that time holds back a heavier suggestion. Only where it was, never its text.
        const flags = await db.note.findMany({
          where: {
            authorId: clientId,
            kind: "pain",
            subject: { in: [...CLIENT_NOTE_SUBJECTS] },
            subjectId: { in: [...new Set(sets.map((set) => set.sessionId))] },
            deletedAt: null,
          },
          select: { subjectId: true, subjectPosition: true },
        });
        return sets.map(({ exercisePosition, ...set }) => ({
          ...set,
          pain: flags.some(
            ({ subjectId, subjectPosition }) =>
              subjectId === set.sessionId &&
              (subjectPosition === null || subjectPosition === exercisePosition),
          ),
        }));
      });

      // For PRs (PRD §11): the client's best working sets of the day's exercises and of the swap
      // candidates, from finished sessions. Only what a PR can be measured against is sent: the
      // most reps at each load, and the most within the estimated-1RM range.
      const alternativesQuery = poolQuery.then((pool) =>
        day.exercises.map((pe) =>
          swapSuggestions(pe.exercise, pool).map(({ category: _category, ...option }) => option),
        ),
      );
      const recordsQuery = alternativesQuery.then((alternatives) => {
        const ids = [...new Set([...exerciseIds, ...alternatives.flat().map((a) => a.id)])];
        const where = {
          exerciseId: { in: ids },
          setType: "working" as const,
          durationSeconds: null,
          exercise: { category: "strength" },
          ...logged,
        };
        const best = (reps: Prisma.IntFilter<"LoggedSet">) =>
          db.loggedSet.groupBy({
            by: ["exerciseId", "loadKg"],
            where: { ...where, reps },
            _max: { reps: true },
          });
        return Promise.all([best({ gt: 0 }), best({ gt: 0, lte: E1RM_MAX_REPS })]);
      });

      // Awaited together, so no rejection is left unhandled.
      const [previous, alternatives, records] = await Promise.all([
        previousQuery,
        alternativesQuery,
        recordsQuery,
      ]);
      const recordSets = new Map<string, { exerciseId: string; loadKg: number; reps: number }>();
      for (const row of records.flat()) {
        const reps = row._max.reps;
        if (reps === null) continue;
        const loadKg = Number(row.loadKg);
        recordSets.set(`${row.exerciseId}:${loadKg}:${reps}`, {
          exerciseId: row.exerciseId,
          loadKg,
          reps,
        });
      }

      return {
        assignmentId: assignment.id,
        dayId: day.id,
        title: day.title,
        description: day.description,
        exercises: day.exercises.map((pe, index) => ({
          position: pe.position,
          exerciseId: pe.exercise.id,
          name: pe.exercise.name,
          category: pe.exercise.category,
          equipment: pe.exercise.equipment,
          trackingMode: pe.trackingMode && isTrackingMode(pe.trackingMode) ? pe.trackingMode : null,
          section: isWorkoutSection(pe.section) ? pe.section : null,
          activeRest: pe.activeRest,
          imagePath: pe.exercise.imagePath,
          videoUrl: pe.exercise.videoUrl,
          animationClip: pe.exercise.animationClip,
          primaryMuscles: pe.exercise.primaryMuscles,
          secondaryMuscles: pe.exercise.secondaryMuscles,
          cues: pe.cues.length > 0 ? pe.cues : pe.exercise.defaultCues,
          restSeconds: pe.restSeconds,
          supersetGroup: pe.supersetGroup,
          alternatives: alternatives[index]!,
          sets: pe.sets.map((set) => ({ ...set, targetLoadKg: toNumber(set.targetLoadKg) })),
        })),
        previousSets: previous.map((set) => ({
          ...set,
          loadKg: Number(set.loadKg),
          prescribedLoadKg: toNumber(set.prescribedLoadKg),
          completedAt: set.completedAt.toISOString(),
        })),
        recordSets: [...recordSets.values()],
      };
    },

    async listOpenWorkouts(clientId, since, known) {
      const db = getDb();
      const include = { sets: { omit: { createdAt: true }, orderBy: { id: "asc" } } } as const;
      const [open, mine] = await Promise.all([
        db.workoutSession.findFirst({
          where: { clientId, completedAt: null, deletedAt: null, startedAt: { gte: since } },
          orderBy: { startedAt: "desc" },
          include,
        }),
        known ? db.workoutSession.findFirst({ where: { id: known, clientId }, include }) : null,
      ]);
      return [mine, open?.id === mine?.id ? null : open].flatMap((row) =>
        row
          ? {
              session: {
                id: row.id,
                localDate: row.localDate.toISOString().slice(0, 10),
                assignmentId: row.assignmentId,
                planDayId: row.planDayId,
                planDayTitle: row.planDayTitle,
                scheduledWorkoutId: row.scheduledWorkoutId,
                startedAt: row.startedAt.toISOString(),
                completedAt: row.completedAt?.toISOString() ?? null,
                readinessEnergy: row.readinessEnergy,
                readinessSoreness: row.readinessSoreness,
                updatedAt: row.updatedAt.toISOString(),
                deletedAt: row.deletedAt?.toISOString() ?? null,
              },
              sets: row.sets.map((set) => ({
                ...set,
                loadKg: Number(set.loadKg),
                prescribedLoadKg: toNumber(set.prescribedLoadKg),
                completedAt: set.completedAt.toISOString(),
                updatedAt: set.updatedAt.toISOString(),
                deletedAt: set.deletedAt?.toISOString() ?? null,
              })),
            }
          : [],
      );
    },

    async syncWorkoutSession(clientId, record) {
      const db = getDb();
      // Keep links only to the client's own assignment and to a day of its plan.
      const assignment = record.assignmentId
        ? await db.assignment.findFirst({
            where: { id: record.assignmentId, clientId },
            select: { id: true, planId: true },
          })
        : null;
      const planDay =
        assignment && record.planDayId
          ? await db.planDay.findFirst({
              where: { id: record.planDayId, planId: assignment.planId },
              select: { id: true },
            })
          : null;
      // And only to a scheduled workout of that assignment (PRD §8.3). Undefined from older
      // builds: the stored link stays.
      const scheduled =
        assignment && record.scheduledWorkoutId
          ? await db.scheduledWorkout.findFirst({
              where: { id: record.scheduledWorkoutId, assignmentId: assignment.id },
              select: { id: true },
            })
          : null;
      const data = {
        localDate: toUtcDate(record.localDate),
        assignmentId: assignment?.id ?? null,
        planDayId: planDay?.id ?? null,
        ...(record.scheduledWorkoutId !== undefined && {
          scheduledWorkoutId: scheduled?.id ?? null,
        }),
        planDayTitle: record.planDayTitle,
        startedAt: new Date(record.startedAt),
        completedAt: record.completedAt === null ? null : new Date(record.completedAt),
        // Null from a device that never heard of the answer given on another one: it stays.
        ...definedFields({
          readinessEnergy: record.readinessEnergy ?? undefined,
          readinessSoreness: record.readinessSoreness ?? undefined,
        }),
        ...syncTimes(record),
      };
      const outcome = await lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        // A finished workout is final: a device that still shows it open can't cancel or reopen it.
        // Nor can it reopen one cancelled on another device; finishing it there still counts.
        updateIfOlder: () =>
          db.workoutSession.updateMany({
            where: {
              id: record.id,
              clientId,
              ...((data.completedAt === null || data.deletedAt !== null) && { completedAt: null }),
              ...(data.completedAt === null && data.deletedAt === null && { deletedAt: null }),
              updatedAt: { lt: data.updatedAt },
            },
            data,
          }),
        create: () => db.workoutSession.create({ data: { id: record.id, clientId, ...data } }),
        findOwner: () =>
          db.workoutSession.findUnique({
            where: { id: record.id },
            select: { clientId: true, updatedAt: true },
          }),
      });
      if (outcome === "applied" && record.completedAt !== null) {
        // The first time the server stores the completion, for the coach's inbox.
        await db.workoutSession.updateMany({
          where: { id: record.id, clientId, completedAt: { not: null }, completedReceivedAt: null },
          data: { completedReceivedAt: new Date() },
        });
      }
      // Reconcile the linked scheduled workout's date from current DB state inside a transaction:
      // - Active session exists -> move `localDate` to the earliest active session's date and
      //   remember `originalLocalDate` if not already saved.
      // - No active session remains (all cancelled) -> restore `originalLocalDate` and clear it.
      if (outcome === "applied") {
        const scheduledId =
          scheduled?.id ??
          (record.scheduledWorkoutId === undefined
            ? ((
                await db.workoutSession.findUnique({
                  where: { id: record.id },
                  select: { scheduledWorkoutId: true },
                })
              )?.scheduledWorkoutId ?? null)
            : null);
        if (scheduledId) {
          await db.$transaction(async (tx) => {
            const current = await tx.scheduledWorkout.findFirst({
              where: { id: scheduledId, assignment: { clientId } },
              select: { id: true, localDate: true, originalLocalDate: true },
            });
            if (!current) return;
            const earliest = await tx.workoutSession.findFirst({
              where: { scheduledWorkoutId: current.id, deletedAt: null },
              orderBy: [{ startedAt: "asc" }, { id: "asc" }],
              select: { localDate: true },
            });
            if (earliest) {
              if (current.localDate.getTime() !== earliest.localDate.getTime()) {
                await tx.scheduledWorkout.updateMany({
                  where: { id: current.id },
                  data: {
                    localDate: earliest.localDate,
                    ...(current.originalLocalDate === null && {
                      originalLocalDate: current.localDate,
                    }),
                  },
                });
              }
            } else if (current.originalLocalDate !== null) {
              await tx.scheduledWorkout.updateMany({
                where: { id: current.id },
                data: { localDate: current.originalLocalDate, originalLocalDate: null },
              });
            }
          });
        }
      }
      return outcome;
    },

    async syncLoggedSet(clientId, record) {
      const db = getDb();
      const exerciseIds = [
        ...new Set([record.exerciseId, record.swappedFromExerciseId ?? record.exerciseId]),
      ];
      const [session, visible] = await Promise.all([
        db.workoutSession.findUnique({
          where: { id: record.sessionId },
          select: { clientId: true, completedAt: true },
        }),
        // The performed exercise and, after a swap, the plan's one. Each must be a library
        // exercise, the client's own, or from a plan the client has been assigned: never another
        // coach's private exercise the client was never given. Retired ones count, so sets logged
        // offline before the coach deleted their account still save.
        db.exercise.count({
          where: {
            id: { in: exerciseIds },
            OR: [
              { ownerCoachId: null },
              { ownerCoachId: clientId },
              {
                planExercises: {
                  some: { planDay: { plan: { assignments: { some: { clientId } } } } },
                },
              },
            ],
          },
        }),
      ]);
      if (!session) return "retry";
      if (session.clientId !== clientId || visible !== exerciseIds.length) return "forbidden";
      // Nor can such a device remove a finished workout's sets, except one logged twice.
      if (removedAfterFinish(record, session.completedAt)) {
        const twins = await db.loggedSet.count({
          where: {
            id: { not: record.id },
            sessionId: record.sessionId,
            exercisePosition: record.exercisePosition,
            position: record.position,
            deletedAt: null,
          },
        });
        if (twins === 0) return "stale";
      }
      const data = {
        exerciseId: record.exerciseId,
        exercisePosition: record.exercisePosition,
        position: record.position,
        setType: record.setType,
        reps: record.reps,
        loadKg: record.loadKg,
        durationSeconds: record.durationSeconds ?? null,
        prescribedRepMin: record.prescribedRepMin,
        prescribedRepMax: record.prescribedRepMax,
        prescribedLoadKg: record.prescribedLoadKg,
        prescribedRir: record.prescribedRir,
        prescribedDurationSeconds: record.prescribedDurationSeconds ?? null,
        swappedFromExerciseId: record.swappedFromExerciseId,
        completedAt: new Date(record.completedAt),
        ...syncTimes(record),
      };
      return lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        // A set never moves to another session: the update matches its stored session.
        updateIfOlder: () =>
          db.loggedSet.updateMany({
            where: {
              id: record.id,
              sessionId: record.sessionId,
              session: { clientId },
              updatedAt: { lt: data.updatedAt },
            },
            data,
          }),
        create: () =>
          db.loggedSet.create({ data: { id: record.id, sessionId: record.sessionId, ...data } }),
        findOwner: async () => {
          const row = await db.loggedSet.findUnique({
            where: { id: record.id },
            select: { sessionId: true, updatedAt: true, session: { select: { clientId: true } } },
          });
          if (!row) return null;
          // Someone else's set, or this id under another session: either way not this update.
          const mine = row.session.clientId === clientId && row.sessionId === record.sessionId;
          return { clientId: mine ? clientId : "", updatedAt: row.updatedAt };
        },
      });
    },

    async syncNote(clientId, record) {
      const db = getDb();
      const session = await db.workoutSession.findUnique({
        where: { id: record.subjectId },
        select: { clientId: true },
      });
      if (!session) return "retry";
      if (session.clientId !== clientId) return "forbidden";
      // Never acknowledgedAt: that is the coach's.
      const data = {
        subject: record.subject,
        subjectPosition: record.subjectPosition,
        subjectName: record.subjectName || null,
        kind: record.noteKind,
        body: record.body,
        ...syncTimes(record),
      };
      return lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        // A note never moves to another session or author: the update matches both.
        updateIfOlder: () =>
          db.note.updateMany({
            where: {
              id: record.id,
              authorId: clientId,
              subjectId: record.subjectId,
              updatedAt: { lt: data.updatedAt },
            },
            data,
          }),
        create: () =>
          db.note.create({
            data: { id: record.id, authorId: clientId, subjectId: record.subjectId, ...data },
          }),
        findOwner: async () => {
          const row = await db.note.findUnique({
            where: { id: record.id },
            select: { authorId: true, subjectId: true, updatedAt: true },
          });
          if (!row) return null;
          const mine = row.authorId === clientId && row.subjectId === record.subjectId;
          return { clientId: mine ? clientId : "", updatedAt: row.updatedAt };
        },
      });
    },

    async acknowledgePainFlag(clientId, noteId, now) {
      const db = getDb();
      const where = {
        id: noteId,
        authorId: clientId,
        kind: "pain" as const,
        subject: { in: [...CLIENT_NOTE_SUBJECTS] },
        deletedAt: null,
      };
      // Only the first acknowledgement sets the time.
      await db.note.updateMany({
        where: { ...where, acknowledgedAt: null },
        data: { acknowledgedAt: now },
      });
      const row = await db.note.findFirst({ where, select: { acknowledgedAt: true } });
      return row?.acknowledgedAt ?? null;
    },

    async replyToNote(coachId, clientId, noteId, body, now) {
      const save = () =>
        getDb().$transaction(async (tx) => {
          const key = { noteId_authorId: { noteId, authorId: coachId } };
          const note = await tx.note.findFirst({
            where: { ...clientNoteWhere, id: noteId, authorId: clientId },
            select: { kind: true, acknowledgedAt: true },
          });
          if (!note) return null;
          const last = await tx.noteReply.findUnique({
            where: key,
            select: { createdAt: true },
          });
          const reply = await tx.noteReply.upsert({
            where: key,
            create: { noteId, authorId: coachId, body, createdAt: now },
            // A changed reply is news again, under a new id: putting the old one away can't hide it.
            update: { id: uuidv7(), body, createdAt: now, seenAt: null },
            select: replySelect,
          });
          const acknowledges =
            note.kind === "pain" &&
            (note.acknowledgedAt === null || isAcknowledgedBy(last, note.acknowledgedAt));
          if (!acknowledges) {
            return { reply: toReplyRecord(reply), acknowledgedAt: note.acknowledgedAt };
          }
          await tx.note.update({ where: { id: noteId }, data: { acknowledgedAt: now } });
          return { reply: toReplyRecord(reply), acknowledgedAt: now };
        });
      // Two first replies at once: the second one replaces the first.
      return save().catch((err: unknown) => {
        if (isUniqueViolation(err)) return save();
        throw err;
      });
    },

    async removeReply(coachId, clientId, noteId) {
      return getDb().$transaction(async (tx) => {
        const note = await tx.note.findFirst({
          where: { ...clientNoteWhere, id: noteId, authorId: clientId },
          select: {
            acknowledgedAt: true,
            replies: { where: { authorId: coachId }, select: { id: true, createdAt: true } },
          },
        });
        const reply = note?.replies[0];
        if (!note || !reply) return note?.acknowledgedAt ?? null;
        await tx.noteReply.deleteMany({ where: { id: reply.id } });
        if (!isAcknowledgedBy(reply, note.acknowledgedAt)) return note.acknowledgedAt;
        await tx.note.update({ where: { id: noteId }, data: { acknowledgedAt: null } });
        return null;
      });
    },

    async listUnseenReplies(clientId, since) {
      const db = getDb();
      const rows = await db.noteReply.findMany({
        where: {
          seenAt: null,
          createdAt: { gte: since },
          note: { ...clientNoteWhere, authorId: clientId },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          ...replySelect,
          note: {
            select: { kind: true, body: true, subject: true, subjectId: true, subjectName: true },
          },
        },
      });
      if (rows.length === 0) return [];
      const sessions = await db.workoutSession.findMany({
        where: { id: { in: [...new Set(rows.map((row) => row.note.subjectId))] }, clientId },
        select: { id: true, localDate: true, planDayTitle: true },
      });
      return rows.flatMap(({ note, ...row }) => {
        const session = sessions.find(({ id }) => id === note.subjectId);
        if (!session) return [];
        return [
          {
            ...toReplyRecord(row),
            note: {
              kind: note.kind as WorkoutNoteKind,
              body: note.body,
              subjectName: note.subjectName,
              wholeWorkout: note.subject === "session",
            },
            session: {
              id: session.id,
              localDate: fromUtcDate(session.localDate),
              title: session.planDayTitle,
            },
          },
        ];
      });
    },

    async markReplySeen(clientId, replyId, now) {
      const db = getDb();
      const where = { id: replyId, note: { authorId: clientId } };
      await db.noteReply.updateMany({ where: { ...where, seenAt: null }, data: { seenAt: now } });
      return (await db.noteReply.count({ where })) > 0;
    },

    async listOpenPainFlags(clientId) {
      const db = getDb();
      const flags = await db.note.findMany({
        where: { ...openPainFlagWhere, authorId: clientId },
        orderBy: { id: "asc" },
        select: {
          id: true,
          body: true,
          createdAt: true,
          subject: true,
          subjectName: true,
          subjectId: true,
        },
      });
      if (flags.length === 0) return [];
      const sessions = await db.workoutSession.findMany({
        where: { id: { in: [...new Set(flags.map((flag) => flag.subjectId))] }, clientId },
        select: { id: true, localDate: true, planDayTitle: true },
      });
      const byId = new Map(sessions.map((row) => [row.id, row]));
      return flags.flatMap(({ subjectId, subject, ...flag }) => {
        const session = byId.get(subjectId);
        if (!session) return [];
        return [
          {
            ...flag,
            wholeWorkout: subject === "session",
            localDate: fromUtcDate(session.localDate),
            sessionTitle: session.planDayTitle,
          },
        ];
      });
    },
  };
}
