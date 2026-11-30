import { createRoute, z } from "@hono/zod-openapi";
import { SET_LIMITS, SET_TYPES } from "@formfuel/shared";

// Live workout mode (PRD §9): the day a client is about to train, with what they lifted last
// time, and the session and set records the device syncs through `POST /sync` (PRD §20.1).

const errorResponse = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
});

const syncFields = {
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
  deletedAt: z.iso.datetime({ offset: true }).nullable(),
};

export const WorkoutSessionSchema = z
  .object({
    ...syncFields,
    localDate: z.iso.date(),
    assignmentId: z.uuid().nullable(),
    planDayId: z.uuid().nullable(),
    planDayTitle: z.string().max(120).nullable(),
    startedAt: z.iso.datetime({ offset: true }),
    completedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .openapi("WorkoutSession");

const reps = z.int().min(0).max(SET_LIMITS.repsMax);
const load = z.number().min(0).max(SET_LIMITS.loadKgMax);
const position = z.int().min(0).max(99);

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
    prescribedRepMin: reps.nullable(),
    prescribedRepMax: reps.nullable(),
    prescribedLoadKg: load.nullable(),
    prescribedRir: z.int().min(0).max(10).nullable(),
    /** Set when the exercise was swapped for this session: the plan's exercise. */
    swappedFromExerciseId: z.uuid().nullable().default(null),
    completedAt: z.iso.datetime({ offset: true }),
  })
  .openapi("LoggedSet");

const SwapOptionSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    primaryMuscles: z.array(z.string()),
    imagePath: z.string().nullable(),
    videoUrl: z.string().nullable(),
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
});

export const WorkoutDaySchema = z
  .object({
    assignmentId: z.uuid(),
    dayId: z.uuid(),
    title: z.string(),
    exercises: z.array(
      z.object({
        position: z.int().min(0),
        exerciseId: z.uuid(),
        name: z.string(),
        imagePath: z.string().nullable(),
        videoUrl: z.string().nullable(),
        primaryMuscles: z.array(z.string()),
        /** The plan's cues for this exercise, or the library's when the plan has none. */
        cues: z.array(z.string()),
        restSeconds: z.int().min(0),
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
        reps: z.int().min(0),
        loadKg: z.number(),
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
