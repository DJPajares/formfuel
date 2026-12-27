import { createRoute, z } from "@hono/zod-openapi";
import {
  CLIENT_NOTE_KINDS,
  CLIENT_NOTE_SUBJECTS,
  NOTE_LIMITS,
  READINESS_MAX,
  READINESS_MIN,
  SET_LIMITS,
  SET_TYPES,
  TRACKING_MODES,
  WORKOUT_SECTIONS,
} from "@formfuel/shared";

// Live workout mode (PRD §9): the day a client is about to train, with what they lifted last
// time, and the session and set records the device syncs through `POST /sync` (PRD §20.1).

const errorResponse = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
});

const syncFields = {
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
  deletedAt: z.iso.datetime({ offset: true }).nullable(),
};

const readiness = z.int().min(READINESS_MIN).max(READINESS_MAX);

export const WorkoutSessionSchema = z
  .object({
    ...syncFields,
    localDate: z.iso.date(),
    assignmentId: z.uuid().nullable(),
    planDayId: z.uuid().nullable(),
    planDayTitle: z.string().max(120).nullable(),
    /** The scheduled workout it was started from, in calendar mode (PRD §8.3). Left out by
     *  devices on a build from before calendar mode: then the stored link stays. */
    scheduledWorkoutId: z.uuid().nullable().optional(),
    startedAt: z.iso.datetime({ offset: true }),
    completedAt: z.iso.datetime({ offset: true }).nullable(),
    /** The readiness pulse (PRD §16). Sessions queued before it existed have none. */
    // Left out by devices on a build from before the pulse: then the stored values stay.
    readinessEnergy: readiness.nullable().optional(),
    readinessSoreness: readiness.nullable().optional(),
  })
  .openapi("WorkoutSession");

const reps = z.int().min(0).max(SET_LIMITS.repsMax);
const load = z.number().min(0).max(SET_LIMITS.loadKgMax);
const duration = z.int().min(0).max(SET_LIMITS.durationMax);
const position = z.int().min(0).max(99);

export const LoggedSetSchema = z
  .object({
    ...syncFields,
    sessionId: z.uuid(),
    exerciseId: z.uuid(),
    exercisePosition: position,
    position,
    setType: z.enum(SET_TYPES),
    reps,
    loadKg: load,
    durationSeconds: duration.nullable().default(null),
    prescribedRepMin: reps.nullable(),
    prescribedRepMax: reps.nullable(),
    prescribedLoadKg: load.nullable(),
    prescribedRir: z.int().min(0).max(10).nullable(),
    prescribedDurationSeconds: z.int().min(1).max(SET_LIMITS.durationMax).nullable().default(null),
    /** Set when the exercise was swapped for this session: the plan's exercise. */
    swappedFromExerciseId: z.uuid().nullable().default(null),
    completedAt: z.iso.datetime({ offset: true }),
  })
  .openapi("LoggedSet");

/** A client's note or pain flag on their session or one of its exercises (PRD §15). */
export const WorkoutNoteSchema = z
  .object({
    ...syncFields,
    subject: z.enum(CLIENT_NOTE_SUBJECTS),
    /** The session. */
    subjectId: z.uuid(),
    /** The exercise's position in the day for `loggedExercise`; null for `session`. */
    subjectPosition: position.nullable(),
    /** The exercise's name, or the workout's title, as the client saw it. */
    subjectName: z.string().trim().max(120).nullable().default(null),
    /** A plain note or a pain flag. (`kind` names the record type in a sync batch.) */
    noteKind: z.enum(CLIENT_NOTE_KINDS),
    body: z.string().trim().min(1).max(NOTE_LIMITS.bodyMaxLength),
  })
  .openapi("WorkoutNote");

const SwapOptionSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    equipment: z.string().optional(),
    primaryMuscles: z.array(z.string()),
    imagePath: z.string().nullable(),
    videoUrl: z.string().nullable(),
    animationClip: z.string().nullable(),
    defaultCues: z.array(z.string()),
  })
  .openapi("SwapOption");

const WorkoutSetSchema = z.object({
  position: z.int().min(0),
  setType: z.enum(SET_TYPES),
  repMin: z.int().min(0),
  repMax: z.int().min(0),
  targetLoadKg: z.number().nullable(),
  targetRir: z.int().nullable(),
  targetDurationSeconds: z.int().min(1).nullable(),
});

