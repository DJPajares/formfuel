import { createRoute, z } from "@hono/zod-openapi";
import { canTrainWith, scheduledWeek, weeklyProgress, weekOf } from "@formfuel/shared";
import { requireActiveCoachOf, requireCoach } from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import { scheduledRef } from "../services/calendar";
import type { ClientService } from "../services/clients";
import type { ProfileService } from "../services/profiles";
import type { RelationshipService } from "../services/relationships";
import type { UserService } from "../services/users";
import { CoachProfileSchema } from "./coach-profile";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});
const unauthorized = error("Not signed in, or the token is invalid or expired");

export const ClientSummarySchema = z
  .object({ clientId: z.uuid(), name: z.string().nullable(), since: z.iso.datetime() })
  .openapi("ClientSummary");

export const CoachSummarySchema = z
  .object({ coachId: z.uuid(), name: z.string(), since: z.iso.datetime() })
  .openapi("CoachSummary");

/** The client's coach, with what the coach wrote on their Profile. */
const MyCoachSchema = CoachSummarySchema.extend({ profile: CoachProfileSchema.nullable() });

export const listCoachClientsRoute = createRoute({
  method: "get",
  path: "/coach/clients",
  tags: ["Relationships"],
  summary: "The coach's active clients",
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "Active clients, oldest first",
      content: { "application/json": { schema: z.array(ClientSummarySchema) } },
    },
    401: unauthorized,
    403: error("The caller isn't a coach"),
  },
});

export const endClientRoute = createRoute({
  method: "delete",
  path: "/coach/clients/{clientId}",
  tags: ["Relationships"],
  summary: "Stop coaching a client",
  description: "The client keeps their history; the coach loses access at once.",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ clientId: z.uuid() }) },
  responses: {
    204: { description: "Ended" },
    401: unauthorized,
    403: error("Not this coach's active client"),
    422: error("The request is not valid"),
  },
});

export const listMyCoachesRoute = createRoute({
  method: "get",
  path: "/me/coaches",
  tags: ["Relationships"],
  summary: "The signed-in client's coaches, and whose plan they train with",
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "Active coaches, oldest first",
      content: {
        "application/json": {
          schema: z.object({
            // A coach's id, the caller's own id (solo mode), or null (nobody plans for them).
            trainingWith: z.uuid().nullable(),
            coaches: z.array(MyCoachSchema),
          }),
        },
      },
    },
    401: unauthorized,
  },
});

export const setTrainingWithRoute = createRoute({
  method: "put",
  path: "/me/training-with",
  tags: ["Relationships"],
  summary: "Train with another coach's plan",
  description:
    "One of the caller's active coaches, or their own id for solo mode. Nothing is deleted, and no coach is told.",
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: z.object({ coachId: z.uuid() }).strict() } },
    },
  },
  responses: {
    204: { description: "Switched" },
    401: unauthorized,
    409: error("Not one of the caller's coaches, or solo mode is off"),
    422: error("The request is not valid"),
  },
});

export const endMyCoachRoute = createRoute({
  method: "delete",
  path: "/me/coaches/{coachId}",
  tags: ["Relationships"],
  summary: "Stop training with a coach",
  description: "The client keeps their history; the coach loses access at once.",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ coachId: z.uuid() }) },
  responses: {
    204: { description: "Ended, or that coach wasn't coaching the caller" },
    401: unauthorized,
    422: error("The request is not valid"),
  },
});

export const ClientActivitySchema = z
  .object({
    clientId: z.uuid(),
    /** Whether the coach has a plan running for them. */
    hasPlan: z.boolean(),
    /** Their calendar's last planned date (null: nothing on it); null without a calendar. */
    calendar: z.object({ lastDate: z.iso.date().nullable() }).nullable(),
    /** Finished sessions in the week, and the active plan's weekly target (null: none). */
    week: z.object({ completed: z.int().min(0), target: z.int().nullable() }),
    /** The date of the client's last finished session, or null. */
    lastSessionDate: z.iso.date().nullable(),
    /** Days in the week with at least one food entry. */
    foodLogDays: z.int().min(0).max(7),
    /** Pain flags the coach hasn't acknowledged yet, from any week (PRD §15). */
    openPainFlags: z.int().min(0),
  })
  .openapi("ClientActivity");

