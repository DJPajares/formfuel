import { createRoute, z } from "@hono/zod-openapi";

export const ExerciseSummarySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    primaryMuscles: z.array(z.string()),
    secondaryMuscles: z.array(z.string()),
    equipment: z.string(),
    imagePath: z.string().nullable(),
    videoUrl: z.string().nullable(),
    defaultCues: z.array(z.string()),
  })
  .openapi("ExerciseSummary");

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
    }),
  },
  responses: {
    200: {
      description: "Available exercises",
      content: {
        "application/json": {
          schema: z.object({ exercises: z.array(ExerciseSummarySchema) }),
        },
      },
    },
    401: errorResponse,
    422: { ...errorResponse, description: "The query is not valid" },
  },
});
