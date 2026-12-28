import { createRoute, z } from "@hono/zod-openapi";
import {
  OPEN_WORKOUT_DAYS,
  READINESS_MAX,
  READINESS_MIN,
  SET_LIMITS,
  SET_TYPES,
  TRACKING_MODES,
  WORKOUT_SECTIONS,
} from "@formfuel/shared";
import { requireSelf } from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { WorkoutService } from "../services/workouts";

// Live workout mode (PRD §9): the day a client is about to train, with what they lifted last
// time, and the session and set records the device syncs through `POST /sync` (PRD §20.1).

export const errorResponse = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
});

export const syncFields = {
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
  deletedAt: z.iso.datetime({ offset: true }).nullable(),
};

const readiness = z.int().min(READINESS_MIN).max(READINESS_MAX);

export const WorkoutSessionSchema = z
  .object({
    ...syncFields,
    localDate: z.iso.date(),
    assignmentId: z.uuid().nullable(),
    planDayId: z.uuid().nullable(),
    planDayTitle: z.string().max(120).nullable(),
    /** The scheduled workout it was started from, in calendar mode (PRD §8.3). Left out by
     *  devices on a build from before calendar mode: then the stored link stays. */
    scheduledWorkoutId: z.uuid().nullable().optional(),
    startedAt: z.iso.datetime({ offset: true }),
    completedAt: z.iso.datetime({ offset: true }).nullable(),
    /** The readiness pulse (PRD §16). Sessions queued before it existed have none. */
    // Left out by devices on a build from before the pulse: then the stored values stay.
    readinessEnergy: readiness.nullable().optional(),
    readinessSoreness: readiness.nullable().optional(),
  })
  .openapi("WorkoutSession");

const reps = z.int().min(0).max(SET_LIMITS.repsMax);
const load = z.number().min(0).max(SET_LIMITS.loadKgMax);
const duration = z.int().min(0).max(SET_LIMITS.durationMax);
export const position = z.int().min(0).max(99);

export const LoggedSetSchema = z
  .object({
    ...syncFields,
    sessionId: z.uuid(),
    exerciseId: z.uuid(),
    exercisePosition: position,
    position,
    setType: z.enum(SET_TYPES),
    reps,
    loadKg: load,
    durationSeconds: duration.nullable().default(null),
    prescribedRepMin: reps.nullable(),
    prescribedRepMax: reps.nullable(),
    prescribedLoadKg: load.nullable(),
    prescribedRir: z.int().min(0).max(10).nullable(),
    prescribedDurationSeconds: z.int().min(1).max(SET_LIMITS.durationMax).nullable().default(null),
    /** Set when the exercise was swapped for this session: the plan's exercise. */
    swappedFromExerciseId: z.uuid().nullable().default(null),
    completedAt: z.iso.datetime({ offset: true }),
  })
  .openapi("LoggedSet");

const SwapOptionSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    equipment: z.string().optional(),
    primaryMuscles: z.array(z.string()),
    imagePath: z.string().nullable(),
    videoUrl: z.string().nullable(),
    animationClip: z.string().nullable(),
    defaultCues: z.array(z.string()),
  })
  .openapi("SwapOption");

const WorkoutSetSchema = z.object({
  position: z.int().min(0),
  setType: z.enum(SET_TYPES),
  repMin: z.int().min(0),
  repMax: z.int().min(0),
  targetLoadKg: z.number().nullable(),
  targetRir: z.int().nullable(),
  targetDurationSeconds: z.int().min(1).nullable(),
});

