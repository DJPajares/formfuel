import { createRoute, z } from "@hono/zod-openapi";
import {
  addDays,
  CLIENT_NOTE_KINDS,
  consistencyWeeks,
  exerciseProgressSummary,
  isScheduledLive,
  type PersonalRecord,
  personalRecordsBySession,
  READINESS_MAX,
  READINESS_MIN,
  readinessAverages,
  scheduledStatus,
  sessionVolumeKg,
  SET_TYPES,
  targetForWeek,
  weeklyMuscleSets,
  weeklyProgress,
  weeklyStreak,
  weekOf,
} from "@formfuel/shared";
import { planOwner, requireClientAccess } from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { Services } from "../services";
import { scheduledRef } from "../services/calendar";
import type { PastSession } from "../services/history";
import type { UserService } from "../services/users";
import { NoteReplySchema, replyDto } from "./notes";
import { errorResponse } from "./workout";

// What a client has trained, for them and their active coach: past workouts with PRs (PRD §13), the
// weekly digest (PRD §18) and progress (PRD §11).

/** Sessions per page of history: a few recent ones, and older on request. */
export const SESSION_HISTORY_MAX = 5;

const PersonalRecordSchema = z.object({
  exerciseId: z.uuid(),
  kind: z.enum(["load", "e1rm", "reps"]),
  loadKg: z.number(),
  reps: z.int(),
  value: z.number(),
  previous: z.number(),
});

const PastSessionSchema = z.object({
  id: z.uuid(),
  localDate: z.iso.date(),
  /** The day's title when the session started. */
  title: z.string().nullable(),
  startedAt: z.iso.datetime(),
  completedAt: z.iso.datetime(),
  /** Load x reps over working and drop sets (PRD §11). */
  volumeKg: z.number(),
  /** The readiness pulse, 1 to 5, or null when skipped (PRD §16). */
  readinessEnergy: z.int().nullable(),
  readinessSoreness: z.int().nullable(),
  /** The client's notes and pain flags, oldest first (PRD §15). */
  notes: z.array(
    z.object({
      id: z.uuid(),
      /** The exercise's position in the day, or null for a note on the whole session. */
      exercisePosition: z.int().nullable(),
      /** The exercise's name (or the workout's title) when the note was written. */
      subjectName: z.string().nullable(),
      kind: z.enum(CLIENT_NOTE_KINDS),
      body: z.string(),
      createdAt: z.iso.datetime(),
      /** When the coach acknowledged a pain flag; null until then. */
      acknowledgedAt: z.iso.datetime().nullable(),
      /** Their coaches' replies; a coach only gets their own (PRD §15). */
      replies: z.array(NoteReplySchema),
    }),
  ),
  /** Worked muscles across logged exercises, for the session share muscle map. */
  primaryMuscles: z.array(z.string()),
  secondaryMuscles: z.array(z.string()),
  /** The PRs this session set, against every earlier session. */
  prs: z.array(PersonalRecordSchema),
  /** Logged sets with what was prescribed, in workout order. */
  sets: z.array(
    z.object({
      id: z.uuid(),
      exerciseId: z.uuid(),
      exerciseName: z.string(),
      /** The plan's exercise when this one was swapped in. */
      swappedFromName: z.string().nullable(),
      exercisePosition: z.int(),
      position: z.int(),
      setType: z.enum(SET_TYPES),
      reps: z.int(),
      loadKg: z.number(),
      durationSeconds: z.int().nullable(),
      prescribedRepMin: z.int().nullable(),
      prescribedRepMax: z.int().nullable(),
      prescribedLoadKg: z.number().nullable(),
      prescribedRir: z.int().nullable(),
      prescribedDurationSeconds: z.int().nullable(),
    }),
  ),
});

/** One workout, also one that isn't finished. */
export const SessionDetailSchema = PastSessionSchema.extend({
  completedAt: z.iso.datetime().nullable(),
}).openapi("SessionDetail");

export const SessionHistorySchema = z
  .object({
    sessions: z.array(PastSessionSchema),
    /** Pass as `before` for the next (older) page; null when there are no more. */
    nextBefore: z.iso.datetime().nullable(),
  })
  .openapi("SessionHistory");

