import { createRoute, z } from "@hono/zod-openapi";
import { AVAILABILITY_LIMITS, FOOD_LIMITS } from "@formfuel/shared";
import { LoggedSetSchema, WorkoutNoteSchema, WorkoutSessionSchema } from "./workout";

// Food logging (PRD §12) and the offline sync endpoint (PRD §20.1). The device writes locally
// first and sends its changes here in batches; the reads let a device fill its local store.

const errorResponse = {
  description: "Error",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};

const macros = {
  kcal: z.int().min(0).max(FOOD_LIMITS.kcalMax),
  proteinG: z.number().min(0).max(FOOD_LIMITS.gramsMax),
  carbsG: z.number().min(0).max(FOOD_LIMITS.gramsMax),
  fatG: z.number().min(0).max(FOOD_LIMITS.gramsMax),
};

const syncFields = {
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
  deletedAt: z.iso.datetime({ offset: true }).nullable(),
};

export const FoodEntrySchema = z
  .object({
    ...syncFields,
    localDate: z.iso.date(),
    name: z.string().trim().max(FOOD_LIMITS.nameMaxLength).nullable(),
    ...macros,
  })
  .openapi("FoodEntry");

export const FavoriteMealSchema = z
  .object({
    ...syncFields,
    name: z.string().trim().min(1).max(FOOD_LIMITS.nameMaxLength),
    ...macros,
  })
  .openapi("FavoriteMeal");

/**
 * A client's "Available at" for one exercise. `id` is the exercise's id: there is one per client
 * and exercise. Empty `text` clears it.
 */
export const ExerciseAvailabilitySyncSchema = z
  .object({
    id: z.uuid(),
    text: z.string().trim().max(AVAILABILITY_LIMITS.textMaxLength),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .openapi("ExerciseAvailabilitySync");

/** One record a device changed. */
const SyncRecordSchema = z.discriminatedUnion("kind", [
  FoodEntrySchema.extend({ kind: z.literal("foodEntry") }).strict(),
  FavoriteMealSchema.extend({ kind: z.literal("favoriteMeal") }).strict(),
  WorkoutSessionSchema.extend({ kind: z.literal("workoutSession") }).strict(),
  WorkoutNoteSchema.extend({ kind: z.literal("note") })
    .strict()
    .refine((value) => (value.subject === "loggedExercise") === (value.subjectPosition !== null), {
      error: "subjectPosition is set for loggedExercise notes only",
    }),
  ExerciseAvailabilitySyncSchema.extend({ kind: z.literal("exerciseAvailability") }).strict(),
  LoggedSetSchema.extend({ kind: z.literal("loggedSet") })
    .strict()
    .refine(
      (value) =>
        value.prescribedRepMin === null ||
        value.prescribedRepMax === null ||
        value.prescribedRepMax >= value.prescribedRepMin,
      { error: "prescribedRepMax must be greater than or equal to prescribedRepMin" },
    ),
]);

export const SYNC_KINDS = [
  "foodEntry",
  "favoriteMeal",
  "workoutSession",
  "loggedSet",
  "note",
  "exerciseAvailability",
] as const;

export const SYNC_BATCH_MAX = 100;

export const SyncBatchSchema = z
  .object({ records: z.array(SyncRecordSchema).min(1).max(SYNC_BATCH_MAX) })
  .strict()
  .openapi("SyncBatch");

/**
 * `applied`: stored. `stale`: the server already has this change or a newer one (a replay is
 * `stale`). `forbidden`: the id belongs to someone else, or the record points at something that
 * doesn't exist (an unknown exercise); the device should drop it. `retry`: a set or note whose session
 * hasn't arrived yet; the device keeps it and sends it again.
 */
export const SyncResultSchema = z
  .object({
    results: z.array(
      z.object({
        kind: z.enum(SYNC_KINDS),
        id: z.uuid(),
        status: z.enum(["applied", "stale", "forbidden", "retry"]),
      }),
    ),
  })
  .openapi("SyncResult");

/** How many days one read of food entries may span. */
export const FOOD_RANGE_MAX_DAYS = 31;

const ClientIdParamSchema = z.object({ clientId: z.uuid() });

export const listFoodEntriesRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/entries",
  tags: ["Nutrition"],
  summary: "List a client's food entries between two local dates, inclusive",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    query: z.object({ from: z.iso.date(), to: z.iso.date() }),
  },
  responses: {
    200: {
      description: "Food entries that are not deleted, oldest first",
      content: {
        "application/json": { schema: z.object({ entries: z.array(FoodEntrySchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Not allowed to view this client's food log" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const listFavoriteMealsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/favorites",
  tags: ["Nutrition"],
  summary: "List a client's favorite meals",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema },
  responses: {
    200: {
      description: "Favorite meals that are not deleted, by name",
      content: {
        "application/json": { schema: z.object({ favorites: z.array(FavoriteMealSchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Only the client may view their favorite meals" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const ExerciseAvailabilitySchema = z
  .object({
    exerciseId: z.uuid(),
    name: z.string(),
    primaryMuscles: z.array(z.string()),
    text: z.string().nullable(),
    updatedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .openapi("ExerciseAvailability");

export const listExerciseAvailabilityRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/exercise-availability",
  tags: ["Exercises"],
  summary: 'List where a client can do each exercise in their plans and history ("Available at")',
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema },
  responses: {
    200: {
      description:
        'Each exercise in the client\'s plans or logged history, and any other with an "Available at", by name. text is null when never set.',
      content: {
        "application/json": {
          schema: z.object({ exercises: z.array(ExerciseAvailabilitySchema) }),
        },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Only the client and their active coach may view it" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const syncRoute = createRoute({
  method: "post",
  path: "/sync",
  tags: ["Sync"],
  summary: "Apply a batch of the signed-in user's offline changes (idempotent)",
  description:
    "Each record is upserted by its client-generated id. The latest updatedAt wins, and replaying a batch changes nothing. Sessions are applied before sets and notes in a batch.",
  security: [{ bearerAuth: [] }],
  request: {
    body: { required: true, content: { "application/json": { schema: SyncBatchSchema } } },
  },
  responses: {
    200: {
      description: "Per-record outcome, in request order",
      content: { "application/json": { schema: SyncResultSchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});
