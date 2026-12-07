import { createRoute, z } from "@hono/zod-openapi";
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

export const getMyCoachRoute = createRoute({
  method: "get",
  path: "/me/coach",
  tags: ["Relationships"],
  summary: "The signed-in client's active coach",
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "The active coach, or null",
      content: {
        "application/json": { schema: z.object({ coach: MyCoachSchema.nullable() }) },
      },
    },
    401: unauthorized,
  },
});

export const endMyCoachRoute = createRoute({
  method: "delete",
  path: "/me/coach",
  tags: ["Relationships"],
  summary: "Stop training with the current coach",
  description: "The client keeps their history; the coach loses access at once.",
  security: [{ bearerAuth: [] }],
  responses: {
    204: { description: "Ended, or there was no active coach" },
    401: unauthorized,
  },
});

export const ClientActivitySchema = z
  .object({
    clientId: z.uuid(),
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
