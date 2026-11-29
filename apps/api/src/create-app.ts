import { OpenAPIHono } from "@hono/zod-openapi";
import { swaggerUI } from "@hono/swagger-ui";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import packageJson from "../package.json" with { type: "json" };
import { requireActiveCoachOf, requireClientAccess, requireCoach } from "./auth/access";
import { type AuthDeps, type AuthEnv, requireAuth } from "./auth/middleware";
import { type ApiErrorCode, errorBody } from "./errors";
import { listExercisesRoute } from "./routes/exercises";
import { healthRoute } from "./routes/health";
import { getMeRoute, updateMeRoute } from "./routes/me";
import {
  getNutritionTargetsRoute,
  listClientsRoute,
  setNutritionTargetsRoute,
} from "./routes/nutrition";
import {
  createPlanRoute,
  deletePlanRoute,
  getPlanRoute,
  listPlansRoute,
  savePlanRoute,
} from "./routes/plans";

export interface AppOptions {
  /** Browser origins allowed to call the API (CORS). Anything else gets no CORS headers. */
  webOrigins: string[];
  /** Token verification and data access for signed-in routes. */
  auth: AuthDeps;
}

const STATUS_CODES: Partial<Record<number, ApiErrorCode>> = {
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
};

export const API_VERSION = packageJson.version;

/** Parses the comma-separated `WEB_ORIGIN` env value. */
export function parseOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * Builds the CORS origin check. An entry may hold one `*` that matches a single DNS label part
 * (letters, digits, hyphens), for Vercel preview URLs such as
 * `https://formfuel-*-djpajares-projects.vercel.app`.
 */
export function originMatcher(webOrigins: string[]): (origin: string) => string | null {
  const exact = new Set(webOrigins.filter((o) => !o.includes("*")));
  const patterns = webOrigins
    .filter((o) => o.includes("*"))
    .map((o) => {
      const parts = o.split("*");
      if (parts.length > 2) throw new Error(`WEB_ORIGIN entry has more than one "*": ${o}`);
      const [head = "", tail = ""] = parts;
      return new RegExp(`^${escapeRegExp(head)}[a-z0-9-]+${escapeRegExp(tail)}$`);
    });
  return (origin) =>
    exact.has(origin) || patterns.some((pattern) => pattern.test(origin)) ? origin : null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function createApp({ webOrigins, auth }: AppOptions) {
  const app = new OpenAPIHono<AuthEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(errorBody("validation_error", "The request is not valid."), 422);
      }
    },
  });

  app.use("*", requestId());

  // Log ids, method, path, status and timing only. Never bodies, headers or tokens (data-privacy skill).
  app.use("*", async (c, next) => {
    const started = performance.now();
    await next();
    const ms = Math.round(performance.now() - started);
    console.info(
      JSON.stringify({
        requestId: c.get("requestId"),
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        ms,
      }),
    );
  });

  app.use("*", cors({ origin: originMatcher(webOrigins), maxAge: 600 }));

  app.notFound((c) => c.json(errorBody("not_found", "Not found."), 404));

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      // Keep headers the exception carries (for example WWW-Authenticate on a 401).
      // Drop the body headers so the JSON error keeps its own content type and length.
      const headers = err.res ? Object.fromEntries(err.res.headers) : undefined;
      delete headers?.["content-type"];
      delete headers?.["content-length"];
      const code = STATUS_CODES[err.status] ?? "http_error";
      return c.json(errorBody(code, err.message || "Request failed."), err.status, headers);
    }
    console.error(JSON.stringify({ requestId: c.get("requestId"), error: err.name }));
    return c.json(errorBody("internal_error", "Something went wrong."), 500);
  });

  app.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
    type: "http",
    scheme: "bearer",
    description: "A Supabase Auth access token.",
  });
  app.doc31("/openapi.json", {
    openapi: "3.1.0",
    info: { title: "FormFuel API", version: API_VERSION },
  });
  app.get("/docs", swaggerUI({ url: "/openapi.json" }));

  // Each signed-in route path needs its own requireAuth middleware.
  const authMiddleware = requireAuth(auth);
  app.use("/me", authMiddleware);
  app.use("/exercises", authMiddleware);
  app.use("/plans", authMiddleware);
  app.use("/plans/*", authMiddleware);
  app.use("/clients", authMiddleware);
  app.use("/clients/*", authMiddleware);

  const meBody = async (user: AuthEnv["Variables"]["user"]) => ({
    ...user,
    hasActiveCoach: await auth.store.hasActiveCoach(user.id),
  });

  // Chain the typed routes so `AppType` carries them for the RPC client.
  return app
    .openapi(healthRoute, (c) => c.json({ status: "ok" as const, version: API_VERSION }, 200))
    .openapi(getMeRoute, async (c) => c.json(await meBody(c.get("user")), 200))
    .openapi(updateMeRoute, async (c) => {
      const user = await auth.store.updateUser(c.get("user").id, c.req.valid("json"));
      return c.json(await meBody(user), 200);
    })
    .openapi(listExercisesRoute, async (c) => {
      const { q } = c.req.valid("query");
      const exercises = await auth.store.listExercises(c.get("user").id, q);
      return c.json({ exercises }, 200);
    })
    .openapi(listPlansRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const plans = await auth.store.listPlans(user.id);
      return c.json({ plans }, 200);
    })
    .openapi(createPlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const plan = await auth.store.createPlan(user.id, c.req.valid("json"));
      return c.json(plan, 201);
    })
    .openapi(getPlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const { id } = c.req.valid("param");
      const plan = await auth.store.getPlan(user.id, id);
      if (!plan) return c.json(errorBody("not_found", "Plan not found."), 404);
      return c.json(plan, 200);
    })
    .openapi(savePlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const { id } = c.req.valid("param");
      const result = await auth.store.savePlan(user.id, id, c.req.valid("json"));
      if (result.kind === "notFound") return c.json(errorBody("not_found", "Plan not found."), 404);
      if (result.kind === "invalidExercise") {
        return c.json(errorBody("validation_error", "One or more exercises are not valid."), 422);
      }
      return c.json(result.plan, 200);
    })
    .openapi(deletePlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const { id } = c.req.valid("param");
      const deleted = await auth.store.deletePlan(user.id, id);
      if (!deleted) return c.json(errorBody("not_found", "Plan not found."), 404);
      return c.body(null, 204);
    })
    .openapi(listClientsRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const clients = await auth.store.listActiveClients(user.id);
      return c.json({ clients }, 200);
    })
    .openapi(getNutritionTargetsRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      const { date } = c.req.valid("query");
      await requireClientAccess(auth.store, user, clientId);
      const targets = await auth.store.getNutritionTargets(clientId, date);
      return c.json(targets, 200);
    })
    .openapi(setNutritionTargetsRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requireActiveCoachOf(auth.store, user, clientId);
      const targets = await auth.store.setNutritionTargets(clientId, user.id, c.req.valid("json"));
      return c.json(targets, 200);
    });
}

export type AppType = ReturnType<typeof createApp>;
