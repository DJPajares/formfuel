import { createRoute, z } from "@hono/zod-openapi";
import { PROFILE_LIMITS } from "@formfuel/shared";

export const MeSchema = z
  .object({
    id: z.uuid(),
    displayName: z.string(),
    unitPreference: z.enum(["kg", "lb"]),
    isCoach: z.boolean(),
    // Solo mode (PRD §19): in effect while trainingWith is the user's own id.
    selfCoached: z.boolean(),
    // Days a week they can train, for the block fit check (PRD §8.5); null when not set.
    trainingDaysPerWeek: z.int().min(1).max(7).nullable(),
    hasActiveCoach: z.boolean(),
    // Whose plan the user trains with: one of their coaches, their own id (solo), or null.
    trainingWith: z.uuid().nullable(),
  })
  .openapi("Me");

export const MeUpdateSchema = z
  .object({
    // The one name shown to the user's coach and clients. Required once set: it can change, not
    // go blank.
    // No control or invisible format characters (newlines, zero-width spaces) in coach lists.
    displayName: z
      .string()
      .trim()
      .min(1)
      .max(PROFILE_LIMITS.displayNameMax)
      .regex(/^[^\p{Cc}\p{Cf}]+$/u)
      .optional(),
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
  summary: "Update name or units, become a coach, or turn solo mode on or off",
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

export const deleteMeRoute = createRoute({
  method: "delete",
  path: "/me",
  tags: ["Account"],
  summary: "Delete the signed-in user's FormFuel account",
  description:
    "Permanently deletes their profile, workouts, food, notes, gyms and plans, including plans " +
    "they made for clients. Their clients keep their own logs. The Supabase sign-in stays: other " +
    "apps share it, and signing in again starts an empty account.",
  security: [{ bearerAuth: [] }],
  responses: {
    204: { description: "Deleted" },
    401: errorResponse,
  },
});

const CountSchema = z.int().min(0);

export const MeStatsSchema = z
  .object({
    /** Set while the client view is open: with an active coach, or in solo mode. */
    client: z
      .object({
        /** Finished workouts, all time. */
        workouts: CountSchema,
        /** Finished workouts dated in the month that contains `date`. */
        thisMonth: CountSchema,
        /** This week's finished workouts, against the active plan's target (null without one). */
        week: z.object({ completed: CountSchema, target: CountSchema.nullable() }),
        /** Consecutive Mon–Sun weeks meeting the weekly target (or >= 1 workout without one). */
        streak: z.object({ current: CountSchema, best: CountSchema }),
      })
      .nullable(),
    /** Set for coaches. */
    coach: z
      .object({
        activeClients: CountSchema,
        plans: CountSchema,
        /** Workouts the coach's active clients finished in the week that contains `date`. */
        clientWorkoutsThisWeek: CountSchema,
      })
      .nullable(),
  })
  .openapi("MeStats");

export const getMeStatsRoute = createRoute({
  method: "get",
  path: "/me/stats",
  tags: ["Account"],
  summary: "The signed-in user's own counts for their profile",
  description:
    "`date` is today's calendar date on the caller's device; the week is the Monday to Sunday " +
    "that contains it.",
  security: [{ bearerAuth: [] }],
  request: { query: z.object({ date: z.iso.date() }) },
  responses: {
    200: {
      description: "The user's counts",
      content: { "application/json": { schema: MeStatsSchema } },
    },
    401: errorResponse,
    422: { ...errorResponse, description: "The request is not valid" },
  },
});
