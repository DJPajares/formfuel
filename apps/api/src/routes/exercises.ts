import {
  EQUIPMENT,
  EXERCISE_CATEGORIES,
  EXERCISE_LIMITS,
  MUSCLES,
  parseExerciseVideo,
  SET_TYPES,
} from "@formfuel/shared";
import { createRoute, z } from "@hono/zod-openapi";
import { requireCoach, requirePlanAuthority } from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { ExerciseInput, ExerciseService } from "../services/exercises";
import type { UserService } from "../services/users";

/** How many recently used exercises the exercise list returns for the picker. */
const RECENT_EXERCISES_MAX = 12;

export const ExerciseSummarySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    primaryMuscles: z.array(z.string()),
    secondaryMuscles: z.array(z.string()),
    equipment: z.string(),
    category: z.string(),
    imagePath: z.string().nullable(),
    videoUrl: z.string().nullable(),
    animationClip: z.string().nullable(),
    defaultCues: z.array(z.string()),
  })
  .openapi("ExerciseSummary");

/** An exercise in the Exercises list: `isCustom` marks the caller's own (PRD §7.1). */
export const ExerciseListItemSchema = ExerciseSummarySchema.extend({
  isCustom: z.boolean(),
}).openapi("ExerciseListItem");

const MuscleSchema = z.enum(MUSCLES);

/**
 * A coach's custom exercise (PRD §7.1). Muscles and equipment come from the shared taxonomy, and
 * a video link must be one the demo player can load (#25), so a bad link is refused, not stored.
 * Run it through `normalizeExerciseInput` before saving.
 */
export const ExerciseInputSchema = z
  .object({
    name: z.string().trim().min(1).max(EXERCISE_LIMITS.name),
    primaryMuscles: z.array(MuscleSchema).min(1).max(MUSCLES.length),
    secondaryMuscles: z.array(MuscleSchema).max(MUSCLES.length),
    equipment: z.enum(EQUIPMENT),
    category: z.enum(EXERCISE_CATEGORIES).default("strength"),
    defaultCues: z.array(z.string().trim().max(EXERCISE_LIMITS.cue)).max(EXERCISE_LIMITS.cues),
    videoUrl: z
      .string()
      .trim()
      .max(EXERCISE_LIMITS.videoUrl)
      .refine((url) => url === "" || parseExerciseVideo(url) !== null, {
        error: "Use a YouTube or Vimeo link, or an https link to an MP4 or WebM file.",
      })
      .nullable(),
  })
  .openapi("ExerciseInput");

/** Drops blank cues, stores an empty link as none, and lists each muscle once, primary first. */
function normalizeExerciseInput(input: z.infer<typeof ExerciseInputSchema>): ExerciseInput {
  const primaryMuscles = [...new Set(input.primaryMuscles)];
  const secondaryMuscles = [...new Set(input.secondaryMuscles)].filter(
    (m) => !primaryMuscles.includes(m),
  );
  return {
    name: input.name,
    primaryMuscles,
    secondaryMuscles,
    equipment: input.equipment,
    category: input.category,
    defaultCues: input.defaultCues.filter(Boolean),
    videoUrl: input.videoUrl || null,
  };
}

const ExerciseIdParamSchema = z.object({ id: z.uuid() });

const errorResponse = {
  description: "Not signed in, or the token is invalid or expired",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};

export const listExercisesRoute = createRoute({
  method: "get",
  path: "/exercises",
  tags: ["Exercises"],
  summary: "List exercises available to the signed-in user",
  description: "Returns global exercises and the caller's own custom exercises.",
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      q: z.string().trim().max(100).optional(),
      /** "1" to also list the caller's recently used exercises (the picker's Recent). */
      recent: z.enum(["1"]).optional(),
    }),
  },
  responses: {
    200: {
      description: "Available exercises",
      content: {
        "application/json": {
          schema: z.object({
            exercises: z.array(ExerciseListItemSchema),
            /** With `recent=1`: exercises in the caller's plans, most recent first. Else empty. */
            recentIds: z.array(z.uuid()),
          }),
        },
      },
    },
    401: errorResponse,
    422: { ...errorResponse, description: "The query is not valid" },
  },
});

const jsonBody = {
  required: true,
  content: { "application/json": { schema: ExerciseInputSchema } },
} as const;

export const createExerciseRoute = createRoute({
  method: "post",
  path: "/exercises",
  tags: ["Exercises"],
  summary: "Create a custom exercise",
  description: "The exercise belongs to the signed-in coach and only they see it in the library.",
  security: [{ bearerAuth: [] }],
  request: { body: jsonBody },
  responses: {
    201: {
      description: "The new exercise",
      content: { "application/json": { schema: ExerciseListItemSchema } },
    },
    401: errorResponse,
    403: { ...errorResponse, description: "Coach capability required" },
    422: { ...errorResponse, description: "The exercise is not valid" },
  },
});

