import { Prisma } from "@formfuel/db";
import { sqlStateOf } from "@formfuel/db/orm";
import { swaggerUI } from "@hono/swagger-ui";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { routePath } from "hono/route";
import packageJson from "../package.json" with { type: "json" };
import { type AuthDeps, type AuthEnv, requireAuth } from "./auth/middleware";
import { type ApiErrorCode, errorBody } from "./errors";
import type { Services } from "./services";
import { scheduledRef } from "./services/calendar";
import { scheduledWeek, weeklyStreak, weekOf } from "@formfuel/shared";

import { createRouter } from "./router";
import { assignmentRoutes } from "./routes/assignments";
import { scheduleRoutes } from "./routes/schedule";
import { exerciseRoutes } from "./routes/exercises";
import { foodRoutes } from "./routes/food";
import { availabilityRoutes } from "./routes/availability";
import { healthRoute } from "./routes/health";
import { inboxRoutes } from "./routes/inbox";
import { inviteRoutes } from "./routes/invites";
import { deleteMeRoute, getMeRoute, getMeStatsRoute, updateMeRoute } from "./routes/me";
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
  /** Token verification and data access for signed-in routes. */
  auth: AuthDeps;
  /** The areas that have moved out of `auth.store` (ADR 0005). */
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

function safeErrorCode(err: unknown): string | undefined {
  if (err instanceof Prisma.PrismaClientKnownRequestError) return err.code;
  if (err instanceof Prisma.PrismaClientInitializationError) return err.errorCode;
  return sqlStateOf(err);
}

export function createApp({ webOrigins, auth, services, now = () => new Date() }: AppOptions) {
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
  const signedIn = requireAuth(auth);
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
  const { store } = auth;
  const meBody = async (user: AuthEnv["Variables"]["user"]) => {
    const [hasActiveCoach, trainingWith] = await Promise.all([
      auth.store.hasActiveCoach(user.id),
      auth.store.trainingWith(user.id),
    ]);
    return { ...user, hasActiveCoach, trainingWith };
  };

  // Chain the typed routes so `AppType` carries them for the RPC client.
  return app
    .openapi(healthRoute, (c) => c.json({ status: "ok" as const, version: API_VERSION }, 200))
    .openapi(getMeRoute, async (c) => c.json(await meBody(c.get("user")), 200))
    .openapi(updateMeRoute, async (c) => {
      const input = c.req.valid("json");
      // Solo mode builds plans with the coach tools, so it brings the coach capability.
      const user = await auth.store.updateUser(c.get("user").id, {
        ...input,
        ...(input.selfCoached && { isCoach: true as const }),
      });
      return c.json(await meBody(user), 200);
    })
    .openapi(deleteMeRoute, async (c) => {
      // Only ever the caller: no id in the request (PRD §3.6).
      await store.deleteUser(c.get("user").id, now());
      return c.body(null, 204);
    })
    .openapi(getMeStatsRoute, async (c) => {
      // Only the caller's own counts: no ids in the request, so nobody else's data can be asked for.
      const user = c.get("user");
      const today = c.req.valid("query").date;
      const hasCoach = await store.hasActiveCoach(user.id);
      const { start, end } = weekOf(today);
      const clientStats = async () => {
        const owner = await store.trainingWith(user.id);
        const [finished, calendarId, targetChanges] = await Promise.all([
          services.history.finishedDates(user.id),
          services.calendar.idOf(user.id, owner),
          services.history.targetChanges(user.id, owner),
        ]);
        const counts = {
          workouts: finished.length,
          thisMonth: finished.filter((date) => date >= `${today.slice(0, 8)}01`).length,
          streak: weeklyStreak({ today, sessionDates: finished, targetChanges }),
        };
        // With a plan, the week counts the scheduled workouts, as on Today (PRD §8.3).
        if (calendarId) {
          const scheduled = await services.calendar.list(calendarId, { from: start, to: end });
          const week = scheduledWeek({ today, entries: scheduled.map(scheduledRef) });
          return {
            ...counts,
            week: { completed: week.completed, target: week.target || null },
          };
        }
        // Without a plan, workouts still count, against no target.
        const completed = finished.filter((date) => date >= start && date <= end).length;
        return { ...counts, week: { completed, target: null } };
      };
      const [client, coach] = await Promise.all([
        hasCoach || user.selfCoached ? clientStats() : null,
        user.isCoach ? services.clients.counts(user.id, start, end) : null,
      ]);
      return c.json({ client, coach }, 200);
    })
    .route("/", assignmentRoutes(store, services.calendar))
    .route("/", scheduleRoutes(store, services.calendar, now))
    .route("/", planRoutes(services.plans, now))
    .route("/", availabilityRoutes(store, services.gyms))
    .route("/", exerciseRoutes(store, services.exercises))
    .route("/", nutritionRoutes(store, services.nutrition, services.clients))
    .route("/", workoutRoutes(services.workouts, now))
    .route("/", historyRoutes(store, services))
    .route("/", noteRoutes(store, services.notes, now))
    .route("/", syncRoutes(services))
    .route("/", foodRoutes(store, services.nutrition))
    .route("/", coachProfileRoutes(services.profiles))
    .route("/", coachPlanRoutes(services.relationships))
    .route("/", inboxRoutes(services.inbox, now))
    .route("/", inviteRoutes(services.relationships, services.profiles, now))
    .route(
      "/",
      relationshipRoutes(store, services.relationships, services.profiles, services.clients, now),
    );
}

export type AppType = ReturnType<typeof createApp>;
