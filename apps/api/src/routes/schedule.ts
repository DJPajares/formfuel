import { createRoute, z } from "@hono/zod-openapi";
import { addDays, SCHEDULE_RANGE_MAX_DAYS, SCHEDULE_WRITE_MAX } from "@formfuel/shared";
import {
  planOwner,
  plansOwnTraining,
  requireClientAccess,
  requirePlanAuthority,
} from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import { type CalendarService, toScheduledDto } from "../services/calendar";
import type { UserService } from "../services/users";
import { ScheduleModeSchema, ScheduledWorkoutSchema } from "./assignments";
import { PlanDayInputSchema, PlanDaySchema, withSupersets } from "./plans";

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
    /** Its scheduled workouts in the range, by date. */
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
  .object({
    localDate: z.iso.date(),
    /** For the client's own move: the date it is on as far as they know. */
    from: z.iso.date().optional(),
  })
  .strict()
  .openapi("MoveScheduled");

const writeErrors = {
  401: error("Not signed in"),
  403: error("Not this coach's active client, and not yourself in solo mode"),
  404: error("No active plan, or no such scheduled workout or plan day"),
  409: error("The workout is started or done (move, remove)"),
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
  description:
    "A workout the client has started (in progress or done) stays on its date (409). The coach moves " +
    "it to any date. The client moves their own from the last 7 days up to the end of next week, " +
    "to a day from today up to then, or back to the date it was planned on (422 otherwise). With `from`, their move only " +
    "goes through while the workout is still on that date (409 otherwise).",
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
  description:
    "A workout the client has started (in progress or done) stays on the calendar (409).",
  security: [{ bearerAuth: [] }],
  request: { params: ScheduledParamSchema },
  responses: { 204: { description: "Removed" }, ...writeErrors },
});

export const AddToCalendarSchema = z
  .object({
    entries: z
      .array(
        z
          .object({
            /** A UUIDv7 from the device, so a repeated write never duplicates it. */
            id: z.uuid(),
            localDate: z.iso.date(),
            /** A day of one of your library plans, or one already on the client's calendar. */
            dayId: z.uuid().optional(),
            /** Or a new, empty session with this title. */
            title: z.string().trim().min(1).max(120).optional(),
          })
          .strict()
          .refine((entry) => (entry.dayId === undefined) !== (entry.title === undefined), {
            error: "Give either dayId or title.",
          }),
      )
      .min(1)
      .max(SCHEDULE_WRITE_MAX),
    /** Removes the calendar's workouts dated in this range that aren't done, first. */
    replace: z
      .object({ from: z.iso.date(), to: z.iso.date() })
      .strict()
      .refine((range) => range.from <= range.to, { error: "from must not be after to." })
      .optional(),
    /** The library plan being spread, shown as the one the client trains on (PRD §8). */
    planId: z.uuid().optional(),
    /** The title of the client's calendar, when one is made (the web app's words). */
    calendarTitle: z.string().trim().min(1).max(120),
    /** The coach's today: no workout goes on a date before it. */
    localDate: z.iso.date(),
  })
  .strict()
  .openapi("AddToCalendar");

export const addToCalendarRoute = createRoute({
  method: "post",
  path: "/clients/{clientId}/calendar",
  tags: ["Schedule"],
  summary: "Put workouts on the client's calendar",
  description:
    "The simple planning model (PRD §8.3): a plan's workouts spread over dates, or one session " +
    "on a date. A library plan's days are copied in, so editing them on the calendar never " +
    "changes the plan. Starts the client's calendar when they have none.",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: { required: true, content: { "application/json": { schema: AddToCalendarSchema } } },
  },
  responses: {
    201: {
      description: "Added",
      content: {
        "application/json": { schema: z.object({ planId: z.uuid() }).openapi("CalendarAdded") },
      },
    },
    401: error("Not signed in"),
    403: error("Not this coach's active client, and not yourself in solo mode"),
    404: error("A day isn't in your plans or on the client's calendar"),
    409: error("Another change to the client's plan happened at the same time"),
    422: error("The request is not valid"),
  },
});