export const WorkoutDaySchema = z
  .object({
    assignmentId: z.uuid(),
    dayId: z.uuid(),
    title: z.string(),
    description: z.string().nullable(),
    exercises: z.array(
      z.object({
        position: z.int().min(0),
        exerciseId: z.uuid(),
        name: z.string(),
        category: z.string(),
        equipment: z.string(),
        trackingMode: z.enum(TRACKING_MODES).nullable(),
        section: z.enum(WORKOUT_SECTIONS).nullable(),
        imagePath: z.string().nullable(),
        videoUrl: z.string().nullable(),
        animationClip: z.string().nullable(),
        primaryMuscles: z.array(z.string()),
        /** Muscles the exercise also works, for the muscle map in the exercise guide. */
        secondaryMuscles: z.array(z.string()),
        /** The plan's cues for this exercise, or the library's when the plan has none. */
        cues: z.array(z.string()),
        restSeconds: z.int().min(0),
        /** Keep moving at an easy pace through the rest (intervals). */
        activeRest: z.boolean(),
        supersetGroup: z.int().nullable(),
        /** Exercises to swap in for this one, sharing a primary muscle. */
        alternatives: z.array(SwapOptionSchema),
        sets: z.array(WorkoutSetSchema),
      }),
    ),
    /** For each exercise, the sets of the last finished session that logged it (pre-fill). */
    previousSets: z.array(
      z.object({
        exerciseId: z.uuid(),
        sessionId: z.uuid(),
        position: z.int().min(0),
        setType: z.enum(SET_TYPES),
        reps: z.int().min(0),
        loadKg: z.number(),
        durationSeconds: z.int().min(0).nullable(),
        prescribedLoadKg: z.number().nullable(),
        prescribedRepMin: z.int().nullable(),
        prescribedRepMax: z.int().nullable(),
        swappedFromExerciseId: z.uuid().nullable(),
        /** Pain was flagged on the exercise or the whole workout that time (sensitive, §20.3). */
        pain: z.boolean(),
        completedAt: z.iso.datetime(),
      }),
    ),
    /** The client's best working sets of these exercises and their swap candidates, from
     *  finished sessions: the most reps at each load, and the most within 1 to 12 reps. For PRs. */
    recordSets: z.array(
      z.object({ exerciseId: z.uuid(), loadKg: z.number(), reps: z.int().min(1) }),
    ),
  })
  .openapi("WorkoutDay");

export const getWorkoutDayRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/workout-days/{dayId}",
  tags: ["Workout"],
  summary: "A day of the client's active plan, ready to train, with last time's sets",
  description: "Only the client themselves. The day must be in their active plan.",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ clientId: z.uuid(), dayId: z.uuid() }) },
  responses: {
    200: {
      description: "The day",
      content: { "application/json": { schema: WorkoutDaySchema } },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client"),
    404: errorResponse("The day isn't in the client's active plan"),
    422: errorResponse("The request is not valid"),
  },
});

export const listOpenWorkoutsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/open-workouts",
  tags: ["Workout"],
  summary: "The client's workout in progress, with its sets, to go on with on another device",
  description:
    "Only the client themselves. The latest unfinished workout of the past week, and the one the " +
    "device has open (`known`), whatever became of it. Deleted sets are included, so an undone " +
    "set is undone everywhere.",
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ clientId: z.uuid() }),
    query: z.object({ known: z.uuid().optional() }),
  },
  responses: {
    200: {
      description: "The workouts",
      content: {
        "application/json": {
          schema: z
            .object({
              workouts: z.array(
                z.object({ session: WorkoutSessionSchema, sets: z.array(LoggedSetSchema) }),
              ),
            })
            .openapi("OpenWorkouts"),
        },
      },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client"),
    422: errorResponse("The request is not valid"),
  },
});

/** Mounted by createApp, which signs the caller in first. */
export function workoutRoutes(workouts: WorkoutService, now: () => Date) {
  return createRouter()
    .openapi(getWorkoutDayRoute, async (c) => {
      const { clientId, dayId } = c.req.valid("param");
      // Live mode is the client's own; a coach follows it through the logged history.
      requireSelf(c.get("user"), clientId);
      const day = await workouts.getDay(clientId, dayId);
      if (!day) return c.json(errorBody("not_found", "This day isn't in your plan."), 404);
      return c.json(day, 200);
    })
    .openapi(listOpenWorkoutsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      requireSelf(c.get("user"), clientId);
      const since = new Date(now().getTime() - OPEN_WORKOUT_DAYS * 86_400_000);
      const open = await workouts.listOpen(clientId, since, c.req.valid("query").known);
      return c.json(
        {
          workouts: open.map(({ session, sets }) => ({
            session,
            sets: sets.map((set) => ({
              ...set,
              durationSeconds: set.durationSeconds ?? null,
              prescribedDurationSeconds: set.prescribedDurationSeconds ?? null,
            })),
          })),
        },
        200,
      );
    });
}