export const listClientActivityRoute = createRoute({
  method: "get",
  path: "/coach/clients/activity",
  tags: ["Relationships"],
  summary: "This week's training and food logging for each active client",
  description:
    "The week (Monday to Sunday) holding `date`, the coach's device date, applied to the clients' own calendar dates (PRD §13).",
  security: [{ bearerAuth: [] }],
  request: { query: z.object({ date: z.iso.date() }) },
  responses: {
    200: {
      description: "One entry per active client",
      content: { "application/json": { schema: z.array(ClientActivitySchema) } },
    },
    401: unauthorized,
    403: error("The caller isn't a coach"),
    422: error("The request is not valid"),
  },
});

/** Mounted by createApp, which signs the caller in first. */
export function relationshipRoutes(
  users: UserService,
  relationships: RelationshipService,
  profiles: ProfileService,
  clients: ClientService,
  now: () => Date,
) {
  return createRouter()
    .openapi(listClientActivityRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      // The coach's week, applied to each client's own calendar dates (PRD §13).
      const today = c.req.valid("query").date;
      const { start, end } = weekOf(today);
      const weeks = await clients.activity(user.id, start, end);
      return c.json(
        weeks.map((client) => {
          // With a plan: done against scheduled (PRD §13, §8.3).
          const week = client.hasPlan
            ? (({ completed, target }) => ({ completed, target: target || null }))(
                scheduledWeek({ today, entries: client.scheduled.map(scheduledRef) }),
              )
            : weeklyProgress({
                today,
                weeklyTarget: null,
                sessions: client.sessions,
              });
          return {
            clientId: client.clientId,
            hasPlan: client.hasPlan,
            calendar: client.hasPlan ? { lastDate: client.lastScheduledDate } : null,
            week: { completed: week.completed, target: week.target },
            lastSessionDate: client.lastSessionDate,
            foodLogDays: client.foodLogDays,
            openPainFlags: client.openPainFlags,
          };
        }),
        200,
      );
    })
    .openapi(listCoachClientsRoute, async (c) => {
      const user = c.get("user");
      if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches have clients."), 403);
      const links = await relationships.listClients(user.id);
      return c.json(
        links.map((client) => ({ ...client, since: client.since.toISOString() })),
        200,
      );
    })
    .openapi(endClientRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requireActiveCoachOf(users, c.get("user"), clientId);
      await relationships.end(c.get("user").id, clientId, now());
      return c.body(null, 204);
    })
    .openapi(listMyCoachesRoute, async (c) => {
      // Only the caller's own coaches: no ids in the request (PRD §3.6).
      const userId = c.get("user").id;
      const [links, trainingWith] = await Promise.all([
        relationships.listCoaches(userId),
        users.trainingWith(userId),
      ]);
      const coaches = await Promise.all(
        links.map(async (coach) => ({
          ...coach,
          since: coach.since.toISOString(),
          profile: await profiles.get(coach.coachId),
        })),
      );
      return c.json({ trainingWith, coaches }, 200);
    })
    .openapi(setTrainingWithRoute, async (c) => {
      const user = c.get("user");
      const { coachId } = c.req.valid("json");
      const coaches = await relationships.listCoaches(user.id);
      const allowed = canTrainWith({
        clientId: user.id,
        coachId,
        solo: user.isCoach && user.selfCoached,
        coachIds: coaches.map((coach) => coach.coachId),
      });
      if (!allowed) {
        return c.json(errorBody("not_your_coach", "You can't train with that plan."), 409);
      }
      // Only the client's own row changes: no coach is told (their choice is private).
      await relationships.setTrainingWith(user.id, coachId);
      return c.body(null, 204);
    })
    .openapi(endMyCoachRoute, async (c) => {
      const user = c.get("user");
      await relationships.end(c.req.valid("param").coachId, user.id, now());
      return c.body(null, 204);
    });
}
