import { createRoute, z } from "@hono/zod-openapi";
import { PROFILE_LIMITS, scheduledWeek, weeklyStreak, weekOf } from "@formfuel/shared";
import { requireCoach } from "../auth/access";
import { createRouter } from "../router";
import type { Services } from "../services";
import { scheduledRef } from "../services/calendar";
import type { UserRecord } from "../services/users";

export const MeSchema = z
  .object({
    id: z.uuid(),
    displayName: z.string(),
    unitPreference: z.enum(["kg", "lb"]),
    isCoach: z.boolean(),
    // Solo mode (PRD §19): in effect while trainingWith is the user's own id.
    selfCoached: z.boolean(),
    // Days a week they said they can train; null when not set. Nothing sets it any more.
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
    // Solo mode on or off. Only a coach can turn it on: it plans with the coach tools (PRD §19).
    // Nobody can make themselves a coach (PRD §14.3).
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
  summary: "Update name or units, or turn solo mode on or off",
  security: [{ bearerAuth: [] }],
  request: {
    body: { required: true, content: { "application/json": { schema: MeUpdateSchema } } },
  },
  responses: {
    200: { description: "The updated user", content: { "application/json": { schema: MeSchema } } },
    401: errorResponse,
    403: { ...errorResponse, description: "Turning solo mode on, when the caller isn't a coach" },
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
    /** Set while the client view is open: for any client, or a coach with an active coach or in solo mode. */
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

/** Mounted by createApp, which signs the caller in first. */
export function meRoutes(
  {
    calendar,
    clients,
    history,
    users,
  }: Pick<Services, "calendar" | "clients" | "history" | "users">,
  now: () => Date,
) {
  const meBody = async (user: UserRecord) => {
    const [hasActiveCoach, trainingWith] = await Promise.all([
      users.hasActiveCoach(user.id),
      users.trainingWith(user.id),
    ]);
    return { ...user, hasActiveCoach, trainingWith };
  };

  return createRouter()
    .openapi(getMeRoute, async (c) => c.json(await meBody(c.get("user")), 200))
    .openapi(updateMeRoute, async (c) => {
      const input = c.req.valid("json");
      const caller = c.get("user");
      if (input.selfCoached) requireCoach(caller);
      const user = await users.update(caller.id, input);
      return c.json(await meBody(user), 200);
    })
    .openapi(deleteMeRoute, async (c) => {
      // Only ever the caller: no id in the request (PRD §3.6).
      await users.remove(c.get("user").id, now());
      return c.body(null, 204);
    })
    .openapi(getMeStatsRoute, async (c) => {
      // Only the caller's own counts: no ids in the request, so nobody else's data can be asked for.
      const user = c.get("user");
      const today = c.req.valid("query").date;
      const hasCoach = await users.hasActiveCoach(user.id);
      const { start, end } = weekOf(today);
      const clientStats = async () => {
        const owner = await users.trainingWith(user.id);
        const [finished, calendarId, targetChanges] = await Promise.all([
          history.finishedDates(user.id),
          calendar.idOf(user.id, owner),
          history.targetChanges(user.id, owner),
        ]);
        const counts = {
          workouts: finished.length,
          thisMonth: finished.filter((date) => date >= `${today.slice(0, 8)}01`).length,
          streak: weeklyStreak({ today, sessionDates: finished, targetChanges }),
        };
        // With a plan, the week counts the scheduled workouts, as on Today (PRD §8.3).
        if (calendarId) {
          const scheduled = await calendar.list(calendarId, { from: start, to: end });
          const week = scheduledWeek({ today, entries: scheduled.map(scheduledRef) });
          return {
            ...counts,
            week: { completed: week.completed, target: week.target || null },
          };
        }
        // Without a plan, workouts still count, against no target.
        const completed = finished.filter((date) => date >= start && date <= end).length;
        return { ...counts, week: { completed, target: null } };
      };
      const [client, coach] = await Promise.all([
        !user.isCoach || hasCoach || user.selfCoached ? clientStats() : null,
        user.isCoach ? clients.counts(user.id, start, end) : null,
      ]);
      return c.json({ client, coach }, 200);
    });
}
