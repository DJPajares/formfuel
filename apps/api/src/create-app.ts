import { Prisma } from "@formfuel/db";
import { OpenAPIHono } from "@hono/zod-openapi";
import { swaggerUI } from "@hono/swagger-ui";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { routePath } from "hono/route";
import packageJson from "../package.json" with { type: "json" };
import {
  requireActiveCoachOf,
  requireClientAccess,
  plansOwnTraining,
  requirePlanAuthority,
  requireCoach,
  requireSelf,
} from "./auth/access";
import { getInboxRoute, INBOX_DAYS, INBOX_LIMIT, markInboxSeenRoute } from "./routes/inbox";
import { type AuthDeps, type AuthEnv, requireAuth } from "./auth/middleware";
import { type ApiErrorCode, errorBody } from "./errors";
import type { NoteReplyRecord, SessionDetailRecord, SyncStatus } from "./store";
import {
  addDays,
  blockFits,
  canTrainWith,
  canInvite,
  inviteExpiresAt,
  isScheduledLive,
  SCHEDULE_RANGE_MAX_DAYS,
  scheduledStatus,
  repeatRange,
  scheduledWeek,
  sortScheduled,
  isInviteOpen,
  GYM_LIMITS,
  normalizeSupersetGroups,
  type PersonalRecord,
  personalRecordsBySession,
  programTimeline,
  readinessAverages,
  sessionVolumeKg,
  targetChangeDate,
  weeklyProgress,
  weekOf,
  planTrainingWeekdays,
  consistencyWeeks,
  exerciseProgressSummary,
  weeklyMuscleSets,
  weeklyStreak,
  OPEN_WORKOUT_DAYS,
} from "@formfuel/shared";

import { hashInviteToken, newInviteToken } from "./invite-token";
import { assignmentOverview, scheduledRef, toScheduledDto } from "./assignment-overview";
import { assignPlanRoute, getAssignmentRoute } from "./routes/assignments";
import {
  addBlockRoute,
  getProgramRoute,
  removeBlockRoute,
  setTrainingDaysRoute,
  updateBlockRoute,
} from "./routes/program";
import {
  addScheduledRoute,
  getScheduleRoute,
  moveScheduledRoute,
  removeScheduledRoute,
  addToCalendarRoute,
  getCalendarWorkoutsRoute,
  getSessionRoute,
  saveSessionRoute,
} from "./routes/schedule";
import {
  createExerciseRoute,
  deleteExerciseRoute,
  lastLoggedExerciseRoute,
  listExercisesRoute,
  normalizeExerciseInput,
  updateExerciseRoute,
} from "./routes/exercises";
import {
  FOOD_RANGE_MAX_DAYS,
  listCheckInsRoute,
  listFavoriteMealsRoute,
  listFoodEntriesRoute,
  listRecentFoodRoute,
  RECENT_FOOD_DAYS,
  RECENT_FOOD_MAX,
  syncRoute,
} from "./routes/food";
import {
  createGymRoute,
  deleteGymRoute,
  listExerciseAvailabilityRoute,
  renameGymRoute,
} from "./routes/availability";
import { healthRoute } from "./routes/health";
import { acceptInviteRoute, createInviteRoute, lookupInviteRoute } from "./routes/invites";
import { deleteMeRoute, getMeRoute, getMeStatsRoute, updateMeRoute } from "./routes/me";
import { getCoachPlanRoute } from "./routes/coach-plan";
import { getCoachProfileRoute, saveCoachProfileRoute } from "./routes/coach-profile";
import {
  acknowledgePainFlagRoute,
  getClientProgressRoute,
  getWorkoutDayRoute,
  listOpenWorkoutsRoute,
  listPainFlagsRoute,
  getWeeklyDigestRoute,
  getSessionDetailRoute,
  listSessionHistoryRoute,
  listUnseenRepliesRoute,
  markReplySeenRoute,
  removeReplyRoute,
  replyToNoteRoute,
  UNSEEN_REPLY_DAYS,
  SESSION_HISTORY_MAX,
} from "./routes/workout";
import {
  endClientRoute,
  endMyCoachRoute,
  listClientActivityRoute,
  listCoachClientsRoute,
  listMyCoachesRoute,
  setTrainingWithRoute,
} from "./routes/relationships";
import {
  addMealPickRoute,
  deleteMealPickRoute,
  getNutritionTargetsRoute,
  listClientsRoute,
  MEAL_PICKS_MAX,
  setNutritionLevelRoute,
  setNutritionTargetsRoute,
} from "./routes/nutrition";
import {
  copyPlanRoute,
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
  /** The clock, so tests can move past an invite's expiry. */
  now?: () => Date;
}

const STATUS_CODES: Partial<Record<number, ApiErrorCode>> = {
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
};

export const API_VERSION = packageJson.version;

/** How many recently used exercises the exercise list returns for the picker. */
const RECENT_EXERCISES_MAX = 12;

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
  return undefined;
}

const replyDto = (reply: NoteReplyRecord) => ({
  ...reply,
  createdAt: reply.createdAt.toISOString(),
});

/** A past workout as the API sends it, without when it was finished. */
const sessionDto = (
  { completedAt: _completedAt, ...row }: SessionDetailRecord,
  prs: PersonalRecord[],
) => ({
  ...row,
  startedAt: row.startedAt.toISOString(),
  volumeKg: sessionVolumeKg(row.sets),
  prs,
  sets: row.sets.map(({ category: _category, ...set }) => set),
  notes: row.notes.map((note) => ({
    ...note,
    createdAt: note.createdAt.toISOString(),
    acknowledgedAt: note.acknowledgedAt?.toISOString() ?? null,
    replies: note.replies.map(replyDto),
  })),
});

