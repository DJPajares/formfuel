import { COACH_PLANS } from "@formfuel/shared";
import { createRoute, z } from "@hono/zod-openapi";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { RelationshipService } from "../services/relationships";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});

export const CoachPlanSchema = z
  .object({
    plan: z.enum(COACH_PLANS),
    /** Connected clients, also those training with someone else's plan. */
    clients: z.int().min(0),
  })
  .openapi("CoachPlan");

export const getCoachPlanRoute = createRoute({
  method: "get",
  path: "/me/coach-plan",
  tags: ["Account"],
  summary: "The signed-in coach's plan and how many clients they have",
  description: "Read only: nobody can change their own plan until subscriptions can be paid for.",
  security: [{ bearerAuth: [] }],
  responses: {
    200: { description: "The plan", content: { "application/json": { schema: CoachPlanSchema } } },
    401: error("Not signed in, or the token is invalid or expired"),
    403: error("The caller isn't a coach"),
  },
});

/** Mounted by createApp, which signs the caller in first. */
export function coachPlanRoutes(relationships: RelationshipService) {
  return createRouter().openapi(getCoachPlanRoute, async (c) => {
    // Only the caller's own plan and count: no ids in the request (PRD §3.6).
    const user = c.get("user");
    if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches have a plan."), 403);
    return c.json(await relationships.coachPlan(user.id), 200);
  });
}
