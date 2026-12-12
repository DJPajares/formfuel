import { GYM_LIMITS, normalizeGymName } from "@formfuel/shared";
import { createRoute, z } from "@hono/zod-openapi";

// Exercise availability by gym (2026-12-12). A person names their gyms here (Settings › Where you
// train); each exercise's gyms are written through POST /sync (kind exerciseAvailability). The
// client and their active coach read both.

const errorResponse = {
  description: "Error",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};
const error = (description: string) => ({ ...errorResponse, description });

const ClientIdParamSchema = z.object({ clientId: z.uuid() });
const GymIdParamSchema = z.object({ gymId: z.uuid() });

export const GymSchema = z.object({ id: z.uuid(), name: z.string() }).openapi("Gym");

// The name is put on one line and capped before it's checked, as it is stored.
const GymBodySchema = z
  .object({
    name: z.preprocess(
      (value) => (typeof value === "string" ? normalizeGymName(value) : value),
      z.string().min(1).max(GYM_LIMITS.nameMaxLength),
    ),
  })
  .openapi("GymUpdate");

export const ExerciseAvailabilitySchema = z
  .object({
    exerciseId: z.uuid(),
    name: z.string(),
    primaryMuscles: z.array(z.string()),
    gymIds: z.array(z.uuid()),
    notGymIds: z.array(z.uuid()),
    updatedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .openapi("ExerciseAvailability");

export const listExerciseAvailabilityRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/exercise-availability",
  tags: ["Exercises"],
  summary: "List a client's gyms and which of them have each exercise in their plans and history",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema },
  responses: {
    200: {
      description:
        "The client's gyms, oldest first, and each exercise in their plans or logged history plus any other with availability recorded, by name. Gym ids are only those of gyms that still exist; updatedAt is null when never set.",
      content: {
        "application/json": {
          schema: z.object({
            gyms: z.array(GymSchema),
            exercises: z.array(ExerciseAvailabilitySchema),
          }),
        },
      },
    },
    401: error("Not signed in"),
    403: error("Only the client and their active coach may view it"),
    422: error("The request is not valid"),
  },
});

export const createGymRoute = createRoute({
  method: "post",
  path: "/me/gyms",
  tags: ["Account"],
  summary: "Add one of the signed-in user's gyms",
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, content: { "application/json": { schema: GymBodySchema } } } },
  responses: {
    201: { description: "The new gym", content: { "application/json": { schema: GymSchema } } },
    401: error("Not signed in"),
    409: error(`Already ${GYM_LIMITS.maxPerUser} gyms, or one with this name`),
    422: error("The request is not valid"),
  },
});

export const renameGymRoute = createRoute({
  method: "patch",
  path: "/me/gyms/{gymId}",
  tags: ["Account"],
  summary: "Rename one of the signed-in user's gyms",
  security: [{ bearerAuth: [] }],
  request: {
    params: GymIdParamSchema,
    body: { required: true, content: { "application/json": { schema: GymBodySchema } } },
  },
  responses: {
    200: { description: "The renamed gym", content: { "application/json": { schema: GymSchema } } },
    401: error("Not signed in"),
    404: error("No such gym of the caller's"),
    409: error("Another of the caller's gyms has this name"),
    422: error("The request is not valid"),
  },
});

export const deleteGymRoute = createRoute({
  method: "delete",
  path: "/me/gyms/{gymId}",
  tags: ["Account"],
  summary: "Remove one of the signed-in user's gyms",
  description: "Exercises stop listing it. Logged workouts don't change.",
  security: [{ bearerAuth: [] }],
  request: { params: GymIdParamSchema },
  responses: {
    204: { description: "Removed" },
    401: error("Not signed in"),
    404: error("No such gym of the caller's"),
    422: error("The request is not valid"),
  },
});
