import { isUniqueViolation, type Orm } from "@formfuel/db/orm";
import { type CoachPlan, resolveTrainingWith } from "@formfuel/shared";
import { endCalendar } from "./calendar";

// Invites, and who coaches whom (PRD §3.6, §14). Reads and writes go through Prisma 8.

/** Undoes an accept that can't go through. */
class AcceptAborted extends Error {
  constructor(readonly result: "unavailable" | "alreadyCoached") {
    super(result);
  }
}

export function relationshipService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  return {
    /** The coach's plan, and how many clients are connected to them (PRD §14.3). */
    async coachPlan(coachId: string): Promise<{ plan: CoachPlan; clients: number }> {
      const { CoachClient, User } = models();
      const [user, { clients }] = await Promise.all([
        User.select("coachPlan").firstOrThrow({ id: coachId }),
        CoachClient.where({ coachId, status: "active" }).aggregate((links) => ({
          clients: links.count(),
        })),
      ]);
      return { plan: user.coachPlan, clients };
    },

    createInvite(invite: {
      coachId: string;
      tokenHash: string;
      clientName: string | null;
      expiresAt: Date;
    }) {
      return models().Invite.select("id", "clientName", "expiresAt").create(invite);
    },

    /** The invite with this token's hash, used and expired ones too. */
    async findInvite(tokenHash: string) {
      const invite = await models()
        .Invite.select("id", "coachId", "expiresAt", "acceptedAt")
        .include("coach", (coach) => coach.select("displayName"))
        .first({ tokenHash });
      if (!invite) return null;
      const { coach, ...rest } = invite;
      return { ...rest, coachName: coach!.displayName };
    },

    /**
     * Uses the invite and makes its coach one of the client's active coaches, all or nothing; with
     * `trainNow`, the client trains with that coach from now. `unavailable` when the invite was
     * used or expired meanwhile; `alreadyCoached` when that coach already coaches the client.
     */
    async acceptInvite(
      inviteId: string,
      clientId: string,
      now: Date,
      trainNow: boolean,
    ): Promise<"accepted" | "unavailable" | "alreadyCoached"> {
      try {
        await getOrm().transaction(async (tx) => {
          const { CoachClient, Invite, User } = tx.orm.formfuel;
          const { coachId } = await Invite.select("coachId").firstOrThrow({ id: inviteId });
          const activeLinks = CoachClient.where({ clientId, status: "active" });
          if (await activeLinks.select("id").first({ coachId })) {
            throw new AcceptAborted("alreadyCoached");
          }
          // The conditional update is what makes the link single use: of two concurrent
          // accepts, only one matches a row that is still unused and unexpired.
          const used = await Invite.where({ id: inviteId, acceptedAt: null })
            .where((invite) => invite.expiresAt.gt(now))
            .updateAndCount({ acceptedAt: now, acceptedByUserId: clientId });
          if (used !== 1) throw new AcceptAborted("unavailable");
          // "Later" keeps the plan the client follows today, so pin it before the new link
          // could change what an unset choice resolves to (a solo user would otherwise move).
          let trainingWithId: string | null = coachId;
          if (!trainNow) {
            const user = await User.select("trainingWithId", "isCoach", "selfCoached").firstOrThrow(
              { id: clientId },
            );
            const links = await activeLinks
              .select("coachId")
              .orderBy([(link) => link.createdAt.asc(), (link) => link.id.asc()])
              .all();
            trainingWithId = resolveTrainingWith({
              clientId,
              chosen: user.trainingWithId,
              solo: user.isCoach && user.selfCoached,
              coachIds: links.map((link) => link.coachId),
            });
          }
          await CoachClient.create({ coachId, clientId, status: "active" });
          // Only the client's own row changes: the coaches they already have aren't told.
          if (trainingWithId) await User.where({ id: clientId }).updateAndCount({ trainingWithId });
        });
        return "accepted";
      } catch (err) {
        if (err instanceof AcceptAborted) return err.result;
        // Another accept of this coach for this client won the race on the one-active-link index.
        if (isUniqueViolation(err)) return "alreadyCoached";
        throw err;
      }
    },

    /**
     * The coach's active clients, oldest relationship first. `name` falls back to the name the
     * coach put on the invite.
     */
    async listClients(coachId: string) {
      const links = await models()
        .CoachClient.select("clientId", "createdAt")
        .where({ coachId, status: "active" })
        .include("client", (client) =>
          client.select("displayName").include("invitesAccepted", (invites) =>
            invites
              .select("clientName")
              .where({ coachId })
              .orderBy((invite) => invite.acceptedAt.desc())
              .limit(1),
          ),
        )
        .orderBy((link) => link.createdAt.asc())
        .all();
      return links.map(({ clientId, createdAt, client }) => ({
        clientId,
        since: createdAt,
        name: client!.displayName || client!.invitesAccepted[0]?.clientName || null,
      }));
    },

    /** The client's active coaches, oldest relationship first. */
    async listCoaches(clientId: string) {
      const links = await models()
        .CoachClient.select("coachId", "createdAt")
        .where({ clientId, status: "active" })
        .include("coach", (coach) => coach.select("displayName"))
        .orderBy([(link) => link.createdAt.asc(), (link) => link.id.asc()])
        .all();
      return links.map(({ coachId, createdAt, coach }) => ({
        coachId,
        name: coach!.displayName,
        since: createdAt,
      }));
    },

    /**
     * Ends the active relationship between them, if any, and the coach's calendar for the client.
     * Logged sessions don't change, so the client's history stays theirs.
     */
    async end(coachId: string, clientId: string, now: Date): Promise<void> {
      await getOrm().transaction(async (tx) => {
        const ended = await tx.orm.formfuel.CoachClient.where({
          coachId,
          clientId,
          status: "active",
        }).updateAndCount({ status: "ended", endedAt: now });
        if (ended > 0) await endCalendar(tx.orm.formfuel, clientId, coachId, now);
      });
    },

    /** Records whose plan the client trains with. The caller checks that it's allowed. */
    async setTrainingWith(clientId: string, coachId: string): Promise<void> {
      await models().User.where({ id: clientId }).updateAndCount({ trainingWithId: coachId });
    },
  };
}

export type RelationshipService = ReturnType<typeof relationshipService>;
