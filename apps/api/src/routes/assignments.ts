import { createRoute, z } from "@hono/zod-openapi";
import { SCHEDULE_MODES } from "@formfuel/shared";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});

const ClientIdParamSchema = z.object({ clientId: z.uuid() });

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

export const AssignedSchema = AssignmentSchema.extend({
  /** Switching this plan to rotation: the future workouts it removed, so the coach can undo by
   *  switching back and adding them again (PRD §8.3). Empty otherwise. */
  removed: z.array(z.object({ id: z.uuid(), dayId: z.uuid(), localDate: z.iso.date() })),
}).openapi("Assigned");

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
      /** Rotation only (PRD §8.5): sessions left this week, days left, and whether it's behind. */
      pace: z
        .object({ left: z.int().min(0), daysLeft: z.int().min(1).max(7), behind: z.boolean() })
        .nullable(),
      /** The current block of the program (PRD §8.5). */
      block: z.object({
        startsOn: z.iso.date().nullable(),
        lengthWeeks: z.int().min(1).nullable(),
        lengthSessions: z.int().min(1).nullable(),
        weekNumber: z.int().nullable(),
        end: z.iso.date().nullable(),
        completedSessions: z.int().min(0),
        /** The next queued block, for "Coming up". */
        next: z.object({ title: z.string() }).nullable(),
        /** ISO weekdays quick fill starts with: the block's, else the plan's suggestion. */
        weekdays: z.array(z.int().min(1).max(7)),
      }),
      /**
       * Calendar mode only (PRD §8.3): this week's and next week's scheduled workouts, so Today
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

export const AssignPlanSchema = z
  .object({
    planId: z.uuid(),
    /** The coach's today: the plan's weekly target counts from this week on (PRD §18). */
    localDate: z.iso.date().optional(),
    /** Rotation (the default) or calendar dates (PRD §8.3). Assigning the active plan with
     *  another mode switches it. */
    scheduleMode: ScheduleModeSchema.optional(),
  })
  .strict()
  .openapi("AssignPlan");

export const getAssignmentRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/assignment",
  tags: ["Assignments"],
  summary: "The client's active plan with its days, Next up and this week's progress",
  description:
    "Next up follows rotation (PRD §8), or in calendar mode today's scheduled workout (§8.3). " +
    "`date` is today's calendar date on the caller's device; the week is the Monday to Sunday " +
    "that contains it, counted against the weekly target or, in calendar mode, the scheduled " +
    "workouts.",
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
    "assigned as it is, and assigning the plan that is already active changes only its " +
    "schedule mode. Leaving calendar mode removes the scheduled workouts from `localDate` on " +
    "that aren't done (PRD §8.3).",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: { required: true, content: { "application/json": { schema: AssignPlanSchema } } },
  },
  responses: {
    200: {
      description: "The client's active assignment",
      content: { "application/json": { schema: AssignedSchema } },
    },
    401: error("Not signed in"),
    403: error("Not this coach's active client, and not yourself in solo mode"),
    404: error("The coach has no such plan"),
    409: error("Another assignment for this client was saved at the same time"),
    422: error("The request is not valid"),
  },
});