export const listSessionHistoryRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/sessions",
  tags: ["Workout"],
  summary: "The client's finished sessions, newest first, with sets and PRs",
  description: "The client themselves or their active coach (PRD §13).",
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ clientId: z.uuid() }),
    query: z.object({
      /** Only sessions finished before this time (the previous page's `nextBefore`). */
      before: z.iso.datetime().optional(),
    }),
  },
  responses: {
    200: {
      description: "A page of sessions",
      content: { "application/json": { schema: SessionHistorySchema } },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client or their active coach"),
    422: errorResponse("The request is not valid"),
  },
});

const ReadinessAveragesSchema = z.object({
  energy: z.number().min(READINESS_MIN).max(READINESS_MAX).nullable(),
  soreness: z.number().min(READINESS_MIN).max(READINESS_MAX).nullable(),
  checks: z.int().min(0),
});

export const WeeklyDigestSchema = z
  .object({
    weekStart: z.iso.date(),
    weekEnd: z.iso.date(),
    /**
     * Finished workouts this week, against the target the week had (PRD §18). A week with
     * scheduled workouts (calendar mode, §8.3) counts those done against those scheduled.
     */
    completed: z.int().min(0),
    target: z.int().min(1).nullable(),
    /** The week's scheduled workouts that were missed, by date. Empty without a calendar. */
    missed: z.array(z.object({ id: z.uuid(), localDate: z.iso.date(), title: z.string() })),
    workouts: z.array(
      z.object({
        id: z.uuid(),
        localDate: z.iso.date(),
        title: z.string().nullable(),
        completed: z.boolean(),
        readinessEnergy: z.int().nullable(),
        readinessSoreness: z.int().nullable(),
        prCount: z.int().min(0),
        painFlags: z.int().min(0),
      }),
    ),
    prs: z.array(
      PersonalRecordSchema.extend({
        exerciseName: z.string(),
        localDate: z.iso.date(),
        sessionId: z.uuid(),
      }),
    ),
    /** Pain flags written on this week's workouts, and how many are not acknowledged yet. */
    painFlags: z.object({ total: z.int().min(0), open: z.int().min(0) }),
    readiness: ReadinessAveragesSchema,
    previousReadiness: ReadinessAveragesSchema,
    /** Days with at least one food entry. */
    foodLogDays: z.int().min(0).max(7),
  })
  .openapi("WeeklyDigest");

export const getWeeklyDigestRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/digest",
  tags: ["Workout"],
  summary: "One week of a client for their coach: sessions vs target, PRs, pain, readiness, food",
  description:
    "The client themselves or their active coach (PRD §18). A past week is stable: its target " +
    "is the one it had, whatever the plan says now.",
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ clientId: z.uuid() }),
    query: z.object({
      /** Any date in the week, on the viewer's calendar. */
      week: z.iso.date(),
      /** The viewer's today, so a scheduled workout still ahead isn't counted as missed. */
      date: z.iso.date().optional(),
    }),
  },
  responses: {
    200: {
      description: "The week's digest",
      content: { "application/json": { schema: WeeklyDigestSchema } },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client or their active coach"),
    422: errorResponse("The request is not valid"),
  },
});

const ExerciseProgressPointSchema = z.object({
  localDate: z.iso.date(),
  bestE1rmKg: z.number().nullable(),
  bestLoadKg: z.number(),
  bestLoadReps: z.int().min(1),
  bestReps: z.int().min(1),
});

const ExerciseProgressSchema = z.object({
  exerciseId: z.uuid(),
  exerciseName: z.string(),
  primaryMuscles: z.array(z.string()),
  bestLoadKg: z.number(),
  bestLoadReps: z.int().min(1),
  bestLoadDate: z.iso.date(),
  bestE1rmKg: z.number().nullable(),
  bestE1rmLoadKg: z.number().nullable(),
  bestE1rmReps: z.int().min(1).nullable(),
  bestE1rmDate: z.iso.date().nullable(),
  bestReps: z.int().min(1),
  bestRepsLoadKg: z.number(),
  bestRepsDate: z.iso.date(),
  sessionCount: z.int().min(1),
  latestDate: z.iso.date(),
  points: z.array(ExerciseProgressPointSchema),
});

