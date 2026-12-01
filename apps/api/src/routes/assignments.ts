import { createRoute, z } from "@hono/zod-openapi";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});

const ClientIdParamSchema = z.object({ clientId: z.uuid() });

export const AssignmentSchema = z
  .object({
    id: z.uuid(),
    planId: z.uuid(),
    planTitle: z.string(),
    startedAt: z.iso.datetime(),
  })
  .openapi("Assignment");

export const PlanDaySummarySchema = z
  .object({
    dayId: z.uuid(),
    position: z.int().min(0),
    title: z.string(),
    description: z.string().nullable(),
    muscleTags: z.array(z.string()),
    estimatedMinutes: z.int().min(0),
  })
  .openapi("PlanDaySummary");

export const WeeklyProgressSchema = z
  .object({
    weekStart: z.iso.date(),
    weekEnd: z.iso.date(),
    completed: z.int().min(0),
    target: z.int().min(1).nullable(),
  })
  .openapi("WeeklyProgress");

export const AssignmentOverviewSchema = z
  .object({
    assignment: AssignmentSchema.extend({
      dayCount: z.int().min(0),
      nextUp: PlanDaySummarySchema.nullable(),
      days: z.array(PlanDaySummarySchema),
      week: WeeklyProgressSchema,
    }).nullable(),
  })
  .openapi("AssignmentOverview");

export const AssignPlanSchema = z
  .object({
    planId: z.uuid(),
    /** The coach's today: the plan's weekly target counts from this week on (PRD §18). */
    localDate: z.iso.date().optional(),
  })
  .strict()
  .openapi("AssignPlan");

export const getAssignmentRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/assignment",
  tags: ["Assignments"],
  summary: "The client's active plan with its days, Next up and this week's progress",
  description:
    "Next up follows rotation, not dates (PRD §8). `date` is today's calendar date on the " +
    "caller's device; the week is the Monday to Sunday that contains it.",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema, query: z.object({ date: z.iso.date() }) },
  responses: {
    200: {
      description: "The active assignment, or null when the client has none",
      content: { "application/json": { schema: AssignmentOverviewSchema } },
    },
    401: error("Not signed in"),
    403: error("Not the client or their active coach"),
    422: error("The request is not valid"),
  },
});

export const assignPlanRoute = createRoute({
  method: "put",
  path: "/clients/{clientId}/assignment",
  tags: ["Assignments"],
  summary: "Assign one of the coach's plans to an active client, or to yourself in solo mode",
  description:
    "Replaces the client's active assignment, which ends but keeps its logged history. A " +
    "template is copied for the client, and assigning it again makes a new copy; a plan is " +
    "assigned as it is, and assigning the plan that is already active changes nothing.",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: { required: true, content: { "application/json": { schema: AssignPlanSchema } } },
  },
  responses: {
    200: {
      description: "The client's active assignment",
      content: { "application/json": { schema: AssignmentSchema } },
    },
    401: error("Not signed in"),
    403: error("Not this coach's active client, and not yourself in solo mode"),
    404: error("The coach has no such plan"),
    409: error("Another assignment for this client was saved at the same time"),
    422: error("The request is not valid"),
  },
});
