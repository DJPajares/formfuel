import { OpenAPIHono } from "@hono/zod-openapi";
import type { AuthEnv } from "./auth/middleware";
import { errorBody } from "./errors";

/** A router for one area's routes, with the API's shape for a request that isn't valid. */
export const createRouter = () =>
  new OpenAPIHono<AuthEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(errorBody("validation_error", "The request is not valid."), 422);
      }
    },
  });
