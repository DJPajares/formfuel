import { Prisma } from "@formfuel/db";
import { sqlStateOf } from "@formfuel/db/orm";
import { swaggerUI } from "@hono/swagger-ui";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { routePath } from "hono/route";
import packageJson from "../package.json" with { type: "json" };
import {
  requireActiveCoachOf,
  requireClientAccess,
  planOwner,
  requirePlanAuthority,
  requireCoach,
  requireSelf,
} from "./auth/access";
import { type AuthDeps, type AuthEnv, requireAuth } from "./auth/middleware";
import { type ApiErrorCode, errorBody } from "./errors";
import type { Services } from "./services";
import { scheduledRef } from "./services/calendar";
import type { NoteReplyRecord, SessionDetailRecord, SyncStatus } from "./store";
import {
  addDays,
  isScheduledLive,
  scheduledStatus,
  scheduledWeek,
  type PersonalRecord,
  personalRecordsBySession,
  readinessAverages,
  sessionVolumeKg,
  weeklyProgress,
  weekOf,
  consistencyWeeks,
  exerciseProgressSummary,
  weeklyMuscleSets,
  weeklyStreak,
  OPEN_WORKOUT_DAYS,
} from "@formfuel/shared";

import { createRouter } from "./router";
import { assignmentRoutes } from "./routes/assignments";
import { scheduleRoutes } from "./routes/schedule";
import { exerciseRoutes } from "./routes/exercises";
import { foodRoutes, syncRoute } from "./routes/food";
import { availabilityRoutes } from "./routes/availability";
import { healthRoute } from "./routes/health";
import { inboxRoutes } from "./routes/inbox";
import { inviteRoutes } from "./routes/invites";
import { deleteMeRoute, getMeRoute, getMeStatsRoute, updateMeRoute } from "./routes/me";
import { coachPlanRoutes } from "./routes/coach-plan";
import { coachProfileRoutes } from "./routes/coach-profile";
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
import { listClientActivityRoute, relationshipRoutes } from "./routes/relationships";
import { listClientsRoute, nutritionRoutes } from "./routes/nutrition";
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
        const [workouts, thisMonth, weekSessions, calendarId, allDates, targetChanges] =
          await Promise.all([
            store.countFinishedSessions(user.id),
            store.countFinishedSessions(user.id, `${today.slice(0, 8)}01`),
            store.listSessionsBetween(user.id, start, end),
            services.calendar.idOf(user.id, owner),
            store.listFinishedSessionDates(user.id),
            store.listWeeklyTargetChanges(user.id, owner),
          ]);
        const streak = weeklyStreak({
          today,
          sessionDates: allDates,
          targetChanges,
        });
        // With a plan, the week counts the scheduled workouts, as on Today (PRD §8.3).
        if (calendarId) {
          const scheduled = await services.calendar.list(calendarId, { from: start, to: end });
          const week = scheduledWeek({ today, entries: scheduled.map(scheduledRef) });
          return {
            workouts,
            thisMonth,
            week: { completed: week.completed, target: week.target || null },
            streak,
          };
        }
        // Without a plan, workouts still count, against no target.
        const week = weeklyProgress({
          today,
          weeklyTarget: null,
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
    .openapi(listClientActivityRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      // The coach's week, applied to each client's own calendar dates (PRD §13).
      const today = c.req.valid("query").date;
      const { start, end } = weekOf(today);
      const clients = await store.clientActivity(user.id, start, end);
      return c.json(
        clients.map((client) => {
          // With a plan: done against scheduled (PRD §13, §8.3).
          const week = client.hasPlan
            ? (({ completed, target }) => ({ completed, target: target || null }))(
                scheduledWeek({ today, entries: client.scheduled.map(scheduledRef) }),
              )
            : weeklyProgress({
                today,
                weeklyTarget: null,
                sessions: client.sessions,
              });
          return {
            clientId: client.clientId,
            hasPlan: client.hasPlan,
            calendar: client.hasPlan ? { lastDate: client.lastScheduledDate } : null,
            week: { completed: week.completed, target: week.target },
            lastSessionDate: client.lastSessionDate,
            foodLogDays: client.foodLogDays,
            openPainFlags: client.openPainFlags,
          };
        }),
        200,
      );
    })
    .openapi(listClientsRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const clients = await auth.store.listActiveClients(user.id);
      return c.json({ clients }, 200);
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
              : await services.gyms.syncAvailability(
                  clientId,
                  { exerciseId: id, gymIds: yes, notGymIds: no, updatedAt },
                  (gymIds ??= await services.gyms.listIds(clientId)),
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
      // This week follows the plan the client is on now; a past week counts whatever was scheduled
      // in it (PRD §8.3).
      const thisWeek = today <= end;
      // Only the viewer's own calendar and target (a coach's), or the plan the client trains with:
      // another coach's plan never shows.
      const owner = await planOwner(store, c.get("user"), clientId);
      const [weeklyTarget, all, foodLogDays, scheduledRows, calendarId] = await Promise.all([
        store.weeklyTargetFor(clientId, owner, end),
        store.listDigestSessions(clientId, previousStart, end),
        services.nutrition.countLoggedDays(clientId, start, end),
        owner ? services.calendar.listPast(clientId, owner, start, end) : [],
        thisWeek ? services.calendar.idOf(clientId, owner) : null,
      ]);
      const scheduled = scheduledRows.filter(
        (row) =>
          isScheduledLive(scheduledRef(row), today) &&
          (!thisWeek || row.assignmentId === calendarId),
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
          foodLogDays,
        },
        200,
      );
    })
    .openapi(getClientProgressRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requireClientAccess(store, c.get("user"), clientId);

      const today = c.req.valid("query").date;
      const { start, end } = weekOf(today);
      const owner = await planOwner(store, c.get("user"), clientId);
      const [sessions, targetChanges] = await Promise.all([
        store.listProgressSessions(clientId),
        store.listWeeklyTargetChanges(clientId, owner),
      ]);
      const sessionDates = sessions.map((s) => s.localDate);
      const streak = weeklyStreak({ today, sessionDates, targetChanges });
      const weeks = consistencyWeeks({
        today,
        count: 12,
        sessionDates,
        targetChanges,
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
    .route("/", assignmentRoutes(store, services.calendar))
    .route("/", scheduleRoutes(store, services.calendar, now))
    .route("/", planRoutes(services.plans, now))
    .route("/", availabilityRoutes(store, services.gyms))
    .route("/", exerciseRoutes(store, services.exercises))
    .route("/", nutritionRoutes(store, services.nutrition))
    .route("/", foodRoutes(store, services.nutrition))
    .route("/", coachProfileRoutes(services.profiles))
    .route("/", coachPlanRoutes(services.relationships))
    .route("/", inboxRoutes(services.inbox, now))
    .route("/", inviteRoutes(services.relationships, services.profiles, now))
    .route("/", relationshipRoutes(store, services.relationships, services.profiles, now));
}

export type AppType = ReturnType<typeof createApp>;
