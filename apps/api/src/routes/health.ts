import { createRoute, z } from "@hono/zod-openapi";

export const HealthSchema = z
  .object({
    status: z.literal("ok"),
    version: z.string(),
  })
  .openapi("Health");

export const healthRoute = createRoute({
  method: "get",
  path: "/health",
  tags: ["System"],
  summary: "Check that the API is up",
  responses: {
    200: {
      description: "The API is up",
      content: { "application/json": { schema: HealthSchema } },
    },
  },
});
