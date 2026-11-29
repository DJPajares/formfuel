import { Prisma, type PrismaClient } from "@formfuel/db";

/** The user fields the API returns and authorizes with. */
export interface UserRecord {
  id: string;
  displayName: string;
  unitPreference: "kg" | "lb";
  isCoach: boolean;
}

export interface UserUpdate {
  unitPreference?: "kg" | "lb" | undefined;
  isCoach?: true | undefined;
}

/** What anyone holding an invite link may see before accepting it. */
export interface InviteRecord {
  id: string;
  coachId: string;
  coachName: string;
  clientName: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
}

export type AcceptResult = "accepted" | "unavailable" | "hasCoach";

/** One of a coach's active clients. `name` falls back to the name the coach put on the invite. */
export interface ClientSummary {
  clientId: string;
  name: string | null;
  since: Date;
}

export interface CoachSummary {
  coachId: string;
  name: string;
  since: Date;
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

  createInvite(input: {
    coachId: string;
    tokenHash: string;
    clientName: string | null;
    expiresAt: Date;
  }): Promise<{ id: string; clientName: string | null; expiresAt: Date }>;
  findInvite(tokenHash: string): Promise<InviteRecord | null>;
  /**
   * Uses the invite and makes its coach the client's active coach, all or nothing. `unavailable`
   * when the invite was used or expired meanwhile; `hasCoach` when the client already has one.
   */
  acceptInvite(inviteId: string, clientId: string, now: Date): Promise<AcceptResult>;
  /** The coach's active clients, oldest relationship first. */
  listClients(coachId: string): Promise<ClientSummary[]>;
  /** The client's active coach, if any. */
  findCoach(clientId: string): Promise<CoachSummary | null>;
  /**
   * Ends the active relationship between them. Only the CoachClient row changes, so the client's
   * logs stay theirs. Returns false when there was no active relationship.
   */
  endRelationship(coachId: string, clientId: string, now: Date): Promise<boolean>;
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
} satisfies Prisma.UserSelect;

export function prismaStore(getDb: () => PrismaClient): Store {
  return {
    ...prismaRelationshipStore(getDb),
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

    async hasActiveCoach(clientId) {
      const link = await getDb().coachClient.findFirst({
        where: { clientId, status: "active" },
        select: { id: true },
      });
      return link !== null;
    },
  };
}

class AcceptAborted extends Error {
  constructor(readonly result: Exclude<AcceptResult, "accepted">) {
    super(result);
  }
}

export function prismaRelationshipStore(
  getDb: () => PrismaClient,
): Pick<
  Store,
  "createInvite" | "findInvite" | "acceptInvite" | "listClients" | "findCoach" | "endRelationship"
> {
  return {
    createInvite({ coachId, tokenHash, clientName, expiresAt }) {
      return getDb().invite.create({
        data: { coachId, tokenHash, clientName, expiresAt },
        select: { id: true, clientName: true, expiresAt: true },
      });
    },

    async findInvite(tokenHash) {
      const invite = await getDb().invite.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          coachId: true,
          clientName: true,
          expiresAt: true,
          acceptedAt: true,
          coach: { select: { displayName: true } },
        },
      });
      if (!invite) return null;
      const { coach, ...rest } = invite;
      return { ...rest, coachName: coach.displayName };
    },

    async acceptInvite(inviteId, clientId, now) {
      try {
        return await getDb().$transaction(async (tx) => {
          if (await tx.coachClient.findFirst({ where: { clientId, status: "active" } })) {
            throw new AcceptAborted("hasCoach");
          }
          // The conditional update is what makes the link single use: of two concurrent
          // accepts, only one matches a row that is still unused and unexpired.
          const used = await tx.invite.updateMany({
            where: { id: inviteId, acceptedAt: null, expiresAt: { gt: now } },
            data: { acceptedAt: now, acceptedByUserId: clientId },
          });
          if (used.count !== 1) throw new AcceptAborted("unavailable");
          const { coachId } = await tx.invite.findUniqueOrThrow({
            where: { id: inviteId },
            select: { coachId: true },
          });
          await tx.coachClient.create({ data: { coachId, clientId, status: "active" } });
          return "accepted" as const;
        });
      } catch (err) {
        if (err instanceof AcceptAborted) return err.result;
        // Another accept for this client won the race on the one-active-coach index.
        if (isUniqueViolation(err)) return "hasCoach";
        throw err;
      }
    },

    async listClients(coachId) {
      const links = await getDb().coachClient.findMany({
        where: { coachId, status: "active" },
        orderBy: { createdAt: "asc" },
        select: {
          clientId: true,
          createdAt: true,
          client: {
            select: {
              displayName: true,
              invitesAccepted: {
                where: { coachId },
                orderBy: { acceptedAt: "desc" },
                take: 1,
                select: { clientName: true },
              },
            },
          },
        },
      });
      return links.map(({ clientId, createdAt, client }) => ({
        clientId,
        since: createdAt,
        name: client.displayName || client.invitesAccepted[0]?.clientName || null,
      }));
    },

    async findCoach(clientId) {
      const link = await getDb().coachClient.findFirst({
        where: { clientId, status: "active" },
        select: { coachId: true, createdAt: true, coach: { select: { displayName: true } } },
      });
      return link && { coachId: link.coachId, name: link.coach.displayName, since: link.createdAt };
    },

    async endRelationship(coachId, clientId, now) {
      const ended = await getDb().coachClient.updateMany({
        where: { coachId, clientId, status: "active" },
        data: { status: "ended", endedAt: now },
      });
      return ended.count > 0;
    },
  };
}
