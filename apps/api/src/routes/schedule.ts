import { createRoute, z } from "@hono/zod-openapi";
import { SCHEDULE_WRITE_MAX } from "@formfuel/shared";
import { ScheduleModeSchema, ScheduledWorkoutSchema } from "./assignments";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});

const ClientIdParamSchema = z.object({ clientId: z.uuid() });
const ScheduledParamSchema = z.object({ clientId: z.uuid(), scheduledId: z.uuid() });

export const ScheduleSchema = z
  .object({
    /** The active assignment's mode, or null without a plan. */
    scheduleMode: ScheduleModeSchema.nullable(),
    /** Its scheduled workouts in the range, by date. Empty in rotation mode. */
    entries: z.array(ScheduledWorkoutSchema),
  })
  .openapi("Schedule");

export const AddScheduledSchema = z
  .object({
    entries: z
      .array(
        z
          .object({
            /** A UUIDv7 from the device, so a repeated write never duplicates it. */
            id: z.uuid(),
            dayId: z.uuid(),
            localDate: z.iso.date(),
          })
          .strict(),
      )
      .min(1)
      .max(SCHEDULE_WRITE_MAX),
    /** A quick fill: first remove the workouts dated on or after this that aren't done. */
    replaceFrom: z.iso.date().optional(),
  })
  .strict()
  .openapi("AddScheduled");

export const MoveScheduledSchema = z
  .object({ localDate: z.iso.date() })
  .strict()
  .openapi("MoveScheduled");

const writeErrors = {
  401: error("Not signed in"),
  403: error("Not this coach's active client, and not yourself in solo mode"),
  404: error("No active plan, or no such scheduled workout or plan day"),
  409: error("The plan isn't scheduled on the calendar, or the workout is done (move, remove)"),
  422: error("The request is not valid"),
};

export const getScheduleRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/schedule",
  tags: ["Schedule"],
  summary: "The client's scheduled workouts between two dates, in calendar mode",
  description:
    "Dates are the client's own calendar dates (PRD §8.3); `from` and `to` are inclusive and " +
    "at most 62 days apart.",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    query: z.object({ from: z.iso.date(), to: z.iso.date() }),
  },
  responses: {
    200: {
      description: "The schedule",
      content: { "application/json": { schema: ScheduleSchema } },
    },
    401: error("Not signed in"),
    403: error("Not the client or their active coach"),
    422: error("The request is not valid"),
  },
});

export const addScheduledRoute = createRoute({
  method: "post",
  path: "/clients/{clientId}/schedule",
  tags: ["Schedule"],
  summary: "Place plan days on dates (quick fill, or one at a time)",
  description:
    "Only days of the client's active plan, in calendar mode (PRD §8.3). Ids already stored are " +
    "left as they are, so a retry, or undoing a removal with the same id, changes nothing else.",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: { required: true, content: { "application/json": { schema: AddScheduledSchema } } },
  },
  responses: { 204: { description: "Scheduled" }, ...writeErrors },
});

export const moveScheduledRoute = createRoute({
  method: "patch",
  path: "/clients/{clientId}/schedule/{scheduledId}",
  tags: ["Schedule"],
  summary: "Move a scheduled workout to another date",
  description: "A done workout stays where it is (409).",
  security: [{ bearerAuth: [] }],
  request: {
    params: ScheduledParamSchema,
    body: { required: true, content: { "application/json": { schema: MoveScheduledSchema } } },
  },
  responses: { 204: { description: "Moved" }, ...writeErrors },
});

export const removeScheduledRoute = createRoute({
  method: "delete",
  path: "/clients/{clientId}/schedule/{scheduledId}",
  tags: ["Schedule"],
  summary: "Remove a scheduled workout",
  description: "Sessions started from it keep their data and lose only the link (PRD §5).",
  security: [{ bearerAuth: [] }],
  request: { params: ScheduledParamSchema },
  responses: { 204: { description: "Removed" }, ...writeErrors },
});
