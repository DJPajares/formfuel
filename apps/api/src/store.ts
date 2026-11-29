import { Prisma, type PrismaClient } from "@formfuel/db";

/** The user fields the API returns and authorizes with. */
export interface UserRecord {
  id: string;
  displayName: string;
  unitPreference: "kg" | "lb";
  timezone: string;
  isCoach: boolean;
}

export interface UserUpdate {
  unitPreference?: "kg" | "lb" | undefined;
  timezone?: string | undefined;
  isCoach?: true | undefined;
}

/**
 * Data access the auth layer needs. Routes depend on this interface, so tests run against an
 * in-memory store and production against Prisma.
 */
export interface Store {
  /** Returns the user, creating the row on their first request. */
  ensureUser(id: string, defaults: { displayName: string }): Promise<UserRecord>;
  updateUser(id: string, update: UserUpdate): Promise<UserRecord>;
  /** True only while `coachId` is the client's coach with status `active`. */
  isActiveCoachOf(coachId: string, clientId: string): Promise<boolean>;
  /** True while the user has an active coach. */
  hasActiveCoach(clientId: string): Promise<boolean>;
}

/** Drops keys whose value is undefined, so an update only sets the fields it was given. */
export function definedFields<T extends object>(
  value: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

const userSelect = {
  id: true,
  displayName: true,
  unitPreference: true,
  timezone: true,
  isCoach: true,
} satisfies Prisma.UserSelect;

export function prismaStore(getDb: () => PrismaClient): Store {
  return {
    async ensureUser(id, { displayName }) {
      const db = getDb();
      const existing = await db.user.findUnique({ where: { id }, select: userSelect });
      if (existing) return existing;
      try {
        return await db.user.create({
          data: { id, displayName, timezone: "UTC" },
          select: userSelect,
        });
      } catch (err) {
        // Two first requests raced: the other one created the row.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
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

    async hasActiveCoach(clientId) {
      const link = await getDb().coachClient.findFirst({
        where: { clientId, status: "active" },
        select: { id: true },
      });
      return link !== null;
    },
  };
}