export function createApp({ webOrigins, auth, now = () => new Date() }: AppOptions) {
  const app = new OpenAPIHono<AuthEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(errorBody("validation_error", "The request is not valid."), 422);
      }
    },
  });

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
  const inviteGone = errorBody(
    "invite_unavailable",
    "This invite has expired or was already used. Ask your coach for a new one.",
  );
  /**
   * Whose plan a request about `clientId`'s plan reads: a coach reads their own calendar for the
   * client; the client reads the plan they train with (one coach's at a time, or solo).
   */
  const planOwner = (user: AuthEnv["Variables"]["user"], clientId: string) =>
    user.id === clientId ? store.trainingWith(clientId) : Promise.resolve(user.id);
  /** The client's active assignment from `ownerId`, when it's on the calendar (PRD §8.3). */
  const calendarAssignment = async (clientId: string, ownerId: string | null) => {
    const assignment = await store.findActiveAssignment(clientId, ownerId);
    if (!assignment) {
      return {
        kind: "error" as const,
        status: 404 as const,
        body: errorBody("not_found", "There's no active plan."),
      };
    }
    if (assignment.scheduleMode !== "calendar") {
      return {
        kind: "error" as const,
        status: 409 as const,
        body: errorBody("not_calendar", "This plan follows rotation, not the calendar."),
      };
    }
    return { kind: "ok" as const, id: assignment.id };
  };
  const findOpenInvite = async (token: string) => {
    const invite = await store.findInvite(hashInviteToken(token));
    return invite && isInviteOpen(invite, now()) ? invite : null;
  };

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
    .openapi(getCoachProfileRoute, async (c) => {
      // Only the caller's own Profile: no ids in the request (PRD §3.6).
      const user = c.get("user");
      if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches have a Profile."), 403);
      return c.json({ profile: await store.coachProfile(user.id) }, 200);
    })
    .openapi(saveCoachProfileRoute, async (c) => {
      const user = c.get("user");
      if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches have a Profile."), 403);
      const profile = await store.saveCoachProfile(user.id, c.req.valid("json"));
      return c.json({ profile }, 200);
    })
    .openapi(getCoachPlanRoute, async (c) => {
      // Only the caller's own plan and count: no ids in the request (PRD §3.6).
      const user = c.get("user");
      if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches have a plan."), 403);
      return c.json(await store.coachPlan(user.id), 200);
    })
    .openapi(getInboxRoute, async (c) => {
      // Only the caller's own inbox: no ids in the request (PRD §3.6).
      const user = c.get("user");
      const at = now();
      const since = new Date(at.getTime() - INBOX_DAYS * 24 * 60 * 60 * 1000);
      const [events, seenAt] = await Promise.all([
        store.inboxEvents(user.id, since, INBOX_LIMIT),
        store.inboxSeenAt(user.id),
      ]);
      const items = events.map((event) => ({
        ...event,
        date: event.date ?? null,
        sessionId: event.sessionId ?? null,
        at: event.at.toISOString(),
        // `at` is when the server got it (a late offline sync is still new).
        unread: seenAt === null || event.at > seenAt,
      }));
      const unread = { coach: 0, client: 0 };
      for (const item of items) if (item.unread) unread[item.view] += 1;
      return c.json({ items, unread }, 200);
    })
    .openapi(markInboxSeenRoute, async (c) => {
      const upTo = new Date(c.req.valid("json").upTo);
      const at = now();
      await store.markInboxSeen(c.get("user").id, upTo > at ? at : upTo);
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
        const [workouts, thisMonth, weekSessions, assignment, allDates, targetChanges] =
          await Promise.all([
            store.countFinishedSessions(user.id),
            store.countFinishedSessions(user.id, `${today.slice(0, 8)}01`),
            store.listSessionsBetween(user.id, start, end),
            store.findActiveAssignment(user.id, owner),
            store.listFinishedSessionDates(user.id),
            store.listWeeklyTargetChanges(user.id, owner),
          ]);
        const streak = weeklyStreak({
          today,
          sessionDates: allDates,
          targetChanges,
          fallbackTarget: assignment?.weeklyTarget ?? null,
        });
        // In calendar mode, the week counts the scheduled workouts, as on Today (PRD §8.3).
        if (assignment?.scheduleMode === "calendar") {
          const scheduled = await store.listScheduled(user.id, start, end, assignment.id);
          const week = scheduledWeek({ today, entries: scheduled.map(scheduledRef) });
          return {
            workouts,
            thisMonth,
            week: { completed: week.completed, target: week.target || null },
            streak,
          };
        }
        // Counted with or without a plan; the target needs one, as on Today (PRD §8).
        const week = weeklyProgress({
          today,
          weeklyTarget: assignment?.weeklyTarget ?? null,
          sessions: weekSessions,
        });
        return {
          workouts,
          thisMonth,
          week: { completed: week.completed, target: week.target },
          streak,
        };
      };
      const coachStats = async () => {
        const counts = await store.coachCounts(user.id, start, end);
        return {
          activeClients: counts.activeClients,
          plans: counts.plans,
          clientWorkoutsThisWeek: counts.clientWorkouts,
        };
      };
      const [client, coach] = await Promise.all([
        hasCoach || user.selfCoached ? clientStats() : null,
        user.isCoach ? coachStats() : null,
      ]);
      return c.json({ client, coach }, 200);
    })
    .openapi(createInviteRoute, async (c) => {
      const user = c.get("user");
      if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches can invite."), 403);
      const { plan, clients } = await store.coachPlan(user.id);
      if (!canInvite(plan, clients)) {
        return c.json(
          errorBody("client_limit", "You have as many clients as your plan allows."),
          409,
        );
      }
      const token = newInviteToken();
      const invite = await store.createInvite({
        coachId: user.id,
        tokenHash: hashInviteToken(token),
        clientName: c.req.valid("json").clientName || null,
        expiresAt: inviteExpiresAt(now()),
      });
      return c.json({ ...invite, token, expiresAt: invite.expiresAt.toISOString() }, 201);
    })
    .openapi(lookupInviteRoute, async (c) => {
      const invite = await findOpenInvite(c.req.valid("json").token);
      if (!invite) return c.json(inviteGone, 404);
      return c.json(
        {
          coachName: invite.coachName,
          coachProfile: await store.coachProfile(invite.coachId),
          expiresAt: invite.expiresAt.toISOString(),
        },
        200,
      );
    })
    .openapi(acceptInviteRoute, async (c) => {
      const user = c.get("user");
      const { token, trainNow = true } = c.req.valid("json");
      const invite = await findOpenInvite(token);
      if (!invite) return c.json(inviteGone, 404);
      if (invite.coachId === user.id) {
        return c.json(errorBody("own_invite", "This is your own invite."), 409);
      }
      const result = await store.acceptInvite(invite.id, user.id, now(), trainNow);
      if (result === "unavailable") return c.json(inviteGone, 404);
      if (result === "alreadyCoached") {
        return c.json(errorBody("already_coached", "This coach already coaches you."), 409);
      }
      return c.json({ coachName: invite.coachName }, 200);
    })
    .openapi(listCoachClientsRoute, async (c) => {
      const user = c.get("user");
      if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches have clients."), 403);
      const clients = await store.listClients(user.id);
      return c.json(
        clients.map((client) => ({ ...client, since: client.since.toISOString() })),
        200,
      );
    })
    .openapi(listClientActivityRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      // The coach's week, applied to each client's own calendar dates (PRD §13).
      const today = c.req.valid("query").date;
      const { start, end } = weekOf(today);
      const clients = await store.clientActivity(user.id, start, end);
      return c.json(
        clients.map((client) => {
          // Calendar clients: done against scheduled (PRD §13, §8.3).
          const week =
            client.scheduleMode === "calendar"
              ? (({ completed, target }) => ({ completed, target: target || null }))(
                  scheduledWeek({ today, entries: client.scheduled.map(scheduledRef) }),
                )
              : weeklyProgress({
                  today,
                  weeklyTarget: client.weeklyTarget,
                  sessions: client.sessions,
                });
          return {
            clientId: client.clientId,
            hasPlan: client.hasPlan,
            calendar:
              client.scheduleMode === "calendar" ? { lastDate: client.lastScheduledDate } : null,
            week: { completed: week.completed, target: week.target },
            lastSessionDate: client.lastSessionDate,
            foodLogDays: client.foodLogDays,
            openPainFlags: client.openPainFlags,
          };
        }),
        200,
      );
    })
    .openapi(endClientRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requireActiveCoachOf(store, c.get("user"), clientId);
      await store.endRelationship(c.get("user").id, clientId, now());
      return c.body(null, 204);
    })
    .openapi(listMyCoachesRoute, async (c) => {
      // Only the caller's own coaches: no ids in the request (PRD §3.6).
      const userId = c.get("user").id;
      const [links, trainingWith] = await Promise.all([
        store.listCoaches(userId),
        store.trainingWith(userId),
      ]);
      const coaches = await Promise.all(
        links.map(async (coach) => ({
          ...coach,
          since: coach.since.toISOString(),
          profile: await store.coachProfile(coach.coachId),
        })),
      );
      return c.json({ trainingWith, coaches }, 200);
    })
    .openapi(setTrainingWithRoute, async (c) => {
      const user = c.get("user");
      const { coachId } = c.req.valid("json");
      const coaches = await store.listCoaches(user.id);
      const allowed = canTrainWith({
        clientId: user.id,
        coachId,
        solo: user.isCoach && user.selfCoached,
        coachIds: coaches.map((coach) => coach.coachId),
      });
      if (!allowed) {
        return c.json(errorBody("not_your_coach", "You can't train with that plan."), 409);
      }
      // Only the client's own row changes: no coach is told (their choice is private).
      await store.setTrainingWith(user.id, coachId);
      return c.body(null, 204);
    })
    .openapi(endMyCoachRoute, async (c) => {
      const user = c.get("user");
      await store.endRelationship(c.req.valid("param").coachId, user.id, now());
      return c.body(null, 204);
    })
    .openapi(listExercisesRoute, async (c) => {
      const { q, recent } = c.req.valid("query");
      const userId = c.get("user").id;
      const [exercises, recentIds] = await Promise.all([
        auth.store.listExercises(userId, q),
        recent ? auth.store.recentExerciseIds(userId, RECENT_EXERCISES_MAX) : [],
      ]);
      return c.json({ exercises, recentIds }, 200);
    })
    .openapi(lastLoggedExerciseRoute, async (c) => {
      const { clientId, exerciseId } = c.req.valid("param");
      await requirePlanAuthority(store, c.get("user"), clientId);
      return c.json({ last: await store.lastLoggedExercise(clientId, exerciseId) }, 200);
    })
    .openapi(createExerciseRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const input = normalizeExerciseInput(c.req.valid("json"));
      return c.json(await store.createExercise(user.id, input), 201);
    })
    .openapi(updateExerciseRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const { id } = c.req.valid("param");
      const input = normalizeExerciseInput(c.req.valid("json"));
      const exercise = await store.updateExercise(user.id, id, input);
      if (!exercise) return c.json(errorBody("not_found", "Exercise not found."), 404);
      return c.json(exercise, 200);
    })
    .openapi(deleteExerciseRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const { id } = c.req.valid("param");
      const result = await store.deleteExercise(user.id, id);
      if (result === "notFound") return c.json(errorBody("not_found", "Exercise not found."), 404);
      if (result === "inUse") {
        return c.json(
          errorBody("exercise_in_use", "A plan or logged workout uses this exercise."),
          409,
        );
      }
      return c.body(null, 204);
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
      const { localDate, ...input } = c.req.valid("json");
      // Supersets are runs of adjacent exercises; renumber so stray numbers can't join far ones.
      const days = input.days.map((day) => ({
        ...day,
        exercises: normalizeSupersetGroups(
          day.exercises.map((ex) => ({ ...ex, supersetGroup: ex.supersetGroup ?? null })),
        ),
      }));
      // A flexible range never runs below its lowest day count; strict plans have no top.
      const weeklyTargetMax =
        input.frequency === "strict"
          ? null
          : input.weeklyTargetMax != null && input.weeklyTarget !== null
            ? Math.max(input.weeklyTarget, input.weeklyTargetMax)
            : input.weeklyTargetMax;
      const result = await auth.store.savePlan(
        user.id,
        id,
        { ...input, weeklyTargetMax, days },
        targetChangeDate(localDate, now()),
      );
      if (result.kind === "notFound") return c.json(errorBody("not_found", "Plan not found."), 404);
      if (result.kind === "invalidExercise") {
        return c.json(errorBody("validation_error", "One or more exercises are not valid."), 422);
      }
      if (result.kind === "tooManyDays") {
        return c.json(errorBody("validation_error", "A plan has up to 14 days."), 422);
      }
      if (result.kind === "calendar") {
        return c.json(
          errorBody("calendar_plan", "A client's calendar is edited one session at a time."),
          409,
        );
      }
      return c.json(result.plan, 200);
    })
    .openapi(deletePlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const { id } = c.req.valid("param");
      const deleted = await auth.store.deletePlan(user.id, id, now());
      if (!deleted) return c.json(errorBody("not_found", "Plan not found."), 404);
      return c.body(null, 204);
    })
    .openapi(copyPlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const { id } = c.req.valid("param");
      const copy = await auth.store.copyPlan(user.id, id, c.req.valid("json"));
      if (!copy) return c.json(errorBody("not_found", "Plan not found."), 404);
      return c.json(copy, 201);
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
      // A coach reads the targets they set; the client, those of the plan they train with.
      const targets = await auth.store.getNutritionTargets(
        clientId,
        await planOwner(user, clientId),
        date,
      );
      return c.json(targets, 200);
    })
    .openapi(setNutritionTargetsRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(auth.store, user, clientId);
      const targets = await auth.store.setNutritionTargets(clientId, user.id, c.req.valid("json"));
      return c.json(targets, 200);
    })
    .openapi(setNutritionLevelRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(store, user, clientId);
      const { level } = c.req.valid("json");
      await store.setNutritionLevel(clientId, user.id, level);
      return c.json({ level }, 200);
    })
    .openapi(addMealPickRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(store, user, clientId);
      const pick = await store.addMealPick(clientId, user.id, c.req.valid("json"), MEAL_PICKS_MAX);
      if (!pick) {
        return c.json(
          errorBody("too_many_picks", `A client can have up to ${MEAL_PICKS_MAX} meal picks.`),
          409,
        );
      }
      return c.json(pick, 201);
    })
    .openapi(deleteMealPickRoute, async (c) => {
      const user = c.get("user");
      const { clientId, pickId } = c.req.valid("param");
      await requirePlanAuthority(store, user, clientId);
      if (!(await store.deleteMealPick(clientId, user.id, pickId))) {
        return c.json(errorBody("not_found", "Meal pick not found."), 404);
      }
      return c.body(null, 204);
    })
    .openapi(listRecentFoodRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      // Only for the client's own suggestions; a coach reads the log itself.
      requireSelf(c.get("user"), clientId);
      const { to } = c.req.valid("query");
      const entries = await store.listRecentFood(
        clientId,
        addDays(to, -(RECENT_FOOD_DAYS - 1)),
        to,
        RECENT_FOOD_MAX,
      );
      return c.json({ entries }, 200);
    })
    .openapi(listCheckInsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      const { from, to } = c.req.valid("query");
      await requireClientAccess(store, c.get("user"), clientId);
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
      if (days < 1 || days > FOOD_RANGE_MAX_DAYS) {
        return c.json(
          errorBody(
            "validation_error",
            `Pick a range of 1 to ${FOOD_RANGE_MAX_DAYS} days, with from on or before to.`,
          ),
          422,
        );
      }
      return c.json({ checkIns: await store.listCheckIns(clientId, from, to) }, 200);
    })
    .openapi(listFoodEntriesRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      const { from, to } = c.req.valid("query");
      await requireClientAccess(store, c.get("user"), clientId);
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
      if (days < 1 || days > FOOD_RANGE_MAX_DAYS) {
        return c.json(
          errorBody(
            "validation_error",
            `Pick a range of 1 to ${FOOD_RANGE_MAX_DAYS} days, with from on or before to.`,
          ),
          422,
        );
      }
      return c.json({ entries: await store.listFoodEntries(clientId, from, to) }, 200);
    })
    .openapi(listFavoriteMealsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      requireSelf(c.get("user"), clientId);
      return c.json({ favorites: await store.listFavoriteMeals(clientId) }, 200);
    })
    .openapi(listExerciseAvailabilityRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      // The client edits it (through /sync); their active coach reads it.
      await requireClientAccess(store, c.get("user"), clientId);
      return c.json(await store.listExerciseAvailability(clientId), 200);
    })
    .openapi(createGymRoute, async (c) => {
      const result = await store.createGym(
        c.get("user").id,
        c.req.valid("json").name,
        GYM_LIMITS.maxPerUser,
      );
      if (result === "full") {
        return c.json(
          errorBody("too_many_gyms", `You can have up to ${GYM_LIMITS.maxPerUser} gyms.`),
          409,
        );
      }
      if (result === "duplicate") {
        return c.json(errorBody("gym_exists", "You already have a gym with this name."), 409);
      }
      return c.json(result, 201);
    })
    .openapi(renameGymRoute, async (c) => {
      const { gymId } = c.req.valid("param");
      const result = await store.renameGym(c.get("user").id, gymId, c.req.valid("json").name);
      if (result === "notFound") return c.json(errorBody("not_found", "Gym not found."), 404);
      if (result === "duplicate") {
        return c.json(errorBody("gym_exists", "You already have a gym with this name."), 409);
      }
      return c.json(result, 200);
    })
    .openapi(deleteGymRoute, async (c) => {
      const { gymId } = c.req.valid("param");
      if (!(await store.deleteGym(c.get("user").id, gymId))) {
        return c.json(errorBody("not_found", "Gym not found."), 404);
      }
      return c.body(null, 204);
    })
    .openapi(syncRoute, async (c) => {
      // Every record belongs to the caller: the client id comes from the token, never the body.
      const clientId = c.get("user").id;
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
      // The caller's gyms, read once per batch for its availability records.
      let gymIds: Set<string> | undefined;
      for (const index of order) {
        const { kind, ...record } = records[index]!;
        let status: SyncStatus;
        if (kind === "foodEntry") {
          const entry = record as Extract<(typeof records)[number], { kind: "foodEntry" }>;
          status = await store.syncFoodEntry(clientId, { ...entry, name: entry.name || null });
        } else if (kind === "nutritionCheckIn") {
          status = await store.syncCheckIn(
            clientId,
            record as Extract<(typeof records)[number], { kind: "nutritionCheckIn" }>,
          );
        } else if (kind === "favoriteMeal") {
          status = await store.syncFavoriteMeal(
            clientId,
            record as Extract<(typeof records)[number], { kind: "favoriteMeal" }>,
          );
        } else if (kind === "workoutSession") {
          status = await store.syncWorkoutSession(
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
              : await store.syncExerciseAvailability(
                  clientId,
                  { exerciseId: id, gymIds: yes, notGymIds: no, updatedAt },
                  (gymIds ??= await store.listGymIds(clientId)),
                );
        } else if (kind === "note") {
          status = await store.syncNote(
            clientId,
            record as Extract<(typeof records)[number], { kind: "note" }>,
          );
        } else {
          status = await store.syncLoggedSet(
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
    })
    .openapi(getWorkoutDayRoute, async (c) => {
      const { clientId, dayId } = c.req.valid("param");
      // Live mode is the client's own; a coach follows it through the logged history.
      requireSelf(c.get("user"), clientId);
      const day = await store.getWorkoutDay(clientId, dayId);
      if (!day) return c.json(errorBody("not_found", "This day isn't in your plan."), 404);
      return c.json(day, 200);
    })
    .openapi(listOpenWorkoutsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      requireSelf(c.get("user"), clientId);
      const since = new Date(now().getTime() - OPEN_WORKOUT_DAYS * 86_400_000);
      const workouts = await store.listOpenWorkouts(clientId, since, c.req.valid("query").known);
      return c.json(
        {
          workouts: workouts.map(({ session, sets }) => ({
            session,
            sets: sets.map((set) => ({
              ...set,
              durationSeconds: set.durationSeconds ?? null,
              prescribedDurationSeconds: set.prescribedDurationSeconds ?? null,
            })),
          })),
        },
        200,
      );
    })
    .openapi(listSessionHistoryRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      const user = c.get("user");
      const who = await requireClientAccess(store, user, clientId);
      const { before } = c.req.valid("query");
      // One extra, to know whether there is an older page.
      const rows = await store.listSessionHistory(
        clientId,
        before ? new Date(before) : null,
        SESSION_HISTORY_MAX + 1,
        who === "self" ? null : user.id,
      );
      const page = rows.slice(0, SESSION_HISTORY_MAX);
      // PRs against everything before each session: the earlier sets of these exercises, then
      // the page itself, oldest first (PRD §11).
      const oldest = page.at(-1);
      const exerciseIds = [
        ...new Set(page.flatMap((row) => row.sets.map((set) => set.exerciseId))),
      ];
      const earlier = oldest
        ? await store.listWorkingSetsBefore(clientId, exerciseIds, oldest.completedAt)
        : [];
      const prs = personalRecordsBySession(page.toReversed(), earlier).toReversed();
      return c.json(
        {
          sessions: page.map((row, index) => ({
            ...sessionDto(row, prs[index]!),
            completedAt: row.completedAt.toISOString(),
          })),
          nextBefore:
            rows.length > SESSION_HISTORY_MAX ? page.at(-1)!.completedAt.toISOString() : null,
        },
        200,
      );
    })
    .openapi(getSessionDetailRoute, async (c) => {
      const { clientId, sessionId } = c.req.valid("param");
      const user = c.get("user");
      const who = await requireClientAccess(store, user, clientId);
      const row = await store.getSessionDetail(
        clientId,
        sessionId,
        who === "self" ? null : user.id,
      );
      if (!row) return c.json(errorBody("not_found", "Workout not found."), 404);
      const { completedAt } = row;
      // Only a finished workout sets PRs (PRD §11).
      const earlier = completedAt
        ? await store.listWorkingSetsBefore(
            clientId,
            [...new Set(row.sets.map((set) => set.exerciseId))],
            completedAt,
          )
        : [];
      const prs = completedAt ? personalRecordsBySession([row], earlier)[0]! : [];
      return c.json(
        { ...sessionDto(row, prs), completedAt: completedAt?.toISOString() ?? null },
        200,
      );
    })
    .openapi(getWeeklyDigestRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requireClientAccess(store, c.get("user"), clientId);
      const query = c.req.valid("query");
      const { start, end } = weekOf(query.week);
      // Without the viewer's today, the week is read as if it were over.
      const today = query.date ?? addDays(end, 1);
      const previousStart = addDays(start, -7);
      // This week follows the plan's mode now, so a switch to rotation mid-week counts sessions;
      // a past week with scheduled workouts counts those (PRD §8.3).
      const thisWeek = today <= end;
      // Only the viewer's own calendar and target (a coach's), or the plan the client trains with:
      // another coach's plan never shows.
      const owner = await planOwner(c.get("user"), clientId);
      const [weeklyTarget, all, food, checkIns, scheduledRows, active] = await Promise.all([
        store.weeklyTargetFor(clientId, owner, end),
        store.listDigestSessions(clientId, previousStart, end),
        store.listFoodEntries(clientId, start, end),
        store.listCheckIns(clientId, start, end),
        store.listScheduled(clientId, start, end, null, owner),
        thisWeek ? store.findActiveAssignment(clientId, owner) : null,
      ]);
      const scheduled = scheduledRows.filter(
        (row) =>
          isScheduledLive(scheduledRef(row), today) &&
          (!thisWeek || (active?.scheduleMode === "calendar" && row.assignmentId === active.id)),
      );
      const calendarWeek =
        scheduled.length > 0
          ? {
              completed: scheduled.filter((row) => row.doneDate !== null).length,
              target: scheduled.length,
            }
          : null;
      const target = calendarWeek ? calendarWeek.target : weeklyTarget;
      const live = all.filter((s) => !s.deleted);
      const week = live.filter((s) => s.localDate >= start);
      const finished = week.filter((s) => s.completedAt !== null);
      // PRs against everything finished before the week's first finished workout (PRD §11).
      const exerciseIds = [
        ...new Set(finished.flatMap((s) => s.sets.map((set) => set.exerciseId))),
      ];
      const first = finished[0]?.completedAt;
      const earlier = first ? await store.listWorkingSetsBefore(clientId, exerciseIds, first) : [];
      const prs = personalRecordsBySession(finished, earlier);
      const prsOf = new Map(finished.map((s, index) => [s.id, prs[index]!]));
      const flags = all.filter((s) => s.localDate >= start).flatMap((s) => s.painFlags);
      return c.json(
        {
          weekStart: start,
          weekEnd: end,
          completed:
            calendarWeek?.completed ??
            weeklyProgress({
              today: start,
              weeklyTarget: target,
              sessions: week.map((x) => ({
                localDate: x.localDate,
                completed: x.completedAt !== null,
              })),
            }).completed,
          target,
          missed: scheduled
            .filter((row) => scheduledStatus(scheduledRef(row), today) === "missed")
            .map(({ id, localDate, title }) => ({ id, localDate, title })),
          workouts: week
            .toSorted((a, b) => a.localDate.localeCompare(b.localDate))
            .map((s) => ({
              id: s.id,
              localDate: s.localDate,
              title: s.title,
              completed: s.completedAt !== null,
              readinessEnergy: s.readinessEnergy,
              readinessSoreness: s.readinessSoreness,
              prCount: prsOf.get(s.id)?.length ?? 0,
              painFlags: s.painFlags.length,
            })),
          prs: finished.flatMap((s) =>
            prsOf.get(s.id)!.map((pr) => ({
              ...pr,
              exerciseName:
                s.sets.find((set) => set.exerciseId === pr.exerciseId)?.exerciseName ?? "",
              localDate: s.localDate,
              sessionId: s.id,
            })),
          ),
          painFlags: {
            total: flags.length,
            open: flags.filter((flag) => !flag.acknowledged).length,
          },
          readiness: readinessAverages(week),
          previousReadiness: readinessAverages(live.filter((s) => s.localDate < start)),
          // A day counts when food was logged or the day's check-in was answered (PRD §12.3).
          foodLogDays: new Set([
            ...food.map((entry) => entry.localDate),
            ...checkIns.filter((row) => row.result !== null).map((row) => row.localDate),
          ]).size,
        },
        200,
      );
    })
    .openapi(getClientProgressRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requireClientAccess(store, c.get("user"), clientId);

      const today = c.req.valid("query").date;
      const { start, end } = weekOf(today);
      const owner = await planOwner(c.get("user"), clientId);
      const [sessions, targetChanges, assignment] = await Promise.all([
        store.listProgressSessions(clientId),
        store.listWeeklyTargetChanges(clientId, owner),
        store.findActiveAssignment(clientId, owner),
      ]);
      const sessionDates = sessions.map((s) => s.localDate);
      const fallbackTarget = assignment?.weeklyTarget ?? null;
      const streak = weeklyStreak({ today, sessionDates, targetChanges, fallbackTarget });
      const weeks = consistencyWeeks({
        today,
        count: 12,
        sessionDates,
        targetChanges,
        fallbackTarget,
      });
      const weekSets = sessions
        .filter((s) => s.localDate >= start && s.localDate <= end)
        .flatMap((s) => s.sets);
      const muscleSetsThisWeek = weeklyMuscleSets(weekSets);

      // Most recent PR within the last 30 days (PRD §11: warm-ups and drop sets excluded).
      const recentCutoff = addDays(today, -30);
      const prsPerSession = personalRecordsBySession(sessions);
      let recentPr: {
        exerciseId: string;
        exerciseName: string;
        kind: "load" | "e1rm" | "reps";
        loadKg: number;
        reps: number;
        value: number;
        previous: number;
        localDate: string;
        sessionId: string;
      } | null = null;
      for (let i = sessions.length - 1; i >= 0; i -= 1) {
        const session = sessions[i]!;
        if (session.localDate < recentCutoff || session.localDate > today) continue;
        const list = prsPerSession[i]!;
        if (list.length === 0) continue;
        const picked =
          list.find((pr) => pr.kind === "load") ??
          list.find((pr) => pr.kind === "e1rm") ??
          list[0]!;
        recentPr = {
          ...picked,
          exerciseName:
            session.sets.find((set) => set.exerciseId === picked.exerciseId)?.exerciseName ?? "",
          localDate: session.localDate,
          sessionId: session.id,
        };
        break;
      }

      const exercises = exerciseProgressSummary(sessions);
      return c.json(
        {
          totalWorkouts: sessions.length,
          streak,
          weeks,
          muscleSetsThisWeek,
          recentPr,
          exercises,
        },
        200,
      );
    })
    .openapi(listPainFlagsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(store, c.get("user"), clientId);
      const flags = await store.listOpenPainFlags(clientId);
      return c.json(
        { flags: flags.map((flag) => ({ ...flag, createdAt: flag.createdAt.toISOString() })) },
        200,
      );
    })
    .openapi(acknowledgePainFlagRoute, async (c) => {
      const { clientId, noteId } = c.req.valid("param");
      // The coach, or a solo user looking after themselves (PRD §19).
      await requirePlanAuthority(store, c.get("user"), clientId);
      const acknowledgedAt = await store.acknowledgePainFlag(clientId, noteId, now());
      if (!acknowledgedAt) return c.json(errorBody("not_found", "Pain flag not found."), 404);
      return c.json({ acknowledgedAt: acknowledgedAt.toISOString() }, 200);
    })
    .openapi(replyToNoteRoute, async (c) => {
      const { clientId, noteId } = c.req.valid("param");
      const user = c.get("user");
      await requireActiveCoachOf(store, user, clientId);
      const { body } = c.req.valid("json");
      const saved = await store.replyToNote(user.id, clientId, noteId, body, now());
      if (!saved) return c.json(errorBody("not_found", "Note not found."), 404);
      return c.json(
        {
          reply: replyDto(saved.reply),
          acknowledgedAt: saved.acknowledgedAt?.toISOString() ?? null,
        },
        200,
      );
    })
    .openapi(removeReplyRoute, async (c) => {
      const { clientId, noteId } = c.req.valid("param");
      const user = c.get("user");
      await requireActiveCoachOf(store, user, clientId);
      const acknowledgedAt = await store.removeReply(user.id, clientId, noteId);
      return c.json({ acknowledgedAt: acknowledgedAt?.toISOString() ?? null }, 200);
    })
    .openapi(listUnseenRepliesRoute, async (c) => {
      // Only the caller's own: no ids in the request (PRD §3.6).
      const since = new Date(now().getTime() - UNSEEN_REPLY_DAYS * 86_400_000);
      const replies = await store.listUnseenReplies(c.get("user").id, since);
      return c.json(
        {
          replies: replies.map(({ note, session, ...reply }) => ({
            ...replyDto(reply),
            note,
            session,
          })),
        },
        200,
      );
    })
    .openapi(markReplySeenRoute, async (c) => {
      const { replyId } = c.req.valid("param");
      const seen = await store.markReplySeen(c.get("user").id, replyId, now());
      if (!seen) return c.json(errorBody("not_found", "Reply not found."), 404);
      return c.body(null, 204);
    })
    .openapi(getAssignmentRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requireClientAccess(store, c.get("user"), clientId);
      const assignment = await assignmentOverview(
        store,
        clientId,
        await planOwner(c.get("user"), clientId),
        c.req.valid("query").date,
        now(),
      );
      return c.json({ assignment }, 200);
    })
    .openapi(assignPlanRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      requireCoach(user);
      await requirePlanAuthority(store, user, clientId);
      const { planId, localDate, scheduleMode = "rotation" } = c.req.valid("json");
      const at = now();
      const result = await store.assignPlan(
        user.id,
        clientId,
        planId,
        at,
        targetChangeDate(localDate, at),
        scheduleMode,
      );
      if (result.kind === "notFound") return c.json(errorBody("not_found", "Plan not found."), 404);
      if (result.kind === "conflict") {
        return c.json(
          errorBody("assignment_conflict", "This client's plan just changed. Try again."),
          409,
        );
      }
      const { assignment, removed } = result;
      return c.json(
        {
          ...assignment,
          startedAt: assignment.startedAt.toISOString(),
          removed: removed.map((e) => ({ id: e.id, dayId: e.planDayId, localDate: e.localDate })),
        },
        200,
      );
    })
    .openapi(getProgramRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requireClientAccess(store, c.get("user"), clientId);
      const { date } = c.req.valid("query");
      const owner = await planOwner(c.get("user"), clientId);
      await store.advanceProgram(clientId, owner, date, now());
      const [blocks, trainingDaysPerWeek] = await Promise.all([
        store.listProgram(clientId, owner),
        store.trainingDaysOf(clientId),
      ]);
      const timeline = programTimeline(blocks, date);
      return c.json(
        {
          trainingDaysPerWeek,
          blocks: blocks.map(({ startsOn: _s, endedOn: _e, ...block }, index) => ({
            ...block,
            start: timeline[index]!.start,
            end: timeline[index]!.end,
            estimated: timeline[index]!.estimated,
          })),
        },
        200,
      );
    })
    .openapi(addBlockRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      requireCoach(user);
      await requirePlanAuthority(store, user, clientId);
      const { localDate, ...input } = c.req.valid("json");
      const plan = await store.getPlan(user.id, input.planId);
      if (!plan) return c.json(errorBody("not_found", "Plan not found."), 404);
      // The fit check (PRD §8.5): the block's days per week against the client's training days.
      if (!blockFits(plan, await store.trainingDaysOf(clientId))) {
        return c.json(
          errorBody("block_unfit", "This block needs more training days than the client has."),
          422,
        );
      }
      // A calendar block needs training days: the plan's suggestion when none were picked.
      if (input.scheduleMode === "calendar" && input.weekdays.length === 0) {
        input.weekdays = planTrainingWeekdays({ ...plan, dayCount: plan.days.length });
      }
      const result = await store.addBlock(user.id, clientId, input, now(), localDate);
      if (result.kind === "notFound") return c.json(errorBody("not_found", "Plan not found."), 404);
      if (result.kind === "tooMany") {
        return c.json(errorBody("program_full", "Too many blocks are queued."), 409);
      }
      if (result.kind === "conflict") {
        return c.json(
          errorBody("assignment_conflict", "This client's plan just changed. Try again."),
          409,
        );
      }
      return c.json({ blockId: result.blockId, status: result.status }, 201);
    })
    .openapi(updateBlockRoute, async (c) => {
      const user = c.get("user");
      const { clientId, blockId } = c.req.valid("param");
      requireCoach(user);
      await requirePlanAuthority(store, user, clientId);
      const { localDate, ...update } = c.req.valid("json");
      const result = await store.updateBlock(user.id, clientId, blockId, update, localDate);
      if (result === "notFound") return c.json(errorBody("not_found", "Block not found."), 404);
      if (result === "tooShort") {
        return c.json(
          errorBody("block_too_short", "That length would end the block before today."),
          422,
        );
      }
      return c.body(null, 204);
    })
    .openapi(removeBlockRoute, async (c) => {
      const user = c.get("user");
      const { clientId, blockId } = c.req.valid("param");
      requireCoach(user);
      await requirePlanAuthority(store, user, clientId);
      const result = await store.removeBlock(user.id, clientId, blockId);
      if (result === "notFound") return c.json(errorBody("not_found", "Block not found."), 404);
      return c.body(null, 204);
    })
    .openapi(setTrainingDaysRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requireClientAccess(store, c.get("user"), clientId);
      const { trainingDaysPerWeek } = c.req.valid("json");
      const user = await store.updateUser(clientId, { trainingDaysPerWeek });
      return c.json({ trainingDaysPerWeek: user.trainingDaysPerWeek }, 200);
    })
    .openapi(getScheduleRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requireClientAccess(store, c.get("user"), clientId);
      const { from, to } = c.req.valid("query");
      if (to < from || to > addDays(from, SCHEDULE_RANGE_MAX_DAYS)) {
        return c.json(
          errorBody("validation_error", `Pick at most ${SCHEDULE_RANGE_MAX_DAYS} days.`),
          422,
        );
      }
      const assignment = await store.findActiveAssignment(
        clientId,
        await planOwner(c.get("user"), clientId),
      );
      const entries =
        assignment?.scheduleMode === "calendar"
          ? await store.listScheduled(clientId, from, to, assignment.id)
          : [];
      return c.json(
        { scheduleMode: assignment?.scheduleMode ?? null, entries: entries.map(toScheduledDto) },
        200,
      );
    })
    .openapi(getCalendarWorkoutsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      // The calendar's planner: the client's coach, or the user themselves in solo mode.
      await requirePlanAuthority(store, c.get("user"), clientId);
      const { date } = c.req.valid("query");
      const assignment = await store.findActiveAssignment(clientId, c.get("user").id);
      if (assignment?.scheduleMode !== "calendar")
        return c.json({ workouts: [], lastDate: null, lastWeeks: [] }, 200);
      // Every date, not only the weeks Today shows: each date is its own copy of a workout.
      const entries = await store.listScheduled(
        clientId,
        "1970-01-01",
        "9999-12-31",
        assignment.id,
      );
      const byTitle = new Map<string, { dayId: string; title: string; next: string | null }>();
      for (const entry of entries) {
        if (entry.planDayId === null) continue;
        const upcoming = entry.localDate >= date && entry.doneDate === null;
        const known = byTitle.get(entry.title);
        if (!known) {
          byTitle.set(entry.title, {
            dayId: entry.planDayId,
            title: entry.title,
            next: upcoming ? entry.localDate : null,
          });
        } else if (known.next === null) {
          // Entries come by date: keep the latest copy (its newest edits) until one is upcoming,
          // then the first upcoming copy, the soonest.
          known.dayId = entry.planDayId;
          if (upcoming) known.next = entry.localDate;
        }
      }
      const workouts = [...byTitle.values()].toSorted(
        (a, b) => (a.next ?? "~").localeCompare(b.next ?? "~") || a.title.localeCompare(b.title),
      );
      const planned = sortScheduled(
        entries.map(({ id, plannedOn, planDayId, title }) => ({
          id,
          localDate: plannedOn,
          dayId: planDayId,
          title,
        })),
      );
      const lastPlanned = planned.at(-1)?.localDate;
      const from = lastPlanned && repeatRange(lastPlanned).from;
      return c.json(
        {
          workouts,
          lastDate: entries.at(-1)?.localDate ?? null,
          lastWeeks: from ? planned.filter(({ localDate }) => localDate >= from) : [],
        },
        200,
      );
    })
    .openapi(addScheduledRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(store, c.get("user"), clientId);
      const calendar = await calendarAssignment(clientId, c.get("user").id);
      if (calendar.kind !== "ok") return c.json(calendar.body, calendar.status);
      const { entries, replaceFrom } = c.req.valid("json");
      const result = await store.addScheduled(
        clientId,
        calendar.id,
        entries.map(({ id, dayId, localDate }) => ({ id, planDayId: dayId, localDate })),
        replaceFrom ?? null,
      );
      if (result === "badDay") {
        return c.json(errorBody("not_found", "That day isn't in this plan."), 404);
      }
      return c.body(null, 204);
    })
    .openapi(moveScheduledRoute, async (c) => {
      const { clientId, scheduledId } = c.req.valid("param");
      const user = c.get("user");
      // A client moves their own workouts too, within limits; whoever plans moves any of them.
      const byClient = user.id === clientId && !(await plansOwnTraining(store, user));
      if (!byClient) await requirePlanAuthority(store, user, clientId);
      const calendar = await calendarAssignment(clientId, await planOwner(user, clientId));
      if (calendar.kind !== "ok") return c.json(calendar.body, calendar.status);
      const { localDate, from = null } = c.req.valid("json");
      const result = byClient
        ? await store.moveScheduledByClient(
            clientId,
            calendar.id,
            scheduledId,
            localDate,
            from,
            now(),
          )
        : await store.moveScheduled(clientId, calendar.id, scheduledId, localDate);
      if (result === "changed") {
        return c.json(errorBody("schedule_changed", "The calendar changed meanwhile."), 409);
      }
      if (result === "outOfRange") {
        return c.json(
          errorBody("validation_error", "Pick a day from today to the end of next week."),
          422,
        );
      }
      if (result === "notFound") {
        return c.json(errorBody("not_found", "Scheduled workout not found."), 404);
      }
      if (result === "locked") {
        return c.json(
          errorBody(
            "session_locked",
            "The client has started this session, so it stays on its date.",
          ),
          409,
        );
      }
      return c.body(null, 204);
    })
    .openapi(removeScheduledRoute, async (c) => {
      const { clientId, scheduledId } = c.req.valid("param");
      await requirePlanAuthority(store, c.get("user"), clientId);
      const calendar = await calendarAssignment(clientId, c.get("user").id);
      if (calendar.kind !== "ok") return c.json(calendar.body, calendar.status);
      const result = await store.removeScheduled(clientId, calendar.id, scheduledId);
      if (result === "notFound") {
        return c.json(errorBody("not_found", "Scheduled workout not found."), 404);
      }
      if (result === "locked") {
        return c.json(
          errorBody(
            "session_locked",
            "The client has started this session, so it can't be removed.",
          ),
          409,
        );
      }
      return c.body(null, 204);
    })
    .openapi(getSessionRoute, async (c) => {
      const { clientId, scheduledId } = c.req.valid("param");
      await requirePlanAuthority(store, c.get("user"), clientId);
      const calendar = await calendarAssignment(clientId, c.get("user").id);
      if (calendar.kind !== "ok") return c.json(calendar.body, calendar.status);
      const session = await store.getScheduledSession(clientId, calendar.id, scheduledId);
      if (!session) return c.json(errorBody("not_found", "Session not found."), 404);
      return c.json(session, 200);
    })
    .openapi(saveSessionRoute, async (c) => {
      const { clientId, scheduledId } = c.req.valid("param");
      const user = c.get("user");
      await requirePlanAuthority(store, user, clientId);
      const calendar = await calendarAssignment(clientId, c.get("user").id);
      if (calendar.kind !== "ok") return c.json(calendar.body, calendar.status);
      const input = c.req.valid("json");
      // Supersets are runs of adjacent exercises; renumber so stray numbers can't join far ones.
      const exercises = normalizeSupersetGroups(
        input.exercises.map((ex) => ({ ...ex, supersetGroup: ex.supersetGroup ?? null })),
      );
      const result = await store.saveScheduledSession(user.id, clientId, calendar.id, scheduledId, {
        ...input,
        exercises,
      });
      if (result === "notFound") {
        return c.json(errorBody("not_found", "Session not found."), 404);
      }
      if (result === "locked") {
        return c.json(
          errorBody("session_locked", "The client has started this session, so it can't change."),
          409,
        );
      }
      if (result === "invalidExercise") {
        return c.json(errorBody("validation_error", "One or more exercises are not valid."), 422);
      }
      return c.json(result.session, 200);
    })
    .openapi(addToCalendarRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      // The client's coach, or the user themselves in solo mode: the calendar's owner.
      const user = c.get("user");
      await requirePlanAuthority(store, user, clientId);
      const { entries, replace, calendarTitle, localDate, planId } = c.req.valid("json");
      // Workouts go on today or later: a past date would be missed from the start.
      if (entries.some((e) => e.localDate < localDate) || (replace && replace.from < localDate)) {
        return c.json(errorBody("validation_error", "Workouts go on today or later."), 422);
      }
      const result = await store.addToCalendar(
        user.id,
        clientId,
        {
          entries: entries.map(({ id, localDate: date, dayId, title }) => ({
            id,
            localDate: date,
            ...(dayId !== undefined && { sourceDayId: dayId }),
            ...(title !== undefined && { title }),
          })),
          replace: replace ?? null,
          calendarTitle,
          planId: planId ?? null,
        },
        now(),
        localDate,
      );
      if (result.kind === "notFound") {
        return c.json(errorBody("not_found", "That workout isn't in your plans."), 404);
      }
      if (result.kind === "full") {
        return c.json(
          errorBody("calendar_full", "The calendar is full. Remove some workouts first."),
          422,
        );
      }
      if (result.kind === "conflict") {
        return c.json(
          errorBody("assignment_conflict", "The plan changed at the same time. Try again."),
          409,
        );
      }
      return c.json({ planId: result.planId }, 201);
    });
}

export type AppType = ReturnType<typeof createApp>;
