import { createRoute, z } from "@hono/zod-openapi";
import { COACH_PLANS } from "@formfuel/shared";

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
