import type { Orm } from "@formfuel/db/orm";
import { and, not, or } from "@formfuel/db/orm-client";
import { resolveTrainingWith } from "@formfuel/shared";
import { unlinkSessions } from "./plans";

// The signed-in user's own record and account, and who coaches whom, which every access check asks
// (PRD §3.6). Reads and writes go through Prisma 8.

/** The user fields the API returns and authorizes with. */
const COLUMNS = [
  "id",
  "displayName",
  "unitPreference",
  "isCoach",
  // Solo mode (PRD §19). Only in effect while the user has no active coach.
  "selfCoached",
  // Days a week they said they can train (1 to 7). Nothing sets it any more.
  "trainingDaysPerWeek",
] as const;

export interface UserUpdate {
  displayName?: string | undefined;
  unitPreference?: "kg" | "lb" | undefined;
  isCoach?: true | undefined;
  selfCoached?: boolean | undefined;
}

export function userService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;
  const read = (id: string) =>
    models()
      .User.select(...COLUMNS)
      .first({ id });

  /** As read, for a row that must be there. It isn't when the account is deleted meanwhile. */
  const readExisting = async (id: string) => {
    const user = await read(id);
    if (!user) throw new Error("The user's account was deleted during the request.");
    return user;
  };

  return {
    /** The user, whose row is created on their first request. */
    async ensure(id: string, defaults: { displayName: string }) {
      const existing = await read(id);
      if (existing) return existing;
      // Two first requests may race: the second one adds nothing.
      await models().User.createAndCount([{ id, ...defaults }], { onConflict: "skip" });
      return readExisting(id);
    },

    /** Sets the fields that were given. */
    async update(id: string, { displayName, unitPreference, isCoach, selfCoached }: UserUpdate) {
      const changes = {
        ...(displayName !== undefined && { displayName }),
        ...(unitPreference !== undefined && { unitPreference }),
        ...(isCoach !== undefined && { isCoach }),
        ...(selfCoached !== undefined && { selfCoached }),
      };
      if (Object.keys(changes).length > 0) {
        await models().User.where({ id }).updateAndCount(changes);
      }
      return readExisting(id);
    },

    /**
     * Deletes the user and everything that is theirs, including the plans they made for clients.
     * Other people's logs stay: a custom exercise they were given is retired, not deleted.
     */
    async remove(id: string, now: Date): Promise<void> {
      await getOrm().transaction(async (tx) => {
        const { Exercise, Invite, Plan, User, WorkoutSession } = tx.orm.formfuel;
        // Before their plans go: which of their exercises other people logged or were given. A
        // client may still have sets to sync for one of those, so being in a plan is enough.
        await Exercise.where({ ownerCoachId: id })
          .where((exercise) =>
            or(
              exercise.loggedSets.some((set) => set.session.some((row) => row.clientId.neq(id))),
              exercise.swappedFrom.some((set) => set.session.some((row) => row.clientId.neq(id))),
              exercise.planExercises.some((planned) =>
                planned.planDay.some((day) =>
                  day.plan.some((plan) => plan.assignments.some((row) => row.clientId.neq(id))),
                ),
              ),
            ),
          )
          .updateAndCount({
            ownerCoachId: null,
            retiredAt: now,
            defaultCues: [],
            videoUrl: null,
            imagePath: null,
          });
        // Exercises a coach left retired that maybe only this person's history still uses.
        const leftBehind = await Exercise.select("id")
          .where((exercise) =>
            and(
              exercise.retiredAt.isNotNull(),
              or(
                exercise.loggedSets.some((set) => set.session.some({ clientId: id })),
                exercise.swappedFrom.some((set) => set.session.some({ clientId: id })),
              ),
            ),
          )
          .all();
        // Their own use of the rest would block deleting it (Restrict).
        await WorkoutSession.where({ clientId: id }).deleteAndCount();
        // Clients keep their sessions of these plans.
        const plans = await Plan.select("id")
          .where((plan) => or(plan.ownerId.eq(id), plan.forClientId.eq(id)))
          .all();
        const planIds = plans.map((plan) => plan.id);
        await unlinkSessions(tx.orm.formfuel, planIds);
        await Plan.where((plan) => plan.id.in(planIds)).deleteAndCount();
        await Exercise.where({ ownerCoachId: id }).deleteAndCount();
        await Exercise.where({ ownerCoachId: null })
          .where((exercise) => exercise.id.in(leftBehind.map((row) => row.id)))
          .where((exercise) =>
            not(
              or(
                exercise.loggedSets.some(),
                exercise.swappedFrom.some(),
                exercise.planExercises.some(),
              ),
            ),
          )
          .deleteAndCount();
        // The name a coach typed on the invite is about them too.
        await Invite.where({ acceptedByUserId: id }).updateAndCount({ clientName: null });
        // Everything else cascades. Already gone is fine.
        await User.where({ id }).deleteAndCount();
      });
    },

    /** True only while `coachId` is the client's coach with status `active`. */
    async isActiveCoachOf(coachId: string, clientId: string): Promise<boolean> {
      const link = await models()
        .CoachClient.select("id")
        .first({ coachId, clientId, status: "active" });
      return link !== null;
    },

    /** True while the user has an active coach. */
    async hasActiveCoach(clientId: string): Promise<boolean> {
      const link = await models().CoachClient.select("id").first({ clientId, status: "active" });
      return link !== null;
    },

    /**
     * Whose plan the client trains with: their chosen active coach, or their own id in solo mode.
     * With no valid choice, their oldest active coach, else themselves when solo, else null.
     */
    async trainingWith(clientId: string): Promise<string | null> {
      const user = await models()
        .User.select("trainingWithId", "isCoach", "selfCoached")
        .include("clientLinks", (links) =>
          links
            .select("coachId")
            .where({ status: "active" })
            .orderBy([(link) => link.createdAt.asc(), (link) => link.id.asc()]),
        )
        .first({ id: clientId });
      if (!user) return null;
      return resolveTrainingWith({
        clientId,
        chosen: user.trainingWithId,
        solo: user.isCoach && user.selfCoached,
        coachIds: user.clientLinks.map((link) => link.coachId),
      });
    },
  };
}

export type UserService = ReturnType<typeof userService>;
export type UserRecord = Awaited<ReturnType<UserService["ensure"]>>;
