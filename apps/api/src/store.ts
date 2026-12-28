import { Prisma, type PrismaClient } from "@formfuel/db";
import { resolveTrainingWith } from "@formfuel/shared";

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

const userSelect = {
  id: true,
  displayName: true,
  unitPreference: true,
  isCoach: true,
  selfCoached: true,
  trainingDaysPerWeek: true,
} satisfies Prisma.UserSelect;

export function prismaStore(getDb: () => PrismaClient): Store {
  return {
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
  };
}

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
