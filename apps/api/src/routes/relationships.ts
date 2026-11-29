import { createRoute, z } from "@hono/zod-openapi";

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
        "application/json": { schema: z.object({ coach: CoachSummarySchema.nullable() }) },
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