export const CalendarWorkoutsSchema = z
  .object({
    /** Each workout on the calendar once, by title, soonest first (PRD §8.3). */
    workouts: z.array(
      z.object({
        /** One of its dated copies, to copy onto another date. */
        dayId: z.uuid(),
        title: z.string(),
        /** Its first date from `date` on that isn't done, or null. */
        next: z.iso.date().nullable(),
      }),
    ),
    /** The calendar's last workout, done or not; null when it holds none. */
    lastDate: z.iso.date().nullable(),
    /** Its last four weeks to repeat, by the dates their planner chose. */
    lastWeeks: z.array(
      z.object({
        id: z.uuid(),
        localDate: z.iso.date(),
        /** Null once its copy was tidied away. */
        dayId: z.uuid().nullable(),
        title: z.string(),
      }),
    ),
  })
  .openapi("CalendarWorkouts");

export const getCalendarWorkoutsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/calendar/workouts",
  tags: ["Schedule"],
  summary: "Every workout on the client's calendar, on any date, to add again as a session",
  description:
    "Each title once, whatever its date (PRD §8.3). Empty without a calendar. `date` is the " +
    "planner's today, for each workout's next date.",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema, query: z.object({ date: z.iso.date() }) },
  responses: {
    200: {
      description: "The calendar's workouts",
      content: { "application/json": { schema: CalendarWorkoutsSchema } },
    },
    401: error("Not signed in"),
    403: error("Not this coach's active client, and not yourself in solo mode"),
    422: error("The request is not valid"),
  },
});

export const ScheduledSessionSchema = z
  .object({
    id: z.uuid(),
    localDate: z.iso.date(),
    /** The client started or did it, so it stays as they have it: it can't be edited. */
    locked: z.boolean(),
    day: PlanDaySchema,
  })
  .openapi("ScheduledSession");

export const SessionSaveSchema = PlanDayInputSchema.omit({ id: true }).openapi("SessionSave");

const sessionErrors = {
  401: error("Not signed in"),
  403: error("Not this coach's active client, and not yourself in solo mode"),
  404: error("No calendar, or no such session"),
};

export const getSessionRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/schedule/{scheduledId}/session",
  tags: ["Schedule"],
  summary: "One session on the client's calendar, with its exercises",
  security: [{ bearerAuth: [] }],
  request: { params: ScheduledParamSchema },
  responses: {
    200: {
      description: "The session",
      content: { "application/json": { schema: ScheduledSessionSchema } },
    },
    ...sessionErrors,
  },
});

export const saveSessionRoute = createRoute({
  method: "put",
  path: "/clients/{clientId}/schedule/{scheduledId}/session",
  tags: ["Schedule"],
  summary: "Replace one calendar session's workout",
  description:
    "Each date is its own session (PRD §8.3): this changes only this date, never another date " +
    "or the coach's plans. A done session is history (409).",
  security: [{ bearerAuth: [] }],
  request: {
    params: ScheduledParamSchema,
    body: { required: true, content: { "application/json": { schema: SessionSaveSchema } } },
  },
  responses: {
    200: {
      description: "Saved",
      content: { "application/json": { schema: ScheduledSessionSchema } },
    },
    ...sessionErrors,
    409: error("The session is started or done"),
    422: error("The request is not valid, or an exercise isn't available to you"),
  },
});

const noCalendar = errorBody("not_found", "There's no active plan.");
const noWorkout = errorBody("not_found", "Scheduled workout not found.");
const noSession = errorBody("not_found", "Session not found.");
const locked = (effect: string) =>
  errorBody("session_locked", `The client has started this session, so it ${effect}.`);

/**
 * Mounted by createApp, which signs the caller in first. A calendar's planner is the client's
 * coach, or the user themselves in solo mode: each has their own calendar for the client.
 */