export const WorkoutDaySchema = z
  .object({
    assignmentId: z.uuid(),
    dayId: z.uuid(),
    title: z.string(),
    description: z.string().nullable(),
    exercises: z.array(
      z.object({
        position: z.int().min(0),
        exerciseId: z.uuid(),
        name: z.string(),
        category: z.string(),
        equipment: z.string(),
        trackingMode: z.enum(TRACKING_MODES).nullable(),
        section: z.enum(WORKOUT_SECTIONS).nullable(),
        imagePath: z.string().nullable(),
        videoUrl: z.string().nullable(),
        animationClip: z.string().nullable(),
        primaryMuscles: z.array(z.string()),
        /** Muscles the exercise also works, for the muscle map in the exercise guide. */
        secondaryMuscles: z.array(z.string()),
        /** The plan's cues for this exercise, or the library's when the plan has none. */
        cues: z.array(z.string()),
        restSeconds: z.int().min(0),
        /** Keep moving at an easy pace through the rest (intervals). */
        activeRest: z.boolean(),
        supersetGroup: z.int().nullable(),
        /** Exercises to swap in for this one, sharing a primary muscle. */
        alternatives: z.array(SwapOptionSchema),
        sets: z.array(WorkoutSetSchema),
      }),
    ),
    /** For each exercise, the sets of the last finished session that logged it (pre-fill). */
    previousSets: z.array(
      z.object({
        exerciseId: z.uuid(),
        sessionId: z.uuid(),
        position: z.int().min(0),
        setType: z.enum(SET_TYPES),
        reps: z.int().min(0),
        loadKg: z.number(),
        durationSeconds: z.int().min(0).nullable(),
        prescribedLoadKg: z.number().nullable(),
        prescribedRepMin: z.int().nullable(),
        prescribedRepMax: z.int().nullable(),
        swappedFromExerciseId: z.uuid().nullable(),
        /** Pain was flagged on the exercise or the whole workout that time (sensitive, §20.3). */
        pain: z.boolean(),
        completedAt: z.iso.datetime(),
      }),
    ),
    /** The client's best working sets of these exercises and their swap candidates, from
     *  finished sessions: the most reps at each load, and the most within 1 to 12 reps. For PRs. */
    recordSets: z.array(
      z.object({ exerciseId: z.uuid(), loadKg: z.number(), reps: z.int().min(1) }),
    ),
  })
  .openapi("WorkoutDay");

export const getWorkoutDayRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/workout-days/{dayId}",
  tags: ["Workout"],
  summary: "A day of the client's active plan, ready to train, with last time's sets",
  description: "Only the client themselves. The day must be in their active plan.",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ clientId: z.uuid(), dayId: z.uuid() }) },
  responses: {
    200: {
      description: "The day",
      content: { "application/json": { schema: WorkoutDaySchema } },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client"),
    404: errorResponse("The day isn't in the client's active plan"),
    422: errorResponse("The request is not valid"),
  },
});

export const listOpenWorkoutsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/open-workouts",
  tags: ["Workout"],
  summary: "The client's workout in progress, with its sets, to go on with on another device",
  description:
    "Only the client themselves. The latest unfinished workout of the past week, and the one the " +
    "device has open (`known`), whatever became of it. Deleted sets are included, so an undone " +
    "set is undone everywhere.",
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ clientId: z.uuid() }),
    query: z.object({ known: z.uuid().optional() }),
  },
  responses: {
    200: {
      description: "The workouts",
      content: {
        "application/json": {
          schema: z
            .object({
              workouts: z.array(
                z.object({ session: WorkoutSessionSchema, sets: z.array(LoggedSetSchema) }),
              ),
            })
            .openapi("OpenWorkouts"),
        },
      },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client"),
    422: errorResponse("The request is not valid"),
  },
});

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

const NoteReplySchema = z
  .object({
    id: z.uuid(),
    coachId: z.uuid(),
    coachName: z.string(),
    body: z.string(),
    createdAt: z.iso.datetime(),
  })
  .openapi("NoteReply");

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

const ReplyParamSchema = z.object({ clientId: z.uuid(), noteId: z.uuid() });

