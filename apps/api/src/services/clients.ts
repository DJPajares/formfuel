import type { Orm } from "@formfuel/db/orm";
import { readScheduled } from "./calendar";
import { openPainFlags } from "./notes";

// A coach's active clients at a glance (PRD §13). Reads go through Prisma 8. Who coaches whom is in
// relationships.ts.

export function clientService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  return {
    /** The coach's active clients by name: their own, or the one the coach put on the invite. */
    async list(coachId: string) {
      const links = await models()
        .CoachClient.select("clientId")
        .where({ coachId, status: "active" })
        .include("client", (client) =>
          client
            .select("id", "displayName", "unitPreference")
            .include("invitesAccepted", (invites) =>
              invites
                .select("clientName")
                .where({ coachId })
                .orderBy((invite) => invite.acceptedAt.desc())
                .limit(1),
            )
            .include("assignments", (calendars) =>
              calendars.select("id").where({ coachId, endedAt: null }),
            ),
        )
        .orderBy((link) => link.client.displayName.asc())
        .all();
      return links.map(({ client }) => {
        const { invitesAccepted, assignments, ...shown } = client!;
        return {
          ...shown,
          displayName: shown.displayName || invitesAccepted[0]?.clientName || "",
          /** The client has a calendar from this coach. */
          hasPlan: assignments.length > 0,
        };
      });
    },

    /** For the coach's profile: their active clients, their plans, and the workouts those clients
     *  finished with a date from `from` to `to`. Counts only. */
    async counts(coachId: string, from: string, to: string) {
      const { CoachClient, Plan, WorkoutSession } = models();
      const [links, plans, workouts] = await Promise.all([
        CoachClient.where({ coachId, status: "active" }).aggregate((rows) => ({
          count: rows.count(),
        })),
        Plan.where({ ownerId: coachId, forClientId: null }).aggregate((rows) => ({
          count: rows.count(),
        })),
        WorkoutSession.where({ deletedAt: null })
          .where((session) => session.completedAt.isNotNull())
          .where((session) => session.localDate.gte(from))
          .where((session) => session.localDate.lte(to))
          .where((session) =>
            session.client.some((client) => client.clientLinks.some({ coachId, status: "active" })),
          )
          .aggregate((rows) => ({ count: rows.count() })),
      ]);
      return {
        activeClients: links.count,
        plans: plans.count,
        clientWorkoutsThisWeek: workouts.count,
      };
    },

    /** Each active client's week from `from` to `to`, with what waits on the coach. */
    async activity(coachId: string, from: string, to: string) {
      const {
        Assignment,
        CoachClient,
        FoodEntry,
        NutritionCheckIn,
        ScheduledWorkout,
        WorkoutSession,
      } = models();
      const links = await CoachClient.select("clientId").where({ coachId, status: "active" }).all();
      const clientIds = links.map((link) => link.clientId);
      if (clientIds.length === 0) return [];
      const calendars = await Assignment.select("id", "clientId")
        .where({ coachId, endedAt: null })
        .where((calendar) => calendar.clientId.in(clientIds))
        .all();
      const onCalendars = ScheduledWorkout.where((row) =>
        row.assignmentId.in(calendars.map((calendar) => calendar.id)),
      );
      // One query each, for every client at once.
      const [sessions, lastFinished, food, checkIns, scheduled, lastScheduled, painFlags] =
        await Promise.all([
          WorkoutSession.select("clientId", "localDate", "completedAt")
            .where({ deletedAt: null })
            .where((session) => session.clientId.in(clientIds))
            .where((session) => session.localDate.gte(from))
            .where((session) => session.localDate.lte(to))
            .all(),
          WorkoutSession.where({ deletedAt: null })
            .where((session) => session.clientId.in(clientIds))
            .where((session) => session.completedAt.isNotNull())
            .groupBy("clientId")
            .aggregate((rows) => ({ date: rows.max("localDate") })),
          FoodEntry.select("clientId", "localDate")
            .where({ deletedAt: null })
            .where((entry) => entry.clientId.in(clientIds))
            .where((entry) => entry.localDate.gte(from))
            .where((entry) => entry.localDate.lte(to))
            .distinct("clientId", "localDate")
            .all(),
          NutritionCheckIn.select("clientId", "localDate")
            .where({ deletedAt: null })
            .where((checkIn) => checkIn.clientId.in(clientIds))
            .where((checkIn) => checkIn.result.isNotNull())
            .where((checkIn) => checkIn.localDate.gte(from))
            .where((checkIn) => checkIn.localDate.lte(to))
            .all(),
          readScheduled(
            onCalendars
              .where((row) => row.localDate.gte(from))
              .where((row) => row.localDate.lte(to)),
          ),
          onCalendars
            .groupBy("assignmentId")
            .aggregate((rows) => ({ date: rows.max("localDate") })),
          openPainFlags(models())
            .where((note) => note.authorId.in(clientIds))
            .groupBy("authorId")
            .aggregate((rows) => ({ count: rows.count() })),
        ]);
      return clientIds.map((clientId) => {
        const calendarId = calendars.find((row) => row.clientId === clientId)?.id;
        return {
          clientId,
          /** Whether this coach has a calendar running for them. */
          hasPlan: calendarId !== undefined,
          /** The date of its last scheduled workout. */
          lastScheduledDate:
            lastScheduled.find((row) => row.assignmentId === calendarId)?.date ?? null,
          /** Its scheduled workouts in the week. */
          scheduled: scheduled.filter((row) => row.assignmentId === calendarId),
          /** The workouts they started in the week. */
          sessions: sessions
            .filter((row) => row.clientId === clientId)
            .map(({ localDate, completedAt }) => ({ localDate, completed: completedAt !== null })),
          lastSessionDate: lastFinished.find((row) => row.clientId === clientId)?.date ?? null,
          /** Days in the week with food logged or the check-in answered (PRD §12.3). */
          foodLogDays: new Set(
            [...food, ...checkIns]
              .filter((row) => row.clientId === clientId)
              .map((row) => row.localDate),
          ).size,
          /** From any week, on any of their workouts. */
          openPainFlags: painFlags.find((row) => row.authorId === clientId)?.count ?? 0,
        };
      });
    },
  };
}

export type ClientService = ReturnType<typeof clientService>;
