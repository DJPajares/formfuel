import { addDays, CHECK_IN_RESULTS, FOOD_LIMITS, GYM_LIMITS } from "@formfuel/shared";
import { createRoute, z } from "@hono/zod-openapi";
import { requireClientAccess, requireSelf } from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { NutritionService } from "../services/nutrition";
import type { Store } from "../store";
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

/** A day's check-in at the check-in level (PRD §12.3). */
export const NutritionCheckInSchema = z
  .object({
    ...syncFields,
    localDate: z.iso.date(),
    result: z.enum(CHECK_IN_RESULTS).nullable(),
    proteinHit: z.boolean().nullable(),
  })
  .openapi("NutritionCheckIn");

/**
 * Where a client can do one exercise, by gym. `id` is the exercise's id: there is one per client
 * and exercise. Both lists empty = not set. `text` is what builds before 2026-12-12 sent (a
 * free-text "Available at"); such a record has no gym lists and is answered `stale`.
 */
export const ExerciseAvailabilitySyncSchema = z
  .object({
    id: z.uuid(),
    gymIds: z.array(z.uuid()).max(GYM_LIMITS.maxPerUser).optional(),
    notGymIds: z.array(z.uuid()).max(GYM_LIMITS.maxPerUser).optional(),
    text: z.string().max(1000).optional(),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .openapi("ExerciseAvailabilitySync");

/** One record a device changed. */
const SyncRecordSchema = z.discriminatedUnion("kind", [
  FoodEntrySchema.extend({ kind: z.literal("foodEntry") }).strict(),
  FavoriteMealSchema.extend({ kind: z.literal("favoriteMeal") }).strict(),
  NutritionCheckInSchema.extend({ kind: z.literal("nutritionCheckIn") }).strict(),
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
  "nutritionCheckIn",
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
const FOOD_RANGE_MAX_DAYS = 31;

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

/** How far back "usual" meal suggestions look, in days, and how many entries they read at most. */
const RECENT_FOOD_DAYS = 28;
const RECENT_FOOD_MAX = 400;

export const RecentFoodSchema = z
  .object({
    name: z.string(),
    localDate: z.iso.date(),
    loggedAt: z.iso.datetime({ offset: true }),
    ...macros,
  })
  .openapi("RecentFood");

export const listRecentFoodRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/recent",
  tags: ["Nutrition"],
  summary: "The client's own named food entries from the last four weeks, for usual meals",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema, query: z.object({ to: z.iso.date() }) },
  responses: {
    200: {
      description: "Named entries that are not deleted, newest first",
      content: {
        "application/json": { schema: z.object({ entries: z.array(RecentFoodSchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Only the client may read this" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const listCheckInsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/check-ins",
  tags: ["Nutrition"],
  summary: "A client's daily check-ins between two local dates, inclusive",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    query: z.object({ from: z.iso.date(), to: z.iso.date() }),
  },
  responses: {
    200: {
      description: "The latest check-in for each date, by date",
      content: {
        "application/json": { schema: z.object({ checkIns: z.array(NutritionCheckInSchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Not allowed to view this client's check-ins" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

const rangeFits = ({ from, to }: { from: string; to: string }) => {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  return days >= 1 && days <= FOOD_RANGE_MAX_DAYS;
};
const badRange = errorBody(
  "validation_error",
  `Pick a range of 1 to ${FOOD_RANGE_MAX_DAYS} days, with from on or before to.`,
);

/**
 * The food log's reads; its writes come through POST /sync. Mounted by createApp, which signs the
 * caller in first.
 */
export function foodRoutes(store: Store, nutrition: NutritionService) {
  return createRouter()
    .openapi(listRecentFoodRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      // Only for the client's own suggestions; a coach reads the log itself.
      requireSelf(c.get("user"), clientId);
      const { to } = c.req.valid("query");
      const from = addDays(to, -(RECENT_FOOD_DAYS - 1));
      return c.json(
        { entries: await nutrition.listRecent(clientId, from, to, RECENT_FOOD_MAX) },
        200,
      );
    })
    .openapi(listCheckInsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      const range = c.req.valid("query");
      await requireClientAccess(store, c.get("user"), clientId);
      if (!rangeFits(range)) return c.json(badRange, 422);
      return c.json(
        { checkIns: await nutrition.listCheckIns(clientId, range.from, range.to) },
        200,
      );
    })
    .openapi(listFoodEntriesRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      const range = c.req.valid("query");
      await requireClientAccess(store, c.get("user"), clientId);
      if (!rangeFits(range)) return c.json(badRange, 422);
      return c.json({ entries: await nutrition.listEntries(clientId, range.from, range.to) }, 200);
    })
    .openapi(listFavoriteMealsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      requireSelf(c.get("user"), clientId);
      return c.json({ favorites: await nutrition.listFavorites(clientId) }, 200);
    });
}
