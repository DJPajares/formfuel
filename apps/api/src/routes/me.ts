import { createRoute, z } from "@hono/zod-openapi";

export const MeSchema = z
  .object({
    id: z.uuid(),
    displayName: z.string(),
    unitPreference: z.enum(["kg", "lb"]),
    isCoach: z.boolean(),
    // Solo mode (PRD §19): only in effect while hasActiveCoach is false.
    selfCoached: z.boolean(),
    hasActiveCoach: z.boolean(),
  })
  .openapi("Me");

export const MeUpdateSchema = z
  .object({
    unitPreference: z.enum(["kg", "lb"]).optional(),
    // First-run "I'm a coach". Coach capability is only ever added here, never removed.
    isCoach: z.literal(true).optional(),
    // Solo mode on or off. Turning it on also adds the coach capability, to build plans.
    selfCoached: z.boolean().optional(),
  })
  .strict()
  .openapi("MeUpdate");

const errorResponse = {
  description: "Not signed in, or the token is invalid or expired",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};

export const getMeRoute = createRoute({
  method: "get",
  path: "/me",
  tags: ["Account"],
  summary: "The signed-in user",
  description: "Creates the user on their first request.",
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "The signed-in user",
      content: { "application/json": { schema: MeSchema } },
    },
    401: errorResponse,
  },
});

export const updateMeRoute = createRoute({
  method: "patch",
  path: "/me",
  tags: ["Account"],
  summary: "Update units, become a coach, or turn solo mode on or off",
  security: [{ bearerAuth: [] }],
  request: {
    body: { required: true, content: { "application/json": { schema: MeUpdateSchema } } },
  },
  responses: {
    200: { description: "The updated user", content: { "application/json": { schema: MeSchema } } },
    401: errorResponse,
    422: { ...errorResponse, description: "The request is not valid" },
  },
});
