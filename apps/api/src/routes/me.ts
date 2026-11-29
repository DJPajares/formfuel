import { createRoute, z } from "@hono/zod-openapi";

/**
 * Any IANA name the runtime's Intl accepts. Not `Intl.supportedValuesOf`: it lists one name per
 * zone (on Node often the old one), so current names like `Asia/Ho_Chi_Minh` would be rejected.
 */
function isTimeZone(tz: string): boolean {
  try {
    return Boolean(new Intl.DateTimeFormat("en-US", { timeZone: tz }).resolvedOptions().timeZone);
  } catch {
    return false;
  }
}

export const MeSchema = z
  .object({
    id: z.uuid(),
    displayName: z.string(),
    unitPreference: z.enum(["kg", "lb"]),
    timezone: z.string(),
    isCoach: z.boolean(),
    hasActiveCoach: z.boolean(),
  })
  .openapi("Me");

export const MeUpdateSchema = z
  .object({
    unitPreference: z.enum(["kg", "lb"]).optional(),
    timezone: z.string().max(64).refine(isTimeZone, "Unknown time zone").optional(),
    // First-run "I'm a coach". Coach capability is only ever added here, never removed.
    isCoach: z.literal(true).optional(),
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
  summary: "Update units, time zone, or become a coach",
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
