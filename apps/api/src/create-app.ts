import { sqlStateOf } from "@formfuel/db/orm";
import { swaggerUI } from "@hono/swagger-ui";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { routePath } from "hono/route";
import packageJson from "../package.json" with { type: "json" };
import { requireAuth } from "./auth/middleware";
import type { TokenVerifier } from "./auth/verify-token";
import { type ApiErrorCode, errorBody } from "./errors";
import type { Services } from "./services";
import { createRouter } from "./router";
import { assignmentRoutes } from "./routes/assignments";
import { scheduleRoutes } from "./routes/schedule";
import { exerciseRoutes } from "./routes/exercises";
import { foodRoutes } from "./routes/food";
import { availabilityRoutes } from "./routes/availability";
import { healthRoute } from "./routes/health";
import { inboxRoutes } from "./routes/inbox";
import { inviteRoutes } from "./routes/invites";
import { meRoutes } from "./routes/me";
import { coachPlanRoutes } from "./routes/coach-plan";
import { coachProfileRoutes } from "./routes/coach-profile";
import { historyRoutes } from "./routes/history";
import { noteRoutes } from "./routes/notes";
import { syncRoutes } from "./routes/sync";
import { workoutRoutes } from "./routes/workout";
import { relationshipRoutes } from "./routes/relationships";
import { nutritionRoutes } from "./routes/nutrition";
import { planRoutes } from "./routes/plans";

export interface AppOptions {
  /** Browser origins allowed to call the API (CORS). Anything else gets no CORS headers. */
  webOrigins: string[];
  /** Checks the access token of signed-in routes. */
  verifyToken: TokenVerifier;
  /** The API's areas, with their data (ADR 0005). */
  services: Services;
  /** The clock, so tests can move past an invite's expiry. */
  now?: () => Date;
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

/** Why a query failed: Postgres's code, or the network's (`ECONNREFUSED`) when it can't connect. */
function safeErrorCode(err: Error): string | undefined {
  const cause = err.cause;
  const network = cause instanceof Error && "code" in cause ? cause.code : undefined;
  return (
    sqlStateOf(err) ??
    // Only something shaped like a code: never a message, which can hold the host.
    (typeof network === "string" && /^[A-Z0-9_]{1,40}$/.test(network) ? network : undefined)
  );
}

export function createApp({
  webOrigins,
  verifyToken,
  services,
  now = () => new Date(),
}: AppOptions) {
  const app = createRouter();

  app.use("*", requestId());

  // Log the request id, method, route pattern, status and timing only. Never bodies, headers or
  // tokens, and not the concrete path: ids in it would tie a client to a route such as pain-flag
  // acknowledgement (data-privacy skill, PRD §20.3).
  app.use("*", async (c, next) => {
    const started = performance.now();
    await next();
    const ms = Math.round(performance.now() - started);
    console.info(
      JSON.stringify({
        requestId: c.get("requestId"),
        method: c.req.method,
        route: routePath(c, -1),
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
    const code = safeErrorCode(err);
    console.error(
      JSON.stringify({ requestId: c.get("requestId"), error: err.name, ...(code ? { code } : {}) }),
    );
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

  // Each signed-in route path needs its own requireAuth middleware; `/x/*` also matches `/x`.
  const signedIn = requireAuth(verifyToken, services.users);
  app.use("/me", signedIn);
  app.use("/me/coaches", signedIn);
  app.use("/me/coaches/*", signedIn);
  app.use("/me/training-with", signedIn);
  app.use("/me/coach-profile", signedIn);
  app.use("/me/coach-plan", signedIn);
  app.use("/me/stats", signedIn);
  app.use("/me/inbox", signedIn);
  app.use("/me/inbox/seen", signedIn);
  app.use("/me/replies", signedIn);
  app.use("/me/replies/*", signedIn);
  app.use("/me/gyms", signedIn);
  app.use("/me/gyms/*", signedIn);
  app.use("/invites", signedIn);
  app.use("/invites/accept", signedIn);
  app.use("/coach/clients/*", signedIn);
  app.use("/exercises/*", signedIn);
  app.use("/plans/*", signedIn);
  app.use("/clients/*", signedIn);
  app.use("/sync", signedIn);
  // Chain the typed routes so `AppType` carries them for the RPC client.
  return app
    .openapi(healthRoute, (c) => c.json({ status: "ok" as const, version: API_VERSION }, 200))
    .route("/", meRoutes(services, now))
    .route("/", assignmentRoutes(services.users, services.calendar))
    .route("/", scheduleRoutes(services.users, services.calendar, now))
    .route("/", planRoutes(services.plans, now))
    .route("/", availabilityRoutes(services.users, services.gyms))
    .route("/", exerciseRoutes(services.users, services.exercises))
    .route("/", nutritionRoutes(services.users, services.nutrition, services.clients))
    .route("/", workoutRoutes(services.workouts, now))
    .route("/", historyRoutes(services.users, services))
    .route("/", noteRoutes(services.users, services.notes, now))
    .route("/", syncRoutes(services))
    .route("/", foodRoutes(services.users, services.nutrition))
    .route("/", coachProfileRoutes(services.profiles))
    .route("/", coachPlanRoutes(services.relationships))
    .route("/", inboxRoutes(services.inbox, now))
    .route("/", inviteRoutes(services.relationships, services.profiles, now))
    .route(
      "/",
      relationshipRoutes(
        services.users,
        services.relationships,
        services.profiles,
        services.clients,
        now,
      ),
    );
}

export type AppType = ReturnType<typeof createApp>;
