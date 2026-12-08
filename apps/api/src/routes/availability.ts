import { createRoute, z } from "@hono/zod-openapi";

// "Available at" (2026-12-08): where a client can do each exercise. The client writes it through
// POST /sync (kind exerciseAvailability); they and their active coach read it here.

const errorResponse = {
  description: "Error",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};

const ClientIdParamSchema = z.object({ clientId: z.uuid() });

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
        'Each exercise in the client\'s plans or logged history, and any other with an "Available at", by name. text is null when never set, empty when cleared.',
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