export const replyToNoteRoute = createRoute({
  method: "put",
  path: "/clients/{clientId}/notes/{noteId}/reply",
  tags: ["Workout"],
  summary: "Reply to a client's note or pain flag",
  description:
    "The client's active coach (PRD §15). One reply per coach: a new one replaces the last. " +
    "Replying to a pain flag acknowledges it.",
  security: [{ bearerAuth: [] }],
  request: {
    params: ReplyParamSchema,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z
            .object({ body: z.string().trim().min(1).max(NOTE_LIMITS.bodyMaxLength) })
            .strict(),
        },
      },
    },
  },
  responses: {
    200: {
      description: "The reply",
      content: {
        "application/json": {
          schema: z.object({
            reply: NoteReplySchema,
            acknowledgedAt: z.iso.datetime().nullable(),
          }),
        },
      },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client's active coach"),
    404: errorResponse("No such note for this client"),
    422: errorResponse("The request is not valid"),
  },
});

export const removeReplyRoute = createRoute({
  method: "delete",
  path: "/clients/{clientId}/notes/{noteId}/reply",
  tags: ["Workout"],
  summary: "Take back your reply to a client's note",
  description: "Opens a pain flag again when it was this reply that acknowledged it (PRD §15).",
  security: [{ bearerAuth: [] }],
  request: { params: ReplyParamSchema },
  responses: {
    200: {
      description: "Removed, or already gone",
      content: {
        "application/json": {
          schema: z.object({
            /** When the note is a pain flag that is still acknowledged. */
            acknowledgedAt: z.iso.datetime().nullable(),
          }),
        },
      },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client's active coach"),
    422: errorResponse("The request is not valid"),
  },
});

/** How long a reply waits on the client's Today. */
export const UNSEEN_REPLY_DAYS = 14;

export const listUnseenRepliesRoute = createRoute({
  method: "get",
  path: "/me/replies",
  tags: ["Workout"],
  summary: "Your coaches' replies you haven't put away yet, newest first",
  description: "Only the caller's own, from the last 14 days (PRD §15).",
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "The replies",
      content: {
        "application/json": {
          schema: z.object({
            replies: z.array(
              NoteReplySchema.extend({
                note: z.object({
                  kind: z.enum(CLIENT_NOTE_KINDS),
                  body: z.string(),
                  subjectName: z.string().nullable(),
                  wholeWorkout: z.boolean(),
                }),
                session: z.object({
                  id: z.uuid(),
                  localDate: z.iso.date(),
                  title: z.string().nullable(),
                }),
              }),
            ),
          }),
        },
      },
    },
    401: errorResponse("Not signed in"),
  },
});

export const markReplySeenRoute = createRoute({
  method: "post",
  path: "/me/replies/{replyId}/seen",
  tags: ["Workout"],
  summary: "Put a coach's reply away",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ replyId: z.uuid() }) },
  responses: {
    204: { description: "Put away" },
    401: errorResponse("Not signed in"),
    404: errorResponse("No such reply to one of your notes"),
    422: errorResponse("The request is not valid"),
  },
});

export const acknowledgePainFlagRoute = createRoute({
  method: "post",
  path: "/clients/{clientId}/notes/{noteId}/acknowledge",
  tags: ["Workout"],
  summary: "Acknowledge a client's pain flag, so it stops being highlighted",
  description:
    "The client's active coach, or the client in solo mode. Acknowledging again changes nothing.",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ clientId: z.uuid(), noteId: z.uuid() }) },
  responses: {
    200: {
      description: "Acknowledged",
      content: {
        "application/json": { schema: z.object({ acknowledgedAt: z.iso.datetime() }) },
      },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client's active coach"),
    404: errorResponse("No such pain flag for this client"),
    422: errorResponse("The request is not valid"),
  },
});

export const PainFlagSchema = z
  .object({
    id: z.uuid(),
    body: z.string(),
    createdAt: z.iso.datetime(),
    /** True for a flag on the whole workout; false for one on an exercise. */
    wholeWorkout: z.boolean(),
    /** The exercise (or workout) it is about, as the client saw it; null if unknown. */
    subjectName: z.string().nullable(),
    /** The workout's local date and title. */
    localDate: z.iso.date(),
    sessionTitle: z.string().nullable(),
  })
  .openapi("PainFlag");

export const listPainFlagsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/pain-flags",
  tags: ["Workout"],
  summary: "The client's pain flags not acknowledged yet, oldest first",
  description:
    "The client's active coach, or the client in solo mode. Includes flags from workouts still in progress or never finished, so none is missed (PRD §15).",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ clientId: z.uuid() }) },
  responses: {
    200: {
      description: "Open pain flags",
      content: { "application/json": { schema: z.object({ flags: z.array(PainFlagSchema) }) } },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client's active coach"),
    422: errorResponse("The request is not valid"),
  },
});
