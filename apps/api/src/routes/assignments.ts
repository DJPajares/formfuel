import { createRoute, z } from "@hono/zod-openapi";
import { SCHEDULE_MODES } from "@formfuel/shared";
import { planOwner, requireClientAccess } from "../auth/access";
import { createRouter } from "../router";
import type { CalendarService } from "../services/calendar";
import type { UserService } from "../services/users";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});

const ClientIdParamSchema = z.object({ clientId: z.uuid() });

/** Always "calendar" now. "rotation" stays in the type for copies that devices cached earlier. */
export const ScheduleModeSchema = z.enum(SCHEDULE_MODES).openapi("ScheduleMode");

/**
 * A plan day on one of the client's calendar dates (PRD §8.3). Its status follows from the
 * device's today: done when `doneDate` is set, otherwise missed, today or upcoming by its date.
 */
export const ScheduledWorkoutSchema = z
  .object({
    id: z.uuid(),
    /** Null once the plan day was deleted: kept as history when past, gone when not. */
    dayId: z.uuid().nullable(),
    title: z.string(),
    localDate: z.iso.date(),
    /** The date of the earliest non-deleted session started from it, or null while unstarted. */
    startedDate: z.iso.date().nullable(),
    /** The date of the completed session started from it, or null while it isn't done. */
    doneDate: z.iso.date().nullable(),
    /** The date it was planned on, when the client moved it to another day themselves. */
    movedFrom: z.iso.date().nullable(),
  })
  .openapi("ScheduledWorkout");

export const AssignmentSchema = z
  .object({
    id: z.uuid(),
    planId: z.uuid(),
    planTitle: z.string(),
    scheduleMode: ScheduleModeSchema,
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
      /** The coach's library plan this client's copy came from (PRD §8.5); null once deleted. */
      sourcePlanId: z.uuid().nullable(),
      dayCount: z.int().min(0),
      nextUp: PlanDaySummarySchema.nullable(),
      days: z.array(PlanDaySummarySchema),
      week: WeeklyProgressSchema,
      /**
       * This week's and next week's scheduled workouts (PRD §8.3), so Today
       * opens offline, and the first one after them that isn't done.
       */
      calendar: z
        .object({
          entries: z.array(ScheduledWorkoutSchema),
          next: ScheduledWorkoutSchema.nullable(),
        })
        .nullable(),
    }).nullable(),
  })
  .openapi("AssignmentOverview");

export const getAssignmentRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/assignment",
  tags: ["Assignments"],
  summary: "The client's active plan with its days, Next up and this week's progress",
  description:
    "Next up is today's scheduled workout (PRD §8.3). `date` is today's calendar date on the " +
    "caller's device; the week is the Monday to Sunday that contains it, counted against the " +
    "scheduled workouts.",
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

/** Mounted by createApp, which signs the caller in first. */
export function assignmentRoutes(users: UserService, calendar: CalendarService) {
  return createRouter().openapi(getAssignmentRoute, async (c) => {
    const user = c.get("user");
    const { clientId } = c.req.valid("param");
    await requireClientAccess(users, user, clientId);
    const planner = await planOwner(users, user, clientId);
    const assignment = await calendar.overview(clientId, planner, c.req.valid("query").date);
    return c.json({ assignment }, 200);
  });
}