export function scheduleRoutes(users: UserService, calendar: CalendarService, now: () => Date) {
  return createRouter()
    .openapi(getScheduleRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requireClientAccess(users, user, clientId);
      const { from, to } = c.req.valid("query");
      if (to < from || to > addDays(from, SCHEDULE_RANGE_MAX_DAYS)) {
        return c.json(
          errorBody("validation_error", `Pick at most ${SCHEDULE_RANGE_MAX_DAYS} days.`),
          422,
        );
      }
      const calendarId = await calendar.idOf(clientId, await planOwner(users, user, clientId));
      if (!calendarId) return c.json({ scheduleMode: null, entries: [] }, 200);
      const entries = await calendar.list(calendarId, { from, to });
      return c.json(
        { scheduleMode: "calendar" as const, entries: entries.map(toScheduledDto) },
        200,
      );
    })
    .openapi(getCalendarWorkoutsRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      const calendarId = await calendar.idOf(clientId, user.id);
      if (!calendarId) return c.json({ workouts: [], lastDate: null, lastWeeks: [] }, 200);
      return c.json(await calendar.workouts(calendarId, c.req.valid("query").date), 200);
    })
    .openapi(addScheduledRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      const calendarId = await calendar.idOf(clientId, user.id);
      if (!calendarId) return c.json(noCalendar, 404);
      const { entries, replaceFrom } = c.req.valid("json");
      if (!(await calendar.place(calendarId, entries, replaceFrom ?? null))) {
        return c.json(errorBody("not_found", "That day isn't in this plan."), 404);
      }
      return c.body(null, 204);
    })
    .openapi(moveScheduledRoute, async (c) => {
      const user = c.get("user");
      const { clientId, scheduledId } = c.req.valid("param");
      // A client moves their own workouts too, within limits; whoever plans moves any of them.
      const byClient = user.id === clientId && !(await plansOwnTraining(users, user));
      if (!byClient) await requirePlanAuthority(users, user, clientId);
      const calendarId = await calendar.idOf(clientId, await planOwner(users, user, clientId));
      if (!calendarId) return c.json(noCalendar, 404);
      const { localDate, from = null } = c.req.valid("json");
      const result = byClient
        ? await calendar.moveByClient(calendarId, scheduledId, localDate, from, now())
        : await calendar.move(calendarId, scheduledId, localDate);
      if (result === "changed") {
        return c.json(errorBody("schedule_changed", "The calendar changed meanwhile."), 409);
      }
      if (result === "outOfRange") {
        return c.json(
          errorBody("validation_error", "Pick a day from today to the end of next week."),
          422,
        );
      }
      if (result === "notFound") return c.json(noWorkout, 404);
      if (result === "locked") return c.json(locked("stays on its date"), 409);
      return c.body(null, 204);
    })
    .openapi(removeScheduledRoute, async (c) => {
      const user = c.get("user");
      const { clientId, scheduledId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      const calendarId = await calendar.idOf(clientId, user.id);
      if (!calendarId) return c.json(noCalendar, 404);
      const result = await calendar.remove(calendarId, scheduledId);
      if (result === "notFound") return c.json(noWorkout, 404);
      if (result === "locked") return c.json(locked("can't be removed"), 409);
      return c.body(null, 204);
    })
    .openapi(getSessionRoute, async (c) => {
      const user = c.get("user");
      const { clientId, scheduledId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      const calendarId = await calendar.idOf(clientId, user.id);
      if (!calendarId) return c.json(noCalendar, 404);
      const session = await calendar.getSession(calendarId, scheduledId);
      return session ? c.json(session, 200) : c.json(noSession, 404);
    })
    .openapi(saveSessionRoute, async (c) => {
      const user = c.get("user");
      const { clientId, scheduledId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      const calendarId = await calendar.idOf(clientId, user.id);
      if (!calendarId) return c.json(noCalendar, 404);
      const input = c.req.valid("json");
      const result = await calendar.saveSession(calendarId, scheduledId, {
        ...input,
        exercises: withSupersets(input.exercises),
      });
      if (result === "notFound") return c.json(noSession, 404);
      if (result === "locked") return c.json(locked("can't change"), 409);
      if (result === "invalidExercise") {
        return c.json(errorBody("validation_error", "One or more exercises are not valid."), 422);
      }
      return c.json(result, 200);
    })
    .openapi(addToCalendarRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      const { entries, replace, calendarTitle, localDate, planId } = c.req.valid("json");
      // Workouts go on today or later: a past date would be missed from the start.
      if (entries.some((e) => e.localDate < localDate) || (replace && replace.from < localDate)) {
        return c.json(errorBody("validation_error", "Workouts go on today or later."), 422);
      }
      const result = await calendar.add(
        user.id,
        clientId,
        {
          entries: entries.map(({ id, localDate: date, dayId, title }) => ({
            id,
            localDate: date,
            // The schema takes one or the other.
            ...(dayId === undefined ? { title: title! } : { dayId }),
          })),
          replace: replace ?? null,
          calendarTitle,
          planId: planId ?? null,
        },
        now(),
        localDate,
      );
      if (result === "notFound") {
        return c.json(errorBody("not_found", "That workout isn't in your plans."), 404);
      }
      if (result === "full") {
        return c.json(
          errorBody("calendar_full", "The calendar is full. Remove some workouts first."),
          422,
        );
      }
      if (result === "conflict") {
        return c.json(
          errorBody("assignment_conflict", "The plan changed at the same time. Try again."),
          409,
        );
      }
      return c.json(result, 201);
    });
}