export const ClientProgressSchema = z
  .object({
    totalWorkouts: z.int().min(0),
    streak: z.object({ current: z.int().min(0), best: z.int().min(0) }),
    weeks: z.array(
      z.object({
        weekStart: z.iso.date(),
        weekEnd: z.iso.date(),
        completed: z.int().min(0),
        target: z.int().min(1).nullable(),
        met: z.boolean(),
        dates: z.array(z.iso.date()),
      }),
    ),
    muscleSetsThisWeek: z.array(z.object({ muscle: z.string(), sets: z.int().min(1) })),
    recentPr: PersonalRecordSchema.extend({
      exerciseName: z.string(),
      localDate: z.iso.date(),
      sessionId: z.uuid(),
    }).nullable(),
    exercises: z.array(ExerciseProgressSchema),
  })
  .openapi("ClientProgress");

export const getClientProgressRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/progress",
  tags: ["Workout"],
  summary:
    "The client's workout progress: streaks, 12-week rhythm, muscle focus, PR wall and trends",
  description: "The client themselves or their active coach.",
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ clientId: z.uuid() }),
    query: z.object({
      /** Today's calendar date on the viewer's device. */
      date: z.iso.date(),
    }),
  },
  responses: {
    200: {
      description: "The client's workout progress",
      content: { "application/json": { schema: ClientProgressSchema } },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client or their active coach"),
    422: errorResponse("The request is not valid"),
  },
});

export const getSessionDetailRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/sessions/{sessionId}",
  tags: ["Workout"],
  summary: "One of the client's workouts, with its sets, notes and replies",
  description:
    "The client themselves or their active coach (PRD §13). Also a workout that isn't finished, " +
    "so a note on it can be read.",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ clientId: z.uuid(), sessionId: z.uuid() }) },
  responses: {
    200: {
      description: "The workout",
      content: { "application/json": { schema: SessionDetailSchema } },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client or their active coach"),
    404: errorResponse("No such workout for this client"),
    422: errorResponse("The request is not valid"),
  },
});

/** A past workout as the API sends it, without when it was finished. */
const sessionDto = ({ completedAt: _completedAt, ...row }: PastSession, prs: PersonalRecord[]) => ({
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

/** Mounted by createApp, which signs the caller in first. */
export function historyRoutes(
  users: UserService,
  { calendar, history, nutrition }: Pick<Services, "calendar" | "history" | "nutrition">,
) {
  return createRouter()
    .openapi(listSessionHistoryRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      const user = c.get("user");
      const who = await requireClientAccess(users, user, clientId);
      const { before } = c.req.valid("query");
      // One extra, to know whether there is an older page.
      const rows = await history.list(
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
        ? await history.setsBefore(clientId, exerciseIds, oldest.completedAt)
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
      const who = await requireClientAccess(users, user, clientId);
      const row = await history.get(clientId, sessionId, who === "self" ? null : user.id);
      if (!row) return c.json(errorBody("not_found", "Workout not found."), 404);
      const { completedAt } = row;
      // Only a finished workout sets PRs (PRD §11).
      const earlier = completedAt
        ? await history.setsBefore(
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
      await requireClientAccess(users, c.get("user"), clientId);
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
      const owner = await planOwner(users, c.get("user"), clientId);
      const [targetChanges, all, foodLogDays, scheduledRows, calendarId] = await Promise.all([
        history.targetChanges(clientId, owner),
        history.digest(clientId, previousStart, end),
        nutrition.countLoggedDays(clientId, start, end),
        owner ? calendar.listPast(clientId, owner, start, end) : [],
        thisWeek ? calendar.idOf(clientId, owner) : null,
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
      const target = calendarWeek ? calendarWeek.target : targetForWeek(targetChanges, end);
      const live = all.filter((s) => !s.deleted);
      const week = live.filter((s) => s.localDate >= start);
      const finished = week.filter((s) => s.completedAt !== null);
      // PRs against everything finished before the week's first finished workout (PRD §11).
      const exerciseIds = [
        ...new Set(finished.flatMap((s) => s.sets.map((set) => set.exerciseId))),
      ];
      const first = finished[0]?.completedAt;
      const earlier = first ? await history.setsBefore(clientId, exerciseIds, first) : [];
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
      await requireClientAccess(users, c.get("user"), clientId);

      const today = c.req.valid("query").date;
      const { start, end } = weekOf(today);
      const owner = await planOwner(users, c.get("user"), clientId);
      const [sessions, targetChanges] = await Promise.all([
        history.finished(clientId),
        history.targetChanges(clientId, owner),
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
    });
}
