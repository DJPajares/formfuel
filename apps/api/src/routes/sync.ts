import { GYM_LIMITS } from "@formfuel/shared";
import { createRoute, z } from "@hono/zod-openapi";
import { planOwner } from "../auth/access";
import { createRouter } from "../router";
import type { Services } from "../services";
import type { SyncStatus } from "../services/last-write-wins";
import {
  FavoriteMealSchema,
  FoodEntrySchema,
  FuelMenuItemSchema,
  NutritionCheckInSchema,
} from "./food";
import { WorkoutNoteSchema } from "./notes";
import { errorResponse, LoggedSetSchema, WorkoutSessionSchema } from "./workout";

// The offline sync endpoint (PRD §20.1). A device writes locally first and sends its changes here
// in batches.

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
  FuelMenuItemSchema.extend({ kind: z.literal("fuelMenuItem") }).strict(),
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
  "fuelMenuItem",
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
    401: errorResponse("Not signed in"),
    422: errorResponse("The request is not valid"),
  },
});

/** Mounted by createApp, which signs the caller in first. */
export function syncRoutes(
  services: Pick<Services, "gyms" | "notes" | "nutrition" | "users" | "workouts">,
) {
  return createRouter().openapi(syncRoute, async (c) => {
    // Every record belongs to the caller: the client id comes from the token, never the body.
    const user = c.get("user");
    const clientId = user.id;
    const { records } = c.req.valid("json");
    // Sessions go first, so a set or note and its new session can arrive in the same batch.
    const order = records
      .map((_, index) => index)
      .toSorted(
        (a, b) =>
          Number(records[b]!.kind === "workoutSession") -
          Number(records[a]!.kind === "workoutSession"),
      );
    const statuses: SyncStatus[] = [];
    // The caller's gyms and active coach scope, read once per batch if needed.
    let gymIds: Set<string> | undefined;
    let fuelCoachId: string | undefined;
    for (const index of order) {
      const { kind, ...record } = records[index]!;
      let status: SyncStatus;
      if (kind === "foodEntry") {
        const entry = record as Extract<(typeof records)[number], { kind: "foodEntry" }>;
        status = await services.nutrition.syncEntry(clientId, {
          ...entry,
          name: entry.name || null,
        });
      } else if (kind === "nutritionCheckIn") {
        status = await services.nutrition.syncCheckIn(
          clientId,
          record as Extract<(typeof records)[number], { kind: "nutritionCheckIn" }>,
        );
      } else if (kind === "favoriteMeal") {
        status = await services.nutrition.syncFavorite(
          clientId,
          record as Extract<(typeof records)[number], { kind: "favoriteMeal" }>,
        );
      } else if (kind === "fuelMenuItem") {
        fuelCoachId ??= (await planOwner(services.users, user, clientId)) ?? clientId;
        status = await services.nutrition.syncFuelMenuItem(
          clientId,
          fuelCoachId,
          record as Extract<(typeof records)[number], { kind: "fuelMenuItem" }>,
        );
      } else if (kind === "workoutSession") {
        status = await services.workouts.syncSession(
          clientId,
          record as Extract<(typeof records)[number], { kind: "workoutSession" }>,
        );
      } else if (kind === "exerciseAvailability") {
        const {
          id,
          gymIds: yes,
          notGymIds: no,
          updatedAt,
        } = record as Extract<(typeof records)[number], { kind: "exerciseAvailability" }>;
        // Its result's id is the exercise id; the device maps it back to its outbox item. A
        // build from before gyms sends free text and no gym lists: nothing to store, so the
        // device drops it.
        status =
          yes === undefined || no === undefined
            ? "stale"
            : await services.gyms.syncAvailability(
                clientId,
                { exerciseId: id, gymIds: yes, notGymIds: no, updatedAt },
                (gymIds ??= await services.gyms.listIds(clientId)),
              );
      } else if (kind === "note") {
        status = await services.notes.sync(
          clientId,
          record as Extract<(typeof records)[number], { kind: "note" }>,
        );
      } else {
        status = await services.workouts.syncSet(
          clientId,
          record as Extract<(typeof records)[number], { kind: "loggedSet" }>,
        );
      }
      statuses[index] = status;
    }
    const results = records.map((record, index) => ({
      kind: record.kind,
      id: record.id,
      status: statuses[index]!,
    }));
    return c.json({ results }, 200);
  });
}