export const updateExerciseRoute = createRoute({
  method: "put",
  path: "/exercises/{id}",
  tags: ["Exercises"],
  summary: "Edit a custom exercise",
  description: "Only the coach's own exercises can change. Library exercises are read-only.",
  security: [{ bearerAuth: [] }],
  request: { params: ExerciseIdParamSchema, body: jsonBody },
  responses: {
    200: {
      description: "The saved exercise",
      content: { "application/json": { schema: ExerciseListItemSchema } },
    },
    401: errorResponse,
    403: { ...errorResponse, description: "Coach capability required" },
    404: { ...errorResponse, description: "Not one of the coach's own exercises" },
    422: { ...errorResponse, description: "The exercise is not valid" },
  },
});

export const deleteExerciseRoute = createRoute({
  method: "delete",
  path: "/exercises/{id}",
  tags: ["Exercises"],
  summary: "Delete a custom exercise",
  description:
    "Refused with 409 while any plan or logged set uses it, so history never changes (PRD §5).",
  security: [{ bearerAuth: [] }],
  request: { params: ExerciseIdParamSchema },
  responses: {
    204: { description: "Exercise deleted" },
    401: errorResponse,
    403: { ...errorResponse, description: "Coach capability required" },
    404: { ...errorResponse, description: "Not one of the coach's own exercises" },
    409: { ...errorResponse, description: "A plan or logged set uses the exercise" },
    422: { ...errorResponse, description: "Invalid exercise id" },
  },
});

export const LastLoggedExerciseSchema = z
  .object({
    /** Null when the client has never logged this exercise. */
    last: z
      .object({
        localDate: z.iso.date(),
        sets: z.array(
          z.object({
            setType: z.enum(SET_TYPES),
            reps: z.number().int(),
            loadKg: z.number(),
            durationSeconds: z.number().int().nullable(),
          }),
        ),
      })
      .nullable(),
  })
  .openapi("LastLoggedExercise");

export const lastLoggedExerciseRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/exercises/{exerciseId}/last",
  tags: ["Exercises"],
  summary: "What the client logged for an exercise last time",
  description:
    "The sets of the client's last finished session that logged this exercise, so a coach " +
    "planning a session sees where the client is. The client's active coach, or the client in " +
    "solo mode.",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ clientId: z.uuid(), exerciseId: z.uuid() }) },
  responses: {
    200: {
      description: "The last time, or null",
      content: { "application/json": { schema: LastLoggedExerciseSchema } },
    },
    401: errorResponse,
    403: {
      ...errorResponse,
      description: "Not this coach's active client, and not yourself in solo mode",
    },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

/** Mounted by createApp, which signs the caller in first. */
export function exerciseRoutes(users: UserService, exercises: ExerciseService) {
  return createRouter()
    .openapi(listExercisesRoute, async (c) => {
      const { q, recent } = c.req.valid("query");
      const userId = c.get("user").id;
      const [list, recentIds] = await Promise.all([
        exercises.list(userId, q),
        recent ? exercises.recentIds(userId, RECENT_EXERCISES_MAX) : [],
      ]);
      return c.json({ exercises: list, recentIds }, 200);
    })
    .openapi(lastLoggedExerciseRoute, async (c) => {
      const { clientId, exerciseId } = c.req.valid("param");
      await requirePlanAuthority(users, c.get("user"), clientId);
      return c.json({ last: await exercises.lastLogged(clientId, exerciseId) }, 200);
    })
    .openapi(createExerciseRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const input = normalizeExerciseInput(c.req.valid("json"));
      return c.json(await exercises.create(user.id, input), 201);
    })
    .openapi(updateExerciseRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const { id } = c.req.valid("param");
      const input = normalizeExerciseInput(c.req.valid("json"));
      const exercise = await exercises.update(user.id, id, input);
      if (!exercise) return c.json(errorBody("not_found", "Exercise not found."), 404);
      return c.json(exercise, 200);
    })
    .openapi(deleteExerciseRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const result = await exercises.remove(user.id, c.req.valid("param").id);
      if (result === "notFound") return c.json(errorBody("not_found", "Exercise not found."), 404);
      if (result === "inUse") {
        return c.json(
          errorBody("exercise_in_use", "A plan or logged workout uses this exercise."),
          409,
        );
      }
      return c.body(null, 204);
    });
}
