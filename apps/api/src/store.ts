import { Prisma, type PrismaClient } from "@formfuel/db";
import {
  addDays,
  type CoachingFormat,
  countSupersets,
  type DayType,
  blockCalendar,
  type DurationExercise,
  type IsoWeekday,
  isBlockOver,
  isTrackingMode,
  isWorkoutSection,
  MAX_QUEUED_BLOCKS,
  nextBlockStart,
  type TrackingMode,
  type WorkoutSection,
  uuidv7,
  weeksToEndThisWeek,
  type PlanFrequency,
  estimateDayMinutes,
  E1RM_MAX_REPS,
  cleanGymSets,
  type ExerciseAvailabilityRecord,
  type GymRecord,
  type FavoriteMealRecord,
  type FoodEntryRecord,
  CLIENT_NOTE_KINDS,
  CLIENT_NOTE_SUBJECTS,
  incomingWins,
  type LoggedSetRecord,
  type WorkoutDayRecord,
  type WorkoutNoteKind,
  type WorkoutNoteRecord,
  type WorkoutCopy,
  type WorkoutSessionRecord,
  type NutritionMacros,
  type NutritionCheckInRecord,
  type NutritionLevel,
  DEFAULT_NUTRITION_LEVEL,
  latestCheckInPerDate,
  uuidv7Time,
  type RecordSet,
  resolveNutritionDay,
  resolveTrainingWith,
  type ScheduleMode,
  type CoachPlan,
  type SetType,
  swapSuggestions,
  targetChangeDate,
  type ExerciseProgressSet,
  type WeeklyTargetChangeRecord,
  lengthKeepsEnd,
  remainingLength,
  isClientMoveAllowed,
} from "@formfuel/shared";

/** The user fields the API returns and authorizes with. */
export interface UserRecord {
  id: string;
  displayName: string;
  unitPreference: "kg" | "lb";
  isCoach: boolean;
  /** Solo mode (PRD §19). Only in effect while the user has no active coach. */
  selfCoached: boolean;
  /** Days a week they can train (1 to 7), for the block fit check (PRD §8.5). */
  trainingDaysPerWeek: number | null;
}

/** One line in the notifications inbox, read from activity that is already stored. */
export interface InboxEventRecord {
  /** Stable across reads: the kind and the row it comes from. */
  id: string;
  kind:
    | "workoutFinished"
    | "painFlag"
    | "note"
    | "inviteAccepted"
    | "workoutsScheduled"
    | "workoutMoved"
    | "coachReplied";
  /** Which view it belongs to: a coach's client activity, or the client's own plan. */
  view: "coach" | "client";
  at: Date;
  /** The client (coach view) or the coach (client view) it is about. */
  personId: string;
  personName: string;
  /** The workout's day title, when there is one. Never a note's or pain flag's text. */
  title: string | null;
  /** How many workouts, for workoutsScheduled. */
  count: number | null;
  /** The workout's new date, for workoutMoved. */
  date?: string;
  /** The workout it is about, to open it. */
  sessionId?: string | null;
}

export interface UserUpdate {
  displayName?: string | undefined;
  unitPreference?: "kg" | "lb" | undefined;
  isCoach?: true | undefined;
  selfCoached?: boolean | undefined;
  trainingDaysPerWeek?: number | null | undefined;
}

/** A coach's Profile, as people they invite and their clients see it. Empty fields are null. */
export interface CoachProfileRecord {
  headline: string | null;
  bio: string | null;
  location: string | null;
  format: CoachingFormat | null;
  specialties: string[];
  experienceYears: number | null;
  checkIns: string | null;
  languages: string | null;
  certifications: string | null;
  takingClients: boolean;
}

/** What anyone holding an invite link may see before accepting it. */
export interface InviteRecord {
  id: string;
  coachId: string;
  coachName: string;
  clientName: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
}

export type AcceptResult = "accepted" | "unavailable" | "alreadyCoached";

/** One of a coach's active clients. `name` falls back to the name the coach put on the invite. */
export interface ClientSummary {
  clientId: string;
  name: string | null;
  since: Date;
}

export interface CoachSummary {
  coachId: string;
  name: string;
  since: Date;
}

export interface ExerciseRecord {
  id: string;
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string;
  category: string;
  imagePath: string | null;
  videoUrl: string | null;
  /** A licensed library clip's file name (seeded exercises only). */
  animationClip: string | null;
  defaultCues: string[];
}

/** One exercise in the client's last finished session that logged it. */
export interface LastLoggedExerciseRecord {
  /** The client's calendar date of that session. */
  localDate: string;
  sets: { setType: SetType; reps: number; loadKg: number; durationSeconds: number | null }[];
}

/** An exercise in the Exercises list; `isCustom` when it is the caller's own (PRD §7.1). */
export interface ExerciseListRecord extends ExerciseRecord {
  isCustom: boolean;
}

/** The editable fields of a coach's custom exercise, already validated and normalized. */
export interface ExerciseInput {
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string;
  category: string;
  defaultCues: string[];
  videoUrl: string | null;
}

export type DeleteExerciseResult = "deleted" | "notFound" | "inUse";

export interface PlanSetRecord {
  id: string;
  position: number;
  setType: SetType;
  repMin: number;
  repMax: number;
  targetLoadKg: number | null;
  targetRir: number | null;
  targetDurationSeconds: number | null;
}

export interface PlanExerciseRecord {
  id: string;
  position: number;
  exerciseId: string;
  supersetGroup: number | null;
  restSeconds: number;
  trackingMode: TrackingMode | null;
  section: WorkoutSection | null;
  activeRest: boolean;
  cues: string[];
  exercise: ExerciseRecord;
  sets: PlanSetRecord[];
}

export interface PlanDayRecord {
  id: string;
  position: number;
  title: string;
  description: string | null;
  exercises: PlanExerciseRecord[];
}

/** A day in the plans list: enough to draw the rotation strip on a plan card. */
export interface PlanSummaryDayRecord {
  title: string;
  exerciseCount: number;
  estimatedMinutes: number;
}

/** Someone training on the plan now: an active client of its coach, or the coach in solo mode. */
export interface PlanAssigneeRecord {
  id: string;
  displayName: string;
  isSelf: boolean;
}

/** A plan's block settings (PRD §6.1, §8.5). */
export interface PlanBlockSettings {
  frequency: PlanFrequency;
  weeklyTarget: number | null;
  weeklyTargetMax: number | null;
  /** ISO weekdays (1 = Monday) for calendar quick fill. */
  suggestedWeekdays: IsoWeekday[];
}

export interface PlanSummaryRecord extends PlanBlockSettings {
  id: string;
  title: string;
  description: string | null;
  isTemplate: boolean;
  dayCount: number;
  days: PlanSummaryDayRecord[];
  supersetCount: number;
  assignees: PlanAssigneeRecord[];
  updatedAt: string;
}

/** The plans-list fields worked out from a plan's days (PRD §6, §8.1). */
export function summarizePlanDays(
  days: readonly { title: string; exercises: readonly DurationExercise[] }[],
): Pick<PlanSummaryRecord, "dayCount" | "days" | "supersetCount"> {
  return {
    dayCount: days.length,
    days: days.map((day) => ({
      title: day.title,
      exerciseCount: day.exercises.length,
      estimatedMinutes: estimateDayMinutes(day.exercises),
    })),
    supersetCount: days.reduce((sum, day) => sum + countSupersets(day.exercises), 0),
  };
}

/** Assignees in a stable order: the coach first, then clients by name. */
export function sortAssignees(list: PlanAssigneeRecord[]): PlanAssigneeRecord[] {
  return list.toSorted(
    (a, b) => Number(b.isSelf) - Number(a.isSelf) || a.displayName.localeCompare(b.displayName),
  );
}

export interface PlanDetailRecord extends PlanBlockSettings {
  id: string;
  title: string;
  description: string | null;
  isTemplate: boolean;
  days: PlanDayRecord[];
  updatedAt: string;
}

export interface PlanCreateInput {
  title: string;
  description?: string | null | undefined;
  weeklyTarget?: number | null | undefined;
}

export interface PlanSaveInput {
  title: string;
  description: string | null;
  weeklyTarget: number | null;
  /** Left out: kept as they are. */
  frequency?: PlanFrequency | undefined;
  weeklyTargetMax?: number | null | undefined;
  suggestedWeekdays?: IsoWeekday[] | undefined;
  days: {
    id?: string | undefined;
    title: string;
    description: string | null;
    exercises: {
      exerciseId: string;
      supersetGroup?: number | null | undefined;
      restSeconds: number;
      trackingMode?: TrackingMode | null | undefined;
      section?: WorkoutSection | null | undefined;
      activeRest?: boolean | undefined;
      cues: string[];
      sets: {
        setType: SetType;
        repMin: number;
        repMax: number;
        targetLoadKg: number | null;
        targetRir: number | null;
        targetDurationSeconds?: number | null | undefined;
      }[];
    }[];
  }[];
}

export interface ClientSummaryRecord {
  id: string;
  displayName: string;
  unitPreference: "kg" | "lb";
  /** The client trains on one of this coach's plans now: their calendar, or a rotation. */
  hasPlan: boolean;
}

export interface NutritionTargetRecord extends NutritionMacros {
  id: string;
  dayType: DayType;
  effectiveFrom: string;
}

export interface NutritionTargetsDayRecord {
  date: string;
  hasWorkout: boolean;
  /** A workout is scheduled on the date, in calendar mode (PRD §8.3). */
  scheduled: boolean;
  dayType: DayType;
  training: NutritionTargetRecord | null;
  rest: NutritionTargetRecord | null;
  activeTarget: NutritionTargetRecord | null;
  /** How much detail the same coach asks the client to track (PRD §12.3). */
  level: NutritionLevel;
  /** The same coach's meal picks for the client, oldest first. */
  picks: MealPickRecord[];
}

/** A meal a coach suggests to a client, added by the client with one tap (PRD §12.3). */
export interface MealPickRecord extends NutritionMacros {
  id: string;
  name: string;
}

/** A named food entry with when it was logged, for "usual" meal suggestions (PRD §12.3). */
export interface RecentFoodRecord extends NutritionMacros {
  name: string;
  localDate: string;
  /** When the device logged it (from its UUIDv7 id); the device turns it into its local hour. */
  loggedAt: string;
}

export interface NutritionTargetsSetInput {
  effectiveFrom: string;
  training?: NutritionMacros | null | undefined;
  rest?: NutritionMacros | null | undefined;
}

/** A client's plan assignment (PRD §5). */
export interface AssignmentRecord {
  id: string;
  planId: string;
  planTitle: string;
  scheduleMode: ScheduleMode;
  startedAt: Date;
}

/** A plan day on one of the client's calendar dates, in calendar mode (PRD §8.3). */
export interface ScheduledWorkoutRecord {
  id: string;
  assignmentId: string;
  /** Null once the plan day was deleted. */
  planDayId: string | null;
  /** The day's current title, or the copy made when it was scheduled once the day is gone. */
  title: string;
  localDate: string;
  /** The date of the earliest non-deleted session started from it, or null while unstarted. */
  startedDate: string | null;
  /** The date of the completed session started from it, or null while it isn't done. */
  doneDate: string | null;
  /** The date it was planned on, when the client moved it to another day themselves. */
  movedFrom: string | null;
  /** The date its planner chose, wherever the client moved or trained it. */
  plannedOn: string;
}

/** New scheduled workouts, with ids from the device that placed them (UUIDv7). */
export interface ScheduledWorkoutInput {
  id: string;
  planDayId: string;
  localDate: string;
}

export type AddScheduledResult = "added" | "badDay";
export type MoveScheduledResult = "moved" | "notFound" | "locked";
export type RemoveScheduledResult = "removed" | "notFound" | "locked";

/**
 * One workout to put on the client's calendar (PRD §8.3): a day of one of the coach's library
 * plans (copied into the client's calendar), a day already on the client's calendar (used as it
 * is), or a new, empty session with a title. Exactly one of `sourceDayId` and `title` is set.
 */
export interface CalendarEntryInput {
  id: string;
  localDate: string;
  sourceDayId?: string;
  title?: string;
}

export interface AddToCalendarInput {
  entries: readonly CalendarEntryInput[];
  /** First removes the calendar's workouts dated in this range that aren't done. */
  replace: { from: string; to: string } | null;
  /** The title of the client's calendar plan, when one is made. */
  calendarTitle: string;
  /**
   * The library plan being spread, if any: recorded as the calendar's source, so the plans list
   * shows the client as training on it.
   */
  planId: string | null;
}

export type AddToCalendarResult =
  | { kind: "added"; planId: string }
  | { kind: "notFound" }
  | { kind: "full" }
  | { kind: "conflict" };

export type AssignPlanResult =
  | {
      kind: "assigned";
      assignment: AssignmentRecord;
      /** Switching this plan to rotation: the scheduled workouts it removed, for undo (§8.3). */
      removed: ScheduledWorkoutInput[];
    }
  | { kind: "notFound" }
  | { kind: "conflict" };

/** The most workouts a client's calendar holds that aren't done (PRD §8.3). Each date has its
 *  own session, so this is about a year of training ahead. */
export const MAX_CALENDAR_DAYS = 400;

/** How long a calendar keeps a finished workout's own copy, so its last weeks can be repeated. */
export const KEEP_DONE_DAYS = 56;

/** One session on the client's calendar, as the session editor opens it (PRD §8.3). */
export interface ScheduledSessionRecord {
  id: string;
  localDate: string;
  /** The client started or did it, so it stays as they have it: it can't be edited. */
  locked: boolean;
  day: PlanDayRecord;
}

/** The workout one calendar session holds: its title, notes and exercises. */
export type SessionInput = Omit<PlanSaveInput["days"][number], "id">;

export type SaveSessionResult =
  { kind: "saved"; session: ScheduledSessionRecord } | "notFound" | "locked" | "invalidExercise";

/** One block of a client's program (PRD §8.5). */
export interface ProgramBlockRecord extends PlanBlockSettings {
  id: string;
  planId: string;
  planTitle: string;
  dayCount: number;
  scheduleMode: ScheduleMode;
  status: "ended" | "current" | "queued";
  startsOn: string | null;
  endedOn: string | null;
  lengthWeeks: number | null;
  lengthSessions: number | null;
  /** ISO weekdays quick fill uses when a calendar block starts. */
  weekdays: IsoWeekday[];
  /** Completed, non-deleted sessions logged under this block. */
  completedSessions: number;
}

export interface AddBlockInput {
  planId: string;
  /** After the last block, or from next Monday (the current block ends this Sunday). */
  start: "after" | "nextMonday";
  lengthWeeks: number | null;
  lengthSessions: number | null;
  scheduleMode: ScheduleMode;
  weekdays: IsoWeekday[];
}

export type AddBlockResult =
  | { kind: "added"; blockId: string; status: "current" | "queued" }
  | { kind: "notFound" }
  | { kind: "tooMany" }
  | { kind: "conflict" };

export interface BlockLengthUpdate {
  lengthWeeks: number | null;
  lengthSessions: number | null;
}

/** What rotation, duration and muscle tags need from the active plan (PRD §8). */
export interface ActiveAssignmentRecord extends AssignmentRecord {
  /** The coach's library plan the client's copy came from; null when it was deleted. */
  sourcePlanId: string | null;
  /** The weekdays a calendar block was filled on, else the plan's suggested ones (PRD §6.1). */
  weekdays: number[];
  weeklyTarget: number | null;
  frequency: PlanFrequency;
  weeklyTargetMax: number | null;
  /** The block's start and length (PRD §8.5); null for older assignments. */
  startsOn: string | null;
  lengthWeeks: number | null;
  lengthSessions: number | null;
  days: {
    id: string;
    position: number;
    title: string;
    description: string | null;
    muscleTagsOverride: string[];
    exercises: {
      restSeconds: number;
      supersetGroup: number | null;
      primaryMuscles: string[];
      sets: { setType: SetType; targetDurationSeconds?: number | null }[];
    }[];
  }[];
}

/** One active client's week, for the coach's client list (PRD §13). */
export interface ClientActivityRecord {
  clientId: string;
  /** Whether this coach has a plan running for them. */
  hasPlan: boolean;
  /** The active plan's weekly target; null without a plan or target. */
  weeklyTarget: number | null;
  /** The active assignment's schedule mode; rotation without a plan. */
  scheduleMode: ScheduleMode;
  /** In calendar mode, the date of its last scheduled workout, or null. */
  lastScheduledDate: string | null;
  /** In calendar mode, the active assignment's scheduled workouts in the week. */
  scheduled: ScheduledWorkoutRecord[];
  /** Non-deleted sessions started in the week. */
  sessions: { localDate: string; completed: boolean }[];
  /** The local date of the last finished session, or null. */
  lastSessionDate: string | null;
  /** Days in the week with at least one food entry or an answered check-in (PRD §12.3). */
  foodLogDays: number;
  /** Pain flags on the client's sessions the coach hasn't acknowledged, from any week. */
  openPainFlags: number;
}

/** A finished session with its sets, for session history (PRD §13). */
/** A workout in a digest week: deleted ones only count for their pain flags. */
export interface DigestSessionRecord {
  id: string;
  localDate: string;
  title: string | null;
  completedAt: Date | null;
  deleted: boolean;
  readinessEnergy: number | null;
  readinessSoreness: number | null;
  /** Its sets that are not deleted, with the exercise's name. */
  sets: (RecordSet & { exerciseName: string })[];
  /** The client's pain flags on the workout and its exercises. */
  painFlags: { acknowledged: boolean }[];
}

/** A finished workout with sets and muscle metadata, oldest first, for client progress. */
export interface ProgressSessionRecord {
  id: string;
  localDate: string;
  sets: ExerciseProgressSet[];
}

export interface SessionHistoryRecord {
  id: string;
  localDate: string;
  title: string | null;
  startedAt: Date;
  completedAt: Date;
  readinessEnergy: number | null;
  readinessSoreness: number | null;
  /** The client's notes on the session and its exercises, oldest first. */
  notes: SessionNoteRecord[];
  sets: {
    id: string;
    exerciseId: string;
    exerciseName: string;
    swappedFromName: string | null;
    exercisePosition: number;
    position: number;
    setType: SetType;
    reps: number;
    loadKg: number;
    durationSeconds: number | null;
    prescribedRepMin: number | null;
    prescribedRepMax: number | null;
    prescribedLoadKg: number | null;
    prescribedRir: number | null;
    prescribedDurationSeconds: number | null;
    category?: string;
  }[];
}

/** A client's note or pain flag in session history (PRD §15). */
export interface SessionNoteRecord {
  id: string;
  /** The exercise's position in the day, or null for the whole session. */
  exercisePosition: number | null;
  kind: WorkoutNoteKind;
  body: string;
  /** The exercise's name, or the workout's title, as the client saw it. */
  subjectName: string | null;
  createdAt: Date;
  acknowledgedAt: Date | null;
  /** Their coaches' replies, oldest first; only their own for a coach. */
  replies: NoteReplyRecord[];
}

export interface NoteReplyRecord {
  id: string;
  coachId: string;
  coachName: string;
  body: string;
  createdAt: Date;
}

/** A reply the client hasn't put away yet, with what it answers (PRD §15). */
export interface UnseenReplyRecord extends NoteReplyRecord {
  note: { kind: WorkoutNoteKind; body: string; subjectName: string | null; wholeWorkout: boolean };
  session: { id: string; localDate: string; title: string | null };
}

/** One of the client's workouts, also one in progress, never finished or dropped with a note. */
export type SessionDetailRecord = Omit<SessionHistoryRecord, "completedAt"> & {
  completedAt: Date | null;
};

/** A pain flag the coach hasn't acknowledged, with the workout it was written in (PRD §15). */
export interface PainFlagRecord {
  id: string;
  body: string;
  createdAt: Date;
  wholeWorkout: boolean;
  subjectName: string | null;
  localDate: string;
  sessionTitle: string | null;
}

/** The outcome of one synced record (PRD §20.1). */
export type SyncStatus = "applied" | "stale" | "forbidden" | "retry";

/**
 * One exercise in a client's availability list: each exercise in their plans or logged history,
 * plus any with availability recorded. Gym ids are only those of gyms that still exist;
 * `updatedAt` is null when it was never set.
 */
export interface ExerciseAvailabilityListRecord {
  exerciseId: string;
  name: string;
  primaryMuscles: string[];
  gymIds: string[];
  notGymIds: string[];
  updatedAt: string | null;
}

export interface ExerciseAvailabilityList {
  gyms: GymRecord[];
  exercises: ExerciseAvailabilityListRecord[];
}

export type SavePlanResult =
  | { kind: "saved"; plan: PlanDetailRecord }
  | { kind: "notFound" }
  | { kind: "invalidExercise" }
  | { kind: "tooManyDays" }
  /** A client's calendar is edited one session at a time (PRD §8.3), never as a whole plan. */
  | { kind: "calendar" };

/** A library plan's day cap, as in the builder. A client's calendar holds up to
 *  `MAX_CALENDAR_DAYS` sessions. */
export const MAX_LIBRARY_PLAN_DAYS = 14;

/**
 * Data access the API routes need. Routes depend on this interface, so tests run against an
 * in-memory store and production against Prisma.
 */
export interface Store {
  /** Returns the user, creating the row on their first request. */
  ensureUser(id: string, defaults: { displayName: string }): Promise<UserRecord>;
  updateUser(id: string, update: UserUpdate): Promise<UserRecord>;
  /**
   * Deletes the user and everything that is theirs, including the plans they made for clients.
   * Other people's logs stay: a custom exercise they were given is retired, not deleted.
   */
  deleteUser(id: string, now: Date): Promise<void>;
  /** Days a week the user can train (PRD §8.5), or null when not set or no such user. */
  trainingDaysOf(id: string): Promise<number | null>;
  /** True only while `coachId` is the client's coach with status `active`. */
  isActiveCoachOf(coachId: string, clientId: string): Promise<boolean>;
  /** True while the user has an active coach. */
  hasActiveCoach(clientId: string): Promise<boolean>;
  /**
   * Whose plan the client trains with: their chosen active coach, or their own id in solo mode.
   * With no valid choice, their oldest active coach, else themselves when solo, else null.
   */
  trainingWith(clientId: string): Promise<string | null>;
  /** Records whose plan the client trains with. The caller checks that it's allowed. */
  setTrainingWith(clientId: string, coachId: string): Promise<void>;

  createInvite(input: {
    coachId: string;
    tokenHash: string;
    clientName: string | null;
    expiresAt: Date;
  }): Promise<{ id: string; clientName: string | null; expiresAt: Date }>;
  findInvite(tokenHash: string): Promise<InviteRecord | null>;
  /**
   * Uses the invite and makes its coach one of the client's active coaches, all or nothing; with
   * `trainNow`, the client trains with that coach from now. `unavailable` when the invite was used
   * or expired meanwhile; `alreadyCoached` when that coach already coaches the client.
   */
  acceptInvite(
    inviteId: string,
    clientId: string,
    now: Date,
    trainNow: boolean,
  ): Promise<AcceptResult>;
  /** The coach's active clients, oldest relationship first. */
  listClients(coachId: string): Promise<ClientSummary[]>;
  /** The client's active coaches, oldest relationship first. */
  listCoaches(clientId: string): Promise<CoachSummary[]>;
  /** The coach's Profile, or null when they haven't written one. */
  coachProfile(userId: string): Promise<CoachProfileRecord | null>;
  /** Replaces the coach's Profile with `profile`, creating it on the first save. */
  saveCoachProfile(userId: string, profile: CoachProfileRecord): Promise<CoachProfileRecord>;
  /** The coach's plan, and how many clients are connected to them (PRD §14.3). */
  coachPlan(userId: string): Promise<{ plan: CoachPlan; clients: number }>;
  /**
   * Ends the active relationship between them, and the client's active assignment of a plan the
   * coach owns. Logged sessions don't change, so the client's history stays theirs. Returns
   * false when there was no active relationship.
   */
  endRelationship(coachId: string, clientId: string, now: Date): Promise<boolean>;
  /** Lists global exercises and the caller's own custom exercises. */
  listExercises(userId: string, query?: string): Promise<ExerciseListRecord[]>;
  /**
   * The exercises in plans the caller owns (calendar copies included), most recently saved first, each
   * once: the exercise picker's "Recent in your plans". At most `limit`.
   */
  recentExerciseIds(ownerId: string, limit: number): Promise<string[]>;
  /**
   * The sets the client logged for this exercise in their last finished session that has it, for
   * the coach's "last did it" while planning. Null when they have never logged it.
   */
  lastLoggedExercise(
    clientId: string,
    exerciseId: string,
  ): Promise<LastLoggedExerciseRecord | null>;
  createExercise(coachId: string, input: ExerciseInput): Promise<ExerciseListRecord>;
  /** Null unless the exercise is the coach's own: library exercises are read-only. */
  updateExercise(
    coachId: string,
    exerciseId: string,
    input: ExerciseInput,
  ): Promise<ExerciseListRecord | null>;
  /**
   * Deletes the coach's own exercise. `inUse` while any plan or logged set (performed or swapped
   * from) refers to it, so plans and history never change (PRD §5).
   */
  deleteExercise(coachId: string, exerciseId: string): Promise<DeleteExerciseResult>;
  /** Lists the plans and templates owned by `coachId`. */
  listPlans(coachId: string): Promise<PlanSummaryRecord[]>;
  /** Returns a plan or template owned by `coachId`, or null if missing or owned by someone else. */
  getPlan(coachId: string, planId: string): Promise<PlanDetailRecord | null>;
  createPlan(coachId: string, input: PlanCreateInput): Promise<PlanDetailRecord>;
  /**
   * Saves the plan. When its weekly target changes, each client it is assigned to gets the new
   * target from `localDate` (the coach's today) on, so past weeks keep theirs.
   */
  savePlan(
    coachId: string,
    planId: string,
    input: PlanSaveInput,
    localDate: string,
  ): Promise<SavePlanResult>;
  /** Deletes the plan; clients it was assigned to have no weekly target from then on. */
  deletePlan(coachId: string, planId: string, now: Date): Promise<boolean>;
  /**
   * Copies a plan or template owned by `coachId` into a new, independent plan (`asTemplate`
   * false) or template (true). Null if the source is missing or owned by someone else.
   */
  copyPlan(
    coachId: string,
    planId: string,
    options: { asTemplate: boolean; title?: string | undefined },
  ): Promise<PlanDetailRecord | null>;
  /**
   * Makes `planId` (owned by `coachId`) the client's active assignment, ending the previous one.
   * A template is copied first, so the client gets their own plan (PRD §5). Assigning the plan
   * that is already active only changes its schedule mode, when another is given. Leaving
   * calendar mode (another plan, or rotation) removes the old schedule's workouts dated on or
   * after `localDate` that aren't done; past and done ones stay (PRD §8.3). The plan's weekly
   * target applies to the client from `localDate` (the coach's today) on.
   */
  assignPlan(
    coachId: string,
    clientId: string,
    planId: string,
    now: Date,
    localDate: string,
    scheduleMode: ScheduleMode,
  ): Promise<AssignPlanResult>;
  /**
   * The client's scheduled workouts dated `from` to `to`, inclusive, of one assignment, or of any
   * of theirs when `assignmentId` is null (PRD §8.3). `coachId` keeps only that coach's calendars.
   */
  listScheduled(
    clientId: string,
    from: string,
    to: string,
    assignmentId: string | null,
    coachId?: string | null,
  ): Promise<ScheduledWorkoutRecord[]>;
  /** The client's first scheduled workout of this assignment dated after `after`, not done. */
  nextScheduled(
    clientId: string,
    assignmentId: string,
    after: string,
  ): Promise<ScheduledWorkoutRecord | null>;
  /**
   * Places plan days on dates for the client's assignment. Ids already stored are left as they
   * are, so a repeated write changes nothing. With `replaceFrom`, first removes the assignment's
   * workouts dated on or after it that aren't done (a quick fill over earlier dates). `badDay`
   * when a day isn't in the assignment's plan; nothing is written then.
   */
  addScheduled(
    clientId: string,
    assignmentId: string,
    entries: readonly ScheduledWorkoutInput[],
    replaceFrom: string | null,
  ): Promise<AddScheduledResult>;
  /** Moves one of the assignment's scheduled workouts to another date, unless it is done. */
  moveScheduled(
    clientId: string,
    assignmentId: string,
    id: string,
    localDate: string,
  ): Promise<MoveScheduledResult>;
  /** The client's own move, within the limits of `isClientMoveAllowed`. Their coach is told. */
  moveScheduledByClient(
    clientId: string,
    assignmentId: string,
    id: string,
    localDate: string,
    /** The date it was on when the client chose: on another one by now, their coach moved it. */
    from: string | null,
    now: Date,
  ): Promise<MoveScheduledResult | "outOfRange" | "changed">;
  /** Removes one of the assignment's scheduled workouts, unless it is done: a done one is history
   *  that past weeks count. Its calendar workout goes too once nothing else is scheduled with it
   *  and no session of it is in progress. */
  removeScheduled(
    clientId: string,
    assignmentId: string,
    id: string,
  ): Promise<RemoveScheduledResult>;
  /**
   * Puts workouts on the client's calendar (PRD §8.3), the simple planning model: the client has
   * one calendar, a plan only `coachId` edits, holding the days scheduled on it. Every date gets
   * its own copy of the workout, so editing or removing one session never changes another, or
   * the library plan. Without such a calendar (no plan, or one that isn't this coach's copy for the client)
   * a new one starts today and the old assignment ends; a rotation one switches to the calendar.
   * Queued blocks are removed. Afterwards, a calendar day goes `KEEP_DONE_DAYS` after every workout
   * scheduled with it is done (history keeps its title), and so does a copy this call made or replaced that is
   * left unused. A missed workout keeps its day. `notFound` when a source day isn't
   * one of the coach's library plans or the client's calendar: nothing is written then.
   */
  addToCalendar(
    coachId: string,
    clientId: string,
    input: AddToCalendarInput,
    now: Date,
    localDate: string,
  ): Promise<AddToCalendarResult>;
  /** One session on the calendar `assignmentId`, with its workout, or null. */
  getScheduledSession(
    clientId: string,
    assignmentId: string,
    id: string,
  ): Promise<ScheduledSessionRecord | null>;
  /**
   * Replaces one calendar session's workout (PRD §8.3). Only that date changes: a workout an
   * older calendar shares with other dates is split off first. `done` when the session is done
   * (history), `invalidExercise` when an exercise isn't the library's or `coachId`'s own.
   */
  saveScheduledSession(
    coachId: string,
    clientId: string,
    assignmentId: string,
    id: string,
    input: SessionInput,
  ): Promise<SaveSessionResult>;
  /**
   * The client's active assignment of a plan `coachId` owns (the client's own id in solo mode),
   * with its plan days, or null. Null `coachId`: nobody plans for the client, so null.
   */
  findActiveAssignment(
    clientId: string,
    coachId: string | null,
  ): Promise<ActiveAssignmentRecord | null>;
  /**
   * The client's program (PRD §8.5): ended blocks oldest first, the current block, then queued
   * blocks in order.
   */
  listProgram(clientId: string, coachId: string | null): Promise<ProgramBlockRecord[]>;
  /**
   * Adds a copy of `planId` (owned by `coachId`) to the client's program. With no current block it
   * starts on `localDate`; otherwise it is queued after the last block, or first in the queue with
   * the current block ending this Sunday (`nextMonday`).
   */
  addBlock(
    coachId: string,
    clientId: string,
    input: AddBlockInput,
    now: Date,
    localDate: string,
  ): Promise<AddBlockResult>;
  /** Changes the length of the current or a queued block whose plan `coachId` owns. */
  updateBlock(
    coachId: string,
    clientId: string,
    blockId: string,
    update: BlockLengthUpdate,
    localDate: string,
  ): Promise<"updated" | "notFound" | "tooShort">;
  /** Removes a queued block whose plan `coachId` owns, with its plan copy. */
  removeBlock(coachId: string, clientId: string, blockId: string): Promise<"removed" | "notFound">;
  /**
   * Moves the program on (PRD §8.5): while the current block is over on `localDate` and a block is
   * queued, ends it and starts the next one, filling a calendar block's dates. Returns whether
   * anything changed.
   */
  advanceProgram(
    clientId: string,
    coachId: string | null,
    localDate: string,
    now: Date,
  ): Promise<boolean>;
  /** For each plan day, the latest completion of a non-deleted session under this assignment. */
  latestCompletionsByDay(
    assignmentId: string,
  ): Promise<{ planDayId: string | null; completedAt: Date }[]>;
  /** The client's non-deleted sessions whose start date is between `from` and `to`, inclusive. */
  listSessionsBetween(
    clientId: string,
    from: string,
    to: string,
  ): Promise<{ localDate: string; completed: boolean }[]>;
  /** How many of the client's non-deleted sessions are finished, only those dated on or after
   * `from` when it is given. */
  countFinishedSessions(clientId: string, from?: string): Promise<number>;
  /** Local dates of every finished, non-deleted session for the client. */
  listFinishedSessionDates(clientId: string): Promise<string[]>;
  /** Historical weekly target changes for the client under `coachId`, oldest first. */
  listWeeklyTargetChanges(
    clientId: string,
    coachId: string | null,
  ): Promise<WeeklyTargetChangeRecord[]>;
  /** Every finished, non-deleted session for the client, oldest first, with sets and muscles. */
  listProgressSessions(clientId: string): Promise<ProgressSessionRecord[]>;
  /** For the coach's profile: their active clients, their plans, and the workouts those clients
   * finished with a date between `from` and `to`, inclusive. Counts only. */
  coachCounts(
    coachId: string,
    from: string,
    to: string,
  ): Promise<{ activeClients: number; plans: number; clientWorkouts: number }>;
  /** Lists active clients of `coachId`. */
  listActiveClients(coachId: string): Promise<ClientSummaryRecord[]>;
  /**
   * The training/rest targets `coachId` set for the client (each coach keeps their own; the client
   * themselves in solo mode) and the day type for `localDate` from that coach's calendar. Null
   * `coachId`: nobody plans for the client, so no targets.
   */
  getNutritionTargets(
    clientId: string,
    coachId: string | null,
    localDate: string,
  ): Promise<NutritionTargetsDayRecord>;
  /** Upserts `coachId`'s training and/or rest targets for `effectiveFrom`; returns the day. */
  setNutritionTargets(
    clientId: string,
    coachId: string,
    input: NutritionTargetsSetInput,
  ): Promise<NutritionTargetsDayRecord>;
  /** The client's food entries that are not deleted, with `localDate` from `from` to `to`. */
  listFoodEntries(clientId: string, from: string, to: string): Promise<FoodEntryRecord[]>;
  /** The client's favorite meals that are not deleted, by name. */
  listFavoriteMeals(clientId: string): Promise<FavoriteMealRecord[]>;
  /** Sets how much detail `coachId` asks the client to track (PRD §12.3). */
  setNutritionLevel(clientId: string, coachId: string, level: NutritionLevel): Promise<void>;
  /** Adds one of `coachId`'s meal picks for the client; null when they already have `max`. */
  addMealPick(
    clientId: string,
    coachId: string,
    input: Omit<MealPickRecord, "id">,
    max: number,
  ): Promise<MealPickRecord | null>;
  /** Deletes one of `coachId`'s picks for the client; false when there is no such pick. */
  deleteMealPick(clientId: string, coachId: string, pickId: string): Promise<boolean>;
  /**
   * The client's named, live food entries with `localDate` from `from` to `to`, newest first, at
   * most `limit`.
   */
  listRecentFood(
    clientId: string,
    from: string,
    to: string,
    limit: number,
  ): Promise<RecentFoodRecord[]>;
  /** The client's latest live check-in for each date from `from` to `to`, by date. */
  listCheckIns(clientId: string, from: string, to: string): Promise<NutritionCheckInRecord[]>;
  /** Like syncFoodEntry, for a day's check-in. */
  syncCheckIn(clientId: string, record: NutritionCheckInRecord): Promise<SyncStatus>;
  /**
   * The client's gyms (oldest first) and availability list, by exercise name: every exercise in
   * their plans or logged history, and any other with availability recorded (cleared ones too,
   * so devices learn of a clear).
   */
  listExerciseAvailability(clientId: string): Promise<ExerciseAvailabilityList>;
  /**
   * Stores where the client can do an exercise when it is newer than the stored one (last write
   * wins). Ids not in `knownGymIds` (the client's gyms, from listGymIds) are dropped. `forbidden` when the exercise doesn't
   * exist or is another coach's custom one the client was never coached by.
   */
  syncExerciseAvailability(
    clientId: string,
    record: ExerciseAvailabilityRecord,
    knownGymIds: ReadonlySet<string>,
  ): Promise<SyncStatus>;
  /** The ids of the user's gyms. */
  listGymIds(userId: string): Promise<Set<string>>;
  /** Adds a gym; `full` at `max` gyms, `duplicate` when one has the same name (any case). */
  createGym(userId: string, name: string, max: number): Promise<GymRecord | "full" | "duplicate">;
  /** Renames one of the user's gyms. */
  renameGym(
    userId: string,
    gymId: string,
    name: string,
  ): Promise<GymRecord | "notFound" | "duplicate">;
  /** Removes one of the user's gyms; false when it isn't theirs or doesn't exist. */
  deleteGym(userId: string, gymId: string): Promise<boolean>;
  /**
   * Upserts the client's record by id when it is newer than the stored one (last write wins).
   * `forbidden` when the id already belongs to another user.
   */
  syncFoodEntry(clientId: string, record: FoodEntryRecord): Promise<SyncStatus>;
  syncFavoriteMeal(clientId: string, record: FavoriteMealRecord): Promise<SyncStatus>;
  /**
   * A day of the client's active plan with, for each of its exercises, the sets of the last
   * finished session that logged it. Null when the day isn't in their active plan.
   */
  getWorkoutDay(clientId: string, dayId: string): Promise<WorkoutDayRecord | null>;
  /**
   * The client's latest unfinished session started since `since`, and session `known` if it is
   * theirs, finished or deleted too. Each with all its sets, deleted ones included.
   */
  listOpenWorkouts(clientId: string, since: Date, known?: string): Promise<WorkoutCopy[]>;
  /**
   * Like syncFoodEntry. A link to an assignment or plan day that isn't the client's is dropped
   * (stored as null), so history never points at someone else's plan.
   */
  syncWorkoutSession(clientId: string, record: WorkoutSessionRecord): Promise<SyncStatus>;
  /**
   * Like syncFoodEntry, for a set in one of the client's sessions. `retry` when the session
   * hasn't synced yet; `forbidden` when it is someone else's or the exercise doesn't exist.
   */
  syncLoggedSet(clientId: string, record: LoggedSetRecord): Promise<SyncStatus>;
  /**
   * Like syncLoggedSet, for the client's note on one of their sessions. The client is the
   * author. A coach's acknowledgement is never changed by the client's sync.
   */
  syncNote(clientId: string, record: WorkoutNoteRecord): Promise<SyncStatus>;
  /**
   * Marks a pain flag the client wrote as acknowledged, once: acknowledging again keeps the first
   * time. Returns that time, or null when the client has no such pain flag.
   */
  acknowledgePainFlag(clientId: string, noteId: string, now: Date): Promise<Date | null>;
  /**
   * The coach's reply to a note or pain flag the client wrote, in place of their earlier one. It
   * acknowledges a pain flag too. Null when the client has no such note.
   */
  replyToNote(
    coachId: string,
    clientId: string,
    noteId: string,
    body: string,
    now: Date,
  ): Promise<{ reply: NoteReplyRecord; acknowledgedAt: Date | null } | null>;
  /**
   * Takes the coach's reply back; already gone is fine. It opens a pain flag again that this reply
   * acknowledged. Returns when the note is still acknowledged since, or null.
   */
  removeReply(coachId: string, clientId: string, noteId: string): Promise<Date | null>;
  /** Replies since `since` the client hasn't put away, newest first. */
  listUnseenReplies(clientId: string, since: Date): Promise<UnseenReplyRecord[]>;
  /** The client put a reply away. False when it isn't on one of their notes. */
  markReplySeen(clientId: string, replyId: string, now: Date): Promise<boolean>;
  /**
   * The client's pain flags not acknowledged yet, oldest first, from any of their workouts,
   * finished or not (and from one they dropped), so a flag always reaches the coach.
   */
  listOpenPainFlags(clientId: string): Promise<PainFlagRecord[]>;
  /** The weekly target the client's week ending `weekEnd` counts against (see targetForWeek). */
  /** The weekly target `coachId`'s plan set for the client in the week ending `weekEnd`. */
  weeklyTargetFor(
    clientId: string,
    coachId: string | null,
    weekEnd: string,
  ): Promise<number | null>;
  /**
   * The client's workouts started from `from` to `to`, inclusive, deleted ones too (marked), in
   * the order they were done.
   */
  listDigestSessions(clientId: string, from: string, to: string): Promise<DigestSessionRecord[]>;
  /** For each active client of `coachId`, their week from `from` to `to`, inclusive. */
  clientActivity(coachId: string, from: string, to: string): Promise<ClientActivityRecord[]>;
  /**
   * The client's finished sessions completed before `before` (all when null), newest first, at
   * most `limit`, with their sets in workout order.
   */
  listSessionHistory(
    clientId: string,
    before: Date | null,
    limit: number,
    /** Whose replies to the client's notes to include; null for every coach's. */
    repliesBy: string | null,
  ): Promise<SessionHistoryRecord[]>;
  /** One workout with its sets and notes. A dropped one only while a note on it stays. */
  getSessionDetail(
    clientId: string,
    sessionId: string,
    repliesBy: string | null,
  ): Promise<SessionDetailRecord | null>;
  /**
   * Inbox activity since `since`, newest first: for a coach, their active clients' finished
   * workouts, notes and pain flags, and accepted invites; for a client with an active coach,
   * workouts that coach added to their calendar.
   */
  inboxEvents(userId: string, since: Date, limit: number): Promise<InboxEventRecord[]>;
  inboxSeenAt(userId: string): Promise<Date | null>;
  /** Marks read everything received up to `upTo`. */
  markInboxSeen(userId: string, upTo: Date): Promise<void>;
  /** The best working sets of these exercises (most reps at each load, overall and within the
   *  estimated-1RM range) from the client's sessions finished before `before`: enough for PRs. */
  listWorkingSetsBefore(
    clientId: string,
    exerciseIds: readonly string[],
    before: Date,
  ): Promise<RecordSet[]>;
}

/** Drops keys whose value is undefined, so an update only sets the fields it was given. */
export function definedFields<T extends object>(
  value: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

/** A unique index refused the write: a racing first request, or a client who already has a coach. */
const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/**
 * Whether it was this reply that acknowledged the pain flag, not "Reviewed" or another coach's
 * reply: both then have the same time. Taking such a reply back opens the flag again.
 */
export const isAcknowledgedBy = (reply: { createdAt: Date } | null, acknowledgedAt: Date | null) =>
  reply !== null && reply.createdAt.getTime() === acknowledgedAt?.getTime();

const userSelect = {
  id: true,
  displayName: true,
  unitPreference: true,
  isCoach: true,
  selfCoached: true,
  trainingDaysPerWeek: true,
} satisfies Prisma.UserSelect;

const exerciseSelect = {
  id: true,
  name: true,
  primaryMuscles: true,
  secondaryMuscles: true,
  equipment: true,
  category: true,
  imagePath: true,
  videoUrl: true,
  animationClip: true,
  defaultCues: true,
} satisfies Prisma.ExerciseSelect;

function toListRecord({
  ownerCoachId,
  ...exercise
}: ExerciseRecord & { ownerCoachId: string | null }): ExerciseListRecord {
  return { ...exercise, isCustom: ownerCoachId !== null };
}

const planDetailInclude = {
  days: {
    orderBy: { position: "asc" as const },
    include: {
      exercises: {
        orderBy: { position: "asc" as const },
        include: {
          exercise: { select: exerciseSelect },
          sets: { orderBy: { position: "asc" as const } },
        },
      },
    },
  },
} satisfies Prisma.PlanInclude;

type PrismaPlanDetail = Prisma.PlanGetPayload<{ include: typeof planDetailInclude }>;

function toPlanDetail(plan: PrismaPlanDetail): PlanDetailRecord {
  return {
    id: plan.id,
    title: plan.title,
    description: plan.description,
    ...blockSettingsOf(plan),
    isTemplate: plan.isTemplate,
    updatedAt: plan.updatedAt.toISOString(),
    days: plan.days.map(toPlanDayRecord),
  };
}

function toPlanDayRecord(day: PrismaPlanDetail["days"][number]): PlanDayRecord {
  return {
    id: day.id,
    position: day.position,
    title: day.title,
    description: day.description,
    exercises: day.exercises.map((pe) => ({
      id: pe.id,
      position: pe.position,
      exerciseId: pe.exerciseId,
      supersetGroup: pe.supersetGroup,
      restSeconds: pe.restSeconds,
      trackingMode: pe.trackingMode && isTrackingMode(pe.trackingMode) ? pe.trackingMode : null,
      section: isWorkoutSection(pe.section) ? pe.section : null,
      activeRest: pe.activeRest,
      cues: pe.cues,
      exercise: pe.exercise,
      sets: pe.sets.map((s) => ({
        id: s.id,
        position: s.position,
        setType: s.setType,
        repMin: s.repMin,
        repMax: s.repMax,
        targetLoadKg: s.targetLoadKg !== null ? Number(s.targetLoadKg) : null,
        targetRir: s.targetRir,
        targetDurationSeconds: s.targetDurationSeconds,
      })),
    })),
  };
}

/** Create data for a day's exercises and sets, in the order given. */
function exercisesCreateData(
  exercises: SessionInput["exercises"],
): Prisma.PlanExerciseCreateWithoutPlanDayInput[] {
  return exercises.map((ex, exIndex) => ({
    position: exIndex,
    exercise: { connect: { id: ex.exerciseId } },
    supersetGroup: ex.supersetGroup ?? null,
    restSeconds: ex.restSeconds,
    trackingMode: ex.trackingMode ?? null,
    section: ex.section ?? null,
    activeRest: ex.activeRest ?? false,
    cues: ex.cues,
    sets: {
      create: ex.sets.map((set, setIndex) => ({
        position: setIndex,
        setType: set.setType,
        repMin: set.repMin,
        repMax: set.repMax,
        targetLoadKg: set.targetLoadKg,
        targetRir: set.targetRir,
        targetDurationSeconds: set.targetDurationSeconds ?? null,
      })),
    },
  }));
}

/** A plan row's block settings, with an unset weekday list read as empty. */
function blockSettingsOf(plan: {
  frequency: PlanFrequency;
  weeklyTarget: number | null;
  weeklyTargetMax: number | null;
  suggestedWeekdays: number[] | null;
}): PlanBlockSettings {
  return {
    frequency: plan.frequency,
    weeklyTarget: plan.weeklyTarget,
    weeklyTargetMax: plan.frequency === "flexible" ? plan.weeklyTargetMax : null,
    suggestedWeekdays: (plan.suggestedWeekdays ?? []) as IsoWeekday[],
  };
}

const planCopyInclude = {
  days: { include: { exercises: { include: { sets: true } } } },
} satisfies Prisma.PlanInclude;

type PrismaPlanForCopy = Prisma.PlanGetPayload<{ include: typeof planCopyInclude }>;

/**
 * Create data for an independent deep copy of a plan (PRD §5): new rows for every day, exercise
 * and set, so editing the copy never changes the source, and vice versa.
 */
function planCopyData(
  source: PrismaPlanForCopy,
  ownerId: string,
  isTemplate: boolean,
  forClientId: string | null = null,
): Prisma.PlanUncheckedCreateInput {
  return {
    ownerId,
    title: source.title,
    description: source.description,
    frequency: source.frequency,
    weeklyTarget: source.weeklyTarget,
    weeklyTargetMax: source.weeklyTargetMax,
    suggestedWeekdays: source.suggestedWeekdays ?? [],
    isTemplate,
    // A client's copy (PRD §8.5) points at the library plan it came from, through other copies.
    ...(forClientId !== null && {
      forClientId,
      sourcePlanId: source.sourcePlanId ?? source.id,
    }),
    days: { create: source.days.map((day) => dayCopyData(day, day.position)) },
  };
}

/** Create data for a deep copy of one plan day, with its exercises and sets, at `position`. */
function dayCopyData(
  day: PrismaPlanForCopy["days"][number],
  position: number,
): Prisma.PlanDayCreateWithoutPlanInput {
  return {
    position,
    title: day.title,
    description: day.description,
    muscleTagsOverride: day.muscleTagsOverride,
    exercises: {
      create: day.exercises.map((pe) => ({
        position: pe.position,
        exercise: { connect: { id: pe.exerciseId } },
        supersetGroup: pe.supersetGroup,
        restSeconds: pe.restSeconds,
        trackingMode: pe.trackingMode,
        section: pe.section,
        activeRest: pe.activeRest,
        cues: pe.cues,
        sets: {
          create: pe.sets.map((s) => ({
            position: s.position,
            setType: s.setType,
            repMin: s.repMin,
            repMax: s.repMax,
            targetLoadKg: s.targetLoadKg,
            targetRir: s.targetRir,
            targetDurationSeconds: s.targetDurationSeconds,
          })),
        },
      })),
    },
  };
}

type DaySource = Pick<
  PrismaPlanForCopy["days"][number],
  "title" | "description" | "muscleTagsOverride"
> & {
  exercises: Array<
    Pick<
      PrismaPlanForCopy["days"][number]["exercises"][number],
      | "position"
      | "exerciseId"
      | "supersetGroup"
      | "restSeconds"
      | "trackingMode"
      | "section"
      | "activeRest"
      | "cues"
    > & {
      sets: Pick<
        Prisma.PlanSetCreateManyInput,
        | "position"
        | "setType"
        | "repMin"
        | "repMax"
        | "targetLoadKg"
        | "targetRir"
        | "targetDurationSeconds"
      >[];
    }
  >;
};

const emptyDay = (title: string): DaySource => ({
  title,
  description: null,
  muscleTagsOverride: [],
  exercises: [],
});

/** Copies of plan days gathered as rows, then written with one insert per table. */
function dayRows() {
  const days: Prisma.PlanDayCreateManyInput[] = [];
  const exercises: Prisma.PlanExerciseCreateManyInput[] = [];
  const sets: Prisma.PlanSetCreateManyInput[] = [];
  return {
    add(planId: string, position: number, source: DaySource) {
      const day = {
        id: uuidv7(),
        planId,
        position,
        title: source.title,
        description: source.description,
        muscleTagsOverride: source.muscleTagsOverride,
      };
      days.push(day);
      for (const ex of source.exercises) {
        const planExerciseId = uuidv7();
        exercises.push({
          id: planExerciseId,
          planDayId: day.id,
          position: ex.position,
          exerciseId: ex.exerciseId,
          supersetGroup: ex.supersetGroup,
          restSeconds: ex.restSeconds,
          trackingMode: ex.trackingMode,
          section: ex.section,
          activeRest: ex.activeRest,
          cues: ex.cues,
        });
        for (const set of ex.sets) {
          // Only the target fields: a copy gets its own id.
          const { setType, repMin, repMax, targetLoadKg, targetRir, targetDurationSeconds } = set;
          sets.push({
            planExerciseId,
            position: set.position,
            repMin,
            repMax,
            ...(setType !== undefined && { setType }),
            ...(targetLoadKg !== undefined && { targetLoadKg }),
            ...(targetRir !== undefined && { targetRir }),
            ...(targetDurationSeconds !== undefined && { targetDurationSeconds }),
          });
        }
      }
      return day;
    },
    async write(tx: Prisma.TransactionClient) {
      if (days.length > 0) await tx.planDay.createMany({ data: days });
      if (exercises.length > 0) await tx.planExercise.createMany({ data: exercises });
      if (sets.length > 0) await tx.planSet.createMany({ data: sets });
    },
  };
}

function normalizeDescription(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function toUtcDate(localDate: string): Date {
  return new Date(`${localDate}T00:00:00.000Z`);
}

function fromUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function roundMacro(value: number): number {
  return Math.round(value * 10) / 10;
}

const coachProfileSelect = {
  headline: true,
  bio: true,
  location: true,
  format: true,
  specialties: true,
  experienceYears: true,
  checkIns: true,
  languages: true,
  certifications: true,
  takingClients: true,
} as const;

export function prismaStore(getDb: () => PrismaClient): Store {
  return {
    ...prismaRelationshipStore(getDb),
    ...prismaAssignmentStore(getDb),
    ...prismaFoodStore(getDb),
    ...prismaWorkoutStore(getDb),
    ...prismaAvailabilityStore(getDb),
    async inboxSeenAt(userId) {
      const row = await getDb().user.findUnique({
        where: { id: userId },
        select: { inboxSeenAt: true },
      });
      return row?.inboxSeenAt ?? null;
    },
    async deleteUser(id, now) {
      await getDb().$transaction(
        async (tx) => {
          // Before their plans go: which of their exercises other people logged or were given. A
          // client may still have sets to sync for one of those, so being in a plan is enough.
          const others = { clientId: { not: id } };
          await tx.exercise.updateMany({
            where: {
              ownerCoachId: id,
              OR: [
                { loggedSets: { some: { session: others } } },
                { swappedFrom: { some: { session: others } } },
                {
                  planExercises: {
                    some: { planDay: { plan: { assignments: { some: others } } } },
                  },
                },
              ],
            },
            data: {
              ownerCoachId: null,
              retiredAt: now,
              defaultCues: [],
              videoUrl: null,
              imagePath: null,
            },
          });
          // Exercises a coach left retired that maybe only this person's history still uses.
          const mine = { clientId: id };
          const leftBehind = await tx.exercise.findMany({
            where: {
              retiredAt: { not: null },
              OR: [
                { loggedSets: { some: { session: mine } } },
                { swappedFrom: { some: { session: mine } } },
              ],
            },
            select: { id: true },
          });
          // Their own use of the rest would block deleting it (Restrict).
          await tx.workoutSession.deleteMany({ where: { clientId: id } });
          // Clients keep their sessions of these plans.
          const theirs = { OR: [{ ownerId: id }, { forClientId: id }] };
          await unlinkSessions(tx, theirs);
          await tx.plan.deleteMany({ where: theirs });
          await tx.exercise.deleteMany({ where: { ownerCoachId: id } });
          await tx.exercise.deleteMany({
            where: {
              id: { in: leftBehind.map((exercise) => exercise.id) },
              ownerCoachId: null,
              loggedSets: { none: {} },
              swappedFrom: { none: {} },
              planExercises: { none: {} },
            },
          });
          // The name a coach typed on the invite is about them too.
          await tx.invite.updateMany({
            where: { acceptedByUserId: id },
            data: { clientName: null },
          });
          // Everything else cascades. deleteMany: already gone is fine.
          await tx.user.deleteMany({ where: { id } });
        },
        { timeout: 20_000 },
      );
    },
    async markInboxSeen(userId, upTo) {
      await getDb().user.update({
        where: { id: userId },
        data: { inboxSeenAt: upTo },
        select: { id: true },
      });
    },
    async inboxEvents(userId, since, limit) {
      const db = getDb();
      const [clientLinks, coachLinks] = await Promise.all([
        db.coachClient.findMany({
          where: { coachId: userId, status: "active" },
          select: { client: { select: { id: true, displayName: true } } },
        }),
        db.coachClient.findMany({
          where: { clientId: userId, status: "active" },
          select: { createdAt: true, coach: { select: { id: true, displayName: true } } },
        }),
      ]);
      const coachById = new Map(coachLinks.map((link) => [link.coach.id, link.coach]));
      const names = new Map(clientLinks.map(({ client }) => [client.id, client.displayName]));
      const clientIds = [...names.keys()];
      const after = { gte: since };
      const [finished, notes, invites, moved, replies, scheduled] = await Promise.all([
        clientIds.length === 0
          ? []
          : db.workoutSession.findMany({
              where: { clientId: { in: clientIds }, deletedAt: null, completedReceivedAt: after },
              orderBy: { completedReceivedAt: "desc" },
              take: limit,
              select: { id: true, clientId: true, completedReceivedAt: true, planDayTitle: true },
            }),
        clientIds.length === 0
          ? []
          : db.note.findMany({
              where: {
                authorId: { in: clientIds },
                kind: { in: ["note", "pain"] },
                subject: { in: [...CLIENT_NOTE_SUBJECTS] },
                deletedAt: null,
                createdAt: after,
              },
              orderBy: { createdAt: "desc" },
              take: limit,
              // Never the note's text or what it is about: the inbox only points to it.
              select: {
                id: true,
                authorId: true,
                kind: true,
                createdAt: true,
                subjectId: true,
              },
            }),
        db.invite.findMany({
          where: { coachId: userId, acceptedAt: after, acceptedByUserId: { in: clientIds } },
          orderBy: { acceptedAt: "desc" },
          take: limit,
          select: { id: true, acceptedAt: true, acceptedByUserId: true },
        }),
        // Only on this coach's own calendar: they aren't told about another coach's (PRD §3.6).
        clientIds.length === 0
          ? []
          : db.scheduledWorkout.findMany({
              where: {
                assignment: { clientId: { in: clientIds }, coachId: userId },
                clientMovedAt: after,
              },
              orderBy: { clientMovedAt: "desc" },
              take: limit,
              select: {
                id: true,
                clientMovedAt: true,
                clientMovedFrom: true,
                localDate: true,
                dayTitle: true,
                assignment: { select: { clientId: true } },
              },
            }),
        db.noteReply.findMany({
          where: {
            authorId: { in: [...coachById.keys()] },
            note: { authorId: userId, deletedAt: null },
            createdAt: after,
          },
          orderBy: { createdAt: "desc" },
          take: limit,
          // Never the reply's text, as with notes.
          select: {
            id: true,
            authorId: true,
            createdAt: true,
            note: { select: { subjectId: true } },
          },
        }),
        // Each coach's own calendar (not a block the client queued while solo), and only what
        // they added since they started coaching, not workouts planned before.
        Promise.all(
          coachLinks.map(async (link) =>
            (
              await db.scheduledWorkout.groupBy({
                by: ["assignmentId", "createdAt"],
                where: {
                  assignment: { clientId: userId, coachId: link.coach.id },
                  createdAt: { gte: since > link.createdAt ? since : link.createdAt },
                },
                _count: { _all: true },
              })
            ).map((row) => ({ ...row, coachId: link.coach.id })),
          ),
        ).then((groups) => groups.flat()),
      ]);
      return mergeInbox(
        [
          ...finished.map((row) => ({
            id: `workoutFinished:${row.id}`,
            kind: "workoutFinished" as const,
            view: "coach" as const,
            at: row.completedReceivedAt!,
            personId: row.clientId,
            personName: names.get(row.clientId) ?? "",
            title: row.planDayTitle,
            count: null,
            sessionId: row.id,
          })),
          ...notes.map((row) => ({
            id: `${row.kind === "pain" ? "painFlag" : "note"}:${row.id}`,
            kind: row.kind === "pain" ? ("painFlag" as const) : ("note" as const),
            view: "coach" as const,
            at: row.createdAt,
            personId: row.authorId,
            personName: names.get(row.authorId) ?? "",
            title: null,
            count: null,
            sessionId: row.subjectId,
          })),
          ...invites.map((row) => ({
            id: `inviteAccepted:${row.id}`,
            kind: "inviteAccepted" as const,
            view: "coach" as const,
            at: row.acceptedAt!,
            personId: row.acceptedByUserId!,
            personName: names.get(row.acceptedByUserId!) ?? "",
            title: null,
            count: null,
          })),
          // Not one they trained on its planned date after all.
          ...moved
            .filter((row) => row.clientMovedFrom?.getTime() !== row.localDate.getTime())
            .map((row) => ({
              id: `workoutMoved:${row.id}`,
              kind: "workoutMoved" as const,
              view: "coach" as const,
              at: row.clientMovedAt!,
              personId: row.assignment.clientId,
              personName: names.get(row.assignment.clientId) ?? "",
              title: row.dayTitle,
              count: null,
              date: fromUtcDate(row.localDate),
            })),
          ...replies.map((row) => ({
            id: `coachReplied:${row.id}`,
            kind: "coachReplied" as const,
            view: "client" as const,
            at: row.createdAt,
            personId: row.authorId,
            personName: coachById.get(row.authorId)?.displayName ?? "",
            title: null,
            count: null,
            sessionId: row.note.subjectId,
          })),
          ...scheduled.map((row) => ({
            id: `workoutsScheduled:${row.assignmentId}:${row.createdAt.getTime()}`,
            kind: "workoutsScheduled" as const,
            view: "client" as const,
            at: row.createdAt,
            personId: row.coachId,
            personName: coachById.get(row.coachId)?.displayName ?? "",
            title: null,
            count: row._count._all,
          })),
        ],
        limit,
      );
    },
    async ensureUser(id, { displayName }) {
      const db = getDb();
      const existing = await db.user.findUnique({ where: { id }, select: userSelect });
      if (existing) return existing;
      try {
        return await db.user.create({
          data: { id, displayName },
          select: userSelect,
        });
      } catch (err) {
        // Two first requests raced: the other one created the row.
        if (isUniqueViolation(err)) {
          return db.user.findUniqueOrThrow({ where: { id }, select: userSelect });
        }
        throw err;
      }
    },

    updateUser(id, update) {
      return getDb().user.update({
        where: { id },
        data: definedFields(update),
        select: userSelect,
      });
    },

    async coachPlan(userId) {
      const [user, clients] = await Promise.all([
        getDb().user.findUniqueOrThrow({ where: { id: userId }, select: { coachPlan: true } }),
        getDb().coachClient.count({ where: { coachId: userId, status: "active" } }),
      ]);
      return { plan: user.coachPlan, clients };
    },

    coachProfile(userId) {
      return getDb().coachProfile.findUnique({ where: { userId }, select: coachProfileSelect });
    },

    saveCoachProfile(userId, profile) {
      return getDb().coachProfile.upsert({
        where: { userId },
        create: { userId, ...profile },
        update: profile,
        select: coachProfileSelect,
      });
    },

    async trainingDaysOf(id) {
      const user = await getDb().user.findUnique({
        where: { id },
        select: { trainingDaysPerWeek: true },
      });
      return user?.trainingDaysPerWeek ?? null;
    },

    async isActiveCoachOf(coachId, clientId) {
      const link = await getDb().coachClient.findFirst({
        where: { coachId, clientId, status: "active" },
        select: { id: true },
      });
      return link !== null;
    },

    async trainingWith(clientId) {
      const db = getDb();
      const [user, links] = await Promise.all([
        db.user.findUnique({
          where: { id: clientId },
          select: { trainingWithId: true, isCoach: true, selfCoached: true },
        }),
        db.coachClient.findMany({
          where: { clientId, status: "active" },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { coachId: true },
        }),
      ]);
      if (!user) return null;
      return resolveTrainingWith({
        clientId,
        chosen: user.trainingWithId,
        solo: user.isCoach && user.selfCoached,
        coachIds: links.map((link) => link.coachId),
      });
    },

    async setTrainingWith(clientId, coachId) {
      await getDb().user.update({
        where: { id: clientId },
        data: { trainingWithId: coachId },
        select: { id: true },
      });
    },

    async hasActiveCoach(clientId) {
      const link = await getDb().coachClient.findFirst({
        where: { clientId, status: "active" },
        select: { id: true },
      });
      return link !== null;
    },

    async listExercises(userId, query) {
      const q = query?.trim();
      const rows = await getDb().exercise.findMany({
        where: {
          OR: [{ ownerCoachId: null, retiredAt: null }, { ownerCoachId: userId }],
          ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
        },
        orderBy: { name: "asc" },
        select: { ...exerciseSelect, ownerCoachId: true },
      });
      return rows.map(toListRecord);
    },

    async recentExerciseIds(ownerId, limit) {
      const rows = await getDb().planExercise.findMany({
        where: { planDay: { plan: { ownerId } } },
        // Plans are found by their indexed owner; the most recently saved plan comes first.
        orderBy: [{ planDay: { plan: { updatedAt: "desc" } } }, { position: "asc" }],
        select: { exerciseId: true },
        // Enough rows to find `limit` distinct exercises in practice, without reading every plan.
        take: limit * 20,
      });
      return [...new Set(rows.map((row) => row.exerciseId))].slice(0, limit);
    },

    async lastLoggedExercise(clientId, exerciseId) {
      const db = getDb();
      // From the client's own sessions (indexed by client), newest first, so the cost follows
      // their history, not everyone's sets of a popular exercise.
      const latest = await db.workoutSession.findFirst({
        where: {
          clientId,
          deletedAt: null,
          completedAt: { not: null },
          sets: { some: { exerciseId, deletedAt: null } },
        },
        orderBy: { completedAt: "desc" },
        select: { id: true, localDate: true },
      });
      if (!latest) return null;
      const sets = await db.loggedSet.findMany({
        where: { sessionId: latest.id, exerciseId, deletedAt: null },
        orderBy: [{ exercisePosition: "asc" }, { position: "asc" }],
        select: { setType: true, reps: true, loadKg: true, durationSeconds: true },
      });
      return {
        localDate: latest.localDate.toISOString().slice(0, 10),
        sets: sets.map((set) => ({ ...set, loadKg: Number(set.loadKg) })),
      };
    },

    async createExercise(coachId, input) {
      const row = await getDb().exercise.create({
        data: { ...input, ownerCoachId: coachId },
        select: { ...exerciseSelect, ownerCoachId: true },
      });
      return toListRecord(row);
    },

    async updateExercise(coachId, exerciseId, input) {
      const db = getDb();
      const updated = await db.exercise.updateMany({
        where: { id: exerciseId, ownerCoachId: coachId },
        data: input,
      });
      if (updated.count === 0) return null;
      const row = await db.exercise.findFirst({
        where: { id: exerciseId, ownerCoachId: coachId },
        select: { ...exerciseSelect, ownerCoachId: true },
      });
      return row && toListRecord(row);
    },

    async deleteExercise(coachId, exerciseId) {
      const db = getDb();
      const own = { id: exerciseId, ownerCoachId: coachId };
      const exercise = await db.exercise.findFirst({
        where: own,
        select: {
          _count: { select: { planExercises: true, loggedSets: true, swappedFrom: true } },
        },
      });
      if (!exercise) return "notFound";
      const uses = exercise._count;
      if (uses.planExercises + uses.loggedSets + uses.swappedFrom > 0) return "inUse";
      try {
        const deleted = await db.exercise.deleteMany({ where: own });
        return deleted.count > 0 ? "deleted" : "notFound";
      } catch (err) {
        // A plan or set that started using it since the check: the foreign keys restrict.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
          return "inUse";
        }
        throw err;
      }
    },

    async listPlans(coachId) {
      // Only people the coach may see: their active clients, or themselves in solo mode.
      const assigneeSelect = {
        where: {
          endedAt: null,
          queued: false,
          client: {
            OR: [
              { id: coachId },
              { clientLinks: { some: { coachId, status: "active" as const } } },
            ],
          },
        },
        select: {
          client: {
            select: {
              id: true,
              displayName: true,
              invitesAccepted: {
                where: { coachId },
                orderBy: { acceptedAt: "desc" as const },
                take: 1,
                select: { clientName: true },
              },
            },
          },
        },
      };
      // Clients' copies stay out of the library (PRD §8.5); they show as the source's assignees.
      const plans = await getDb().plan.findMany({
        where: { ownerId: coachId, forClientId: null },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          title: true,
          description: true,
          frequency: true,
          weeklyTarget: true,
          weeklyTargetMax: true,
          suggestedWeekdays: true,
          isTemplate: true,
          copies: { select: { assignments: assigneeSelect } },
          updatedAt: true,
          days: {
            orderBy: { position: "asc" },
            select: {
              title: true,
              exercises: {
                orderBy: { position: "asc" },
                select: {
                  supersetGroup: true,
                  restSeconds: true,
                  sets: { select: { setType: true, targetDurationSeconds: true } },
                },
              },
            },
          },
          assignments: assigneeSelect,
        },
      });
      return plans.map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        ...blockSettingsOf(p),
        isTemplate: p.isTemplate,
        ...summarizePlanDays(p.days),
        // Same name as the coach's client list: the client's own, else the coach's invite label.
        assignees: sortAssignees(
          [...p.assignments, ...p.copies.flatMap((copy) => copy.assignments)].map(({ client }) => ({
            id: client.id,
            displayName: client.displayName || client.invitesAccepted[0]?.clientName || "",
            isSelf: client.id === coachId,
          })),
        ),
        updatedAt: p.updatedAt.toISOString(),
      }));
    },

    async getPlan(coachId, planId) {
      const plan = await getDb().plan.findFirst({
        where: { id: planId, ownerId: coachId },
        include: planDetailInclude,
      });
      return plan ? toPlanDetail(plan) : null;
    },

    async createPlan(coachId, input) {
      const plan = await getDb().plan.create({
        data: {
          ownerId: coachId,
          title: input.title.trim(),
          description: normalizeDescription(input.description),
          weeklyTarget: input.weeklyTarget ?? null,
          isTemplate: false,
        },
        include: planDetailInclude,
      });
      return toPlanDetail(plan);
    },

    async savePlan(coachId, planId, input, localDate) {
      const db = getDb();
      return db.$transaction(async (tx) => {
        const existing = await tx.plan.findFirst({
          where: { id: planId, ownerId: coachId },
          select: {
            id: true,
            weeklyTarget: true,
            forClientId: true,
            days: { select: { id: true } },
            assignments: {
              where: { endedAt: null, queued: false },
              select: { clientId: true, scheduleMode: true },
            },
          },
        });
        if (!existing) return { kind: "notFound" as const };
        if (existing.assignments.some((a) => a.scheduleMode === "calendar")) {
          return { kind: "calendar" as const };
        }
        if (existing.forClientId === null && input.days.length > MAX_LIBRARY_PLAN_DAYS) {
          return { kind: "tooManyDays" as const };
        }

        const exerciseIds = Array.from(
          new Set(input.days.flatMap((d) => d.exercises.map((e) => e.exerciseId))),
        );
        if (exerciseIds.length > 0) {
          const validCount = await tx.exercise.count({
            where: {
              id: { in: exerciseIds },
              OR: [{ ownerCoachId: null, retiredAt: null }, { ownerCoachId: coachId }],
            },
          });
          if (validCount !== exerciseIds.length) return { kind: "invalidExercise" as const };
        }

        const existingDayIds = new Set(existing.days.map((d) => d.id));
        const keptDayIds = new Set<string>();
        for (const day of input.days) {
          if (day.id && existingDayIds.has(day.id) && !keptDayIds.has(day.id)) {
            keptDayIds.add(day.id);
          }
        }
        const deletedDayIds = existing.days.map((d) => d.id).filter((id) => !keptDayIds.has(id));

        await tx.plan.update({
          where: { id: planId },
          data: {
            title: input.title.trim(),
            description: normalizeDescription(input.description),
            weeklyTarget: input.weeklyTarget,
            ...definedFields({
              frequency: input.frequency,
              weeklyTargetMax: input.weeklyTargetMax,
              suggestedWeekdays: input.suggestedWeekdays,
            }),
          },
        });
        if (existing.weeklyTarget !== input.weeklyTarget) {
          for (const { clientId } of existing.assignments) {
            await recordWeeklyTarget(tx, clientId, coachId, input.weeklyTarget, localDate);
          }
        }

        if (deletedDayIds.length > 0) {
          // Their scheduled workouts from the coach's today on go too; past, in-progress and done
          // ones stay as history, keeping their title (PRD §8.3).
          await tx.scheduledWorkout.deleteMany({
            where: {
              planDayId: { in: deletedDayIds },
              localDate: { gte: toUtcDate(localDate) },
              sessions: { none: startedSessionWhere },
            },
          });
          await tx.planDay.deleteMany({ where: { id: { in: deletedDayIds }, planId } });
        }

        // Shift kept days out of the 0..13 range so reordering never collides on [planId, position].
        let tempPos = 1000;
        for (const id of keptDayIds) {
          await tx.planDay.update({ where: { id }, data: { position: tempPos++ } });
        }

        const usedDayIds = new Set<string>();
        for (const [dayIndex, day] of input.days.entries()) {
          const exercisesCreate = day.exercises.map((ex, exIndex) => ({
            position: exIndex,
            exerciseId: ex.exerciseId,
            supersetGroup: ex.supersetGroup ?? null,
            restSeconds: ex.restSeconds,
            trackingMode: ex.trackingMode ?? null,
            section: ex.section ?? null,
            activeRest: ex.activeRest ?? false,
            cues: ex.cues,
            sets: {
              create: ex.sets.map((s, setIndex) => ({
                position: setIndex,
                setType: s.setType,
                repMin: s.repMin,
                repMax: s.repMax,
                targetLoadKg: s.targetLoadKg,
                targetRir: s.targetRir,
                targetDurationSeconds: s.targetDurationSeconds ?? null,
              })),
            },
          }));

          const canReuse = day.id && keptDayIds.has(day.id) && !usedDayIds.has(day.id);
          if (canReuse && day.id) {
            usedDayIds.add(day.id);
            await tx.planExercise.deleteMany({ where: { planDayId: day.id } });
            await tx.planDay.update({
              where: { id: day.id },
              data: {
                position: dayIndex,
                title: day.title.trim(),
                description: normalizeDescription(day.description),
                exercises: { create: exercisesCreate },
              },
            });
          } else {
            await tx.planDay.create({
              data: {
                planId,
                position: dayIndex,
                title: day.title.trim(),
                description: normalizeDescription(day.description),
                exercises: { create: exercisesCreate },
              },
            });
          }
        }

        const saved = await tx.plan.findUniqueOrThrow({
          where: { id: planId },
          include: planDetailInclude,
        });
        return { kind: "saved" as const, plan: toPlanDetail(saved) };
      });
    },

    async deletePlan(coachId, planId, now) {
      return getDb().$transaction(async (tx) => {
        const active = await tx.assignment.findMany({
          where: { planId, endedAt: null, queued: false, plan: { ownerId: coachId } },
          select: { clientId: true },
        });
        const own = { id: planId, ownerId: coachId };
        await unlinkSessions(tx, own);
        const deleted = await tx.plan.deleteMany({ where: own });
        if (deleted.count === 0) return false;
        // Its clients have no plan now, so no target (no device date: see targetChangeDate).
        const today = targetChangeDate(undefined, now);
        for (const { clientId } of active) {
          await recordWeeklyTarget(tx, clientId, coachId, null, today);
        }
        return true;
      });
    },

    async copyPlan(coachId, planId, { asTemplate, title }) {
      return getDb().$transaction(async (tx) => {
        const source = await tx.plan.findFirst({
          where: { id: planId, ownerId: coachId },
          include: planCopyInclude,
        });
        if (!source) return null;
        const copy = await tx.plan.create({
          data: { ...planCopyData(source, coachId, asTemplate), ...(title && { title }) },
          include: planDetailInclude,
        });
        return toPlanDetail(copy);
      });
    },

    async listActiveClients(coachId) {
      const links = await getDb().coachClient.findMany({
        where: { coachId, status: "active" },
        orderBy: { client: { displayName: "asc" } },
        select: {
          client: {
            select: {
              id: true,
              displayName: true,
              unitPreference: true,
              invitesAccepted: {
                where: { coachId },
                orderBy: { acceptedAt: "desc" },
                take: 1,
                select: { clientName: true },
              },
              assignments: {
                where: { endedAt: null, queued: false, plan: { ownerId: coachId } },
                take: 1,
                select: { id: true },
              },
            },
          },
        },
      });
      // Same name as the coach's client list: the client's own, else the coach's invite label.
      return links.map(({ client: { invitesAccepted, assignments, ...client } }) => ({
        ...client,
        hasPlan: assignments.length > 0,
        displayName: client.displayName || invitesAccepted[0]?.clientName || "",
      }));
    },

    async getNutritionTargets(clientId, coachId, localDate) {
      const db = getDb();
      const dateObj = toUtcDate(localDate);
      const [targets, session, scheduled, settings, picks] = await Promise.all([
        coachId === null
          ? []
          : db.nutritionTarget.findMany({
              where: { clientId, coachId, effectiveFrom: { lte: dateObj } },
              select: {
                id: true,
                dayType: true,
                kcal: true,
                proteinG: true,
                carbsG: true,
                fatG: true,
                effectiveFrom: true,
              },
            }),
        db.workoutSession.findFirst({
          where: { clientId, localDate: dateObj, deletedAt: null },
          select: { id: true },
        }),
        // A workout of that coach's calendar on the date, whose day still exists (§8.3).
        coachId === null
          ? null
          : db.scheduledWorkout.findFirst({
              where: {
                assignment: {
                  clientId,
                  coachId,
                  endedAt: null,
                  queued: false,
                  scheduleMode: "calendar",
                },
                localDate: dateObj,
                planDayId: { not: null },
              },
              select: { id: true },
            }),
        coachId === null
          ? null
          : db.nutritionSettings.findUnique({
              where: { clientId_coachId: { clientId, coachId } },
              select: { level: true },
            }),
        coachId === null
          ? []
          : db.mealPick.findMany({
              where: { clientId, coachId },
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              select: { id: true, name: true, ...macroSelect },
            }),
      ]);

      const mapped: NutritionTargetRecord[] = targets.map((t) => ({
        id: t.id,
        dayType: t.dayType,
        kcal: t.kcal,
        proteinG: Number(t.proteinG),
        carbsG: Number(t.carbsG),
        fatG: Number(t.fatG),
        effectiveFrom: fromUtcDate(t.effectiveFrom),
      }));
      const hasWorkout = session !== null;
      const resolved = resolveNutritionDay({
        localDate,
        sessionDates: hasWorkout ? [localDate] : [],
        scheduledDates: scheduled ? [localDate] : [],
        targets: mapped,
      });
      return {
        date: localDate,
        hasWorkout,
        scheduled: scheduled !== null,
        dayType: resolved.dayType,
        training: resolved.trainingTarget,
        rest: resolved.restTarget,
        activeTarget: resolved.activeTarget,
        level: settings?.level ?? DEFAULT_NUTRITION_LEVEL,
        picks: picks.map((pick) => ({ id: pick.id, name: pick.name, ...fromDecimalMacros(pick) })),
      };
    },

    async setNutritionLevel(clientId, coachId, level) {
      await getDb().nutritionSettings.upsert({
        where: { clientId_coachId: { clientId, coachId } },
        create: { clientId, coachId, level },
        update: { level },
      });
    },

    async addMealPick(clientId, coachId, input, max) {
      const db = getDb();
      // Two coach tabs adding at once may pass max by one; picks are a coach's own suggestions,
      // so a cap that holds approximately is enough.
      if ((await db.mealPick.count({ where: { clientId, coachId } })) >= max) return null;
      const row = await db.mealPick.create({
        data: {
          clientId,
          coachId,
          name: input.name,
          kcal: input.kcal,
          proteinG: roundMacro(input.proteinG),
          carbsG: roundMacro(input.carbsG),
          fatG: roundMacro(input.fatG),
        },
        select: { id: true, name: true, ...macroSelect },
      });
      return { id: row.id, name: row.name, ...fromDecimalMacros(row) };
    },

    async deleteMealPick(clientId, coachId, pickId) {
      const { count } = await getDb().mealPick.deleteMany({
        where: { id: pickId, clientId, coachId },
      });
      return count > 0;
    },

    async setNutritionTargets(clientId, coachId, input) {
      const db = getDb();
      const dateObj = toUtcDate(input.effectiveFrom);
      const entries: { dayType: DayType; macros: NutritionMacros }[] = [];
      if (input.training) entries.push({ dayType: "training", macros: input.training });
      if (input.rest) entries.push({ dayType: "rest", macros: input.rest });

      await db.$transaction(async (tx) => {
        for (const { dayType, macros } of entries) {
          const data = {
            setById: coachId,
            kcal: macros.kcal,
            proteinG: roundMacro(macros.proteinG),
            carbsG: roundMacro(macros.carbsG),
            fatG: roundMacro(macros.fatG),
          };
          await tx.nutritionTarget.upsert({
            where: {
              clientId_coachId_dayType_effectiveFrom: {
                clientId,
                coachId,
                dayType,
                effectiveFrom: dateObj,
              },
            },
            create: {
              clientId,
              coachId,
              dayType,
              effectiveFrom: dateObj,
              ...data,
            },
            update: data,
          });
        }
      });

      return this.getNutritionTargets(clientId, coachId, input.effectiveFrom);
    },
  };
}

class AcceptAborted extends Error {
  constructor(readonly result: Exclude<AcceptResult, "accepted">) {
    super(result);
  }
}

export function prismaRelationshipStore(
  getDb: () => PrismaClient,
): Pick<
  Store,
  "createInvite" | "findInvite" | "acceptInvite" | "listClients" | "listCoaches" | "endRelationship"
> {
  return {
    createInvite({ coachId, tokenHash, clientName, expiresAt }) {
      return getDb().invite.create({
        data: { coachId, tokenHash, clientName, expiresAt },
        select: { id: true, clientName: true, expiresAt: true },
      });
    },

    async findInvite(tokenHash) {
      const invite = await getDb().invite.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          coachId: true,
          clientName: true,
          expiresAt: true,
          acceptedAt: true,
          coach: { select: { displayName: true } },
        },
      });
      if (!invite) return null;
      const { coach, ...rest } = invite;
      return { ...rest, coachName: coach.displayName };
    },

    async acceptInvite(inviteId, clientId, now, trainNow) {
      try {
        return await getDb().$transaction(async (tx) => {
          const { coachId } = await tx.invite.findUniqueOrThrow({
            where: { id: inviteId },
            select: { coachId: true },
          });
          if (await tx.coachClient.findFirst({ where: { coachId, clientId, status: "active" } })) {
            throw new AcceptAborted("alreadyCoached");
          }
          // The conditional update is what makes the link single use: of two concurrent
          // accepts, only one matches a row that is still unused and unexpired.
          const used = await tx.invite.updateMany({
            where: { id: inviteId, acceptedAt: null, expiresAt: { gt: now } },
            data: { acceptedAt: now, acceptedByUserId: clientId },
          });
          if (used.count !== 1) throw new AcceptAborted("unavailable");
          // "Later" keeps the plan the client follows today, so pin it before the new link
          // could change what an unset choice resolves to (a solo user would otherwise move).
          let keep: string | null = null;
          if (!trainNow) {
            const [user, links] = await Promise.all([
              tx.user.findUnique({
                where: { id: clientId },
                select: { trainingWithId: true, isCoach: true, selfCoached: true },
              }),
              tx.coachClient.findMany({
                where: { clientId, status: "active" },
                orderBy: [{ createdAt: "asc" }, { id: "asc" }],
                select: { coachId: true },
              }),
            ]);
            if (user) {
              keep = resolveTrainingWith({
                clientId,
                chosen: user.trainingWithId,
                solo: user.isCoach && user.selfCoached,
                coachIds: links.map((link) => link.coachId),
              });
            }
          }
          await tx.coachClient.create({ data: { coachId, clientId, status: "active" } });
          // Only the client's own row changes: the coaches they already have aren't told.
          const trainingWithId = trainNow ? coachId : keep;
          if (trainingWithId) {
            await tx.user.update({
              where: { id: clientId },
              data: { trainingWithId },
              select: { id: true },
            });
          }
          return "accepted" as const;
        });
      } catch (err) {
        if (err instanceof AcceptAborted) return err.result;
        // Another accept of this coach for this client won the race on the one-active-link index.
        if (isUniqueViolation(err)) return "alreadyCoached";
        throw err;
      }
    },

    async listClients(coachId) {
      const links = await getDb().coachClient.findMany({
        where: { coachId, status: "active" },
        orderBy: { createdAt: "asc" },
        select: {
          clientId: true,
          createdAt: true,
          client: {
            select: {
              displayName: true,
              invitesAccepted: {
                where: { coachId },
                orderBy: { acceptedAt: "desc" },
                take: 1,
                select: { clientName: true },
              },
            },
          },
        },
      });
      return links.map(({ clientId, createdAt, client }) => ({
        clientId,
        since: createdAt,
        name: client.displayName || client.invitesAccepted[0]?.clientName || null,
      }));
    },

    async listCoaches(clientId) {
      const links = await getDb().coachClient.findMany({
        where: { clientId, status: "active" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { coachId: true, createdAt: true, coach: { select: { displayName: true } } },
      });
      return links.map((link) => ({
        coachId: link.coachId,
        name: link.coach.displayName,
        since: link.createdAt,
      }));
    },

    async endRelationship(coachId, clientId, now) {
      return getDb().$transaction(async (tx) => {
        const ended = await tx.coachClient.updateMany({
          where: { coachId, clientId, status: "active" },
          data: { status: "ended", endedAt: now },
        });
        if (ended.count === 0) return false;
        // The coach loses control of the client's plan too: end the assignment of a plan they
        // own, so later edits to it can't change the client's Next up. Sessions keep their links.
        const ending = await tx.assignment.findFirst({
          where: { clientId, endedAt: null, queued: false, plan: { ownerId: coachId } },
          select: { id: true, startsOn: true },
        });
        // Its calendar ends too: what wasn't done yet is no longer planned (PRD §8.3). The server
        // has no client date, so it clears from tomorrow in UTC: no time zone loses its history.
        if (ending) {
          await clearFutureSchedule(tx, ending.id, addDays(targetChangeDate(undefined, now), 1));
        }
        const plan = await tx.assignment.updateMany({
          where: { clientId, endedAt: null, queued: false, plan: { ownerId: coachId } },
          data: {
            endedAt: now,
            // Its last day is today in UTC, the same server date the schedule clears from.
            endedOn: endedOnDate(
              ending?.startsOn ?? null,
              addDays(targetChangeDate(undefined, now), 1),
            ),
          },
        });
        // Blocks this coach queued never start (PRD §8.5): they go, with their plan copies.
        const queued = await tx.assignment.findMany({
          where: { clientId, endedAt: null, queued: true, plan: { ownerId: coachId } },
          select: { id: true, planId: true },
        });
        if (queued.length > 0) {
          await tx.assignment.deleteMany({ where: { id: { in: queued.map((b) => b.id) } } });
          await tx.plan.deleteMany({
            where: { id: { in: queued.map((b) => b.planId) }, forClientId: clientId },
          });
        }
        // No plan, no target. No device date here: from a date that never reaches a closed week.
        if (plan.count > 0) {
          await recordWeeklyTarget(tx, clientId, coachId, null, targetChangeDate(undefined, now));
        }
        return true;
      });
    },
  };
}

/** Newest first, at most `limit`; ties by id so the order is stable. */
export function mergeInbox(events: InboxEventRecord[], limit: number): InboxEventRecord[] {
  return events
    .toSorted((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/** What a client wrote during a workout (add the author). */
const clientNoteWhere = {
  kind: { in: [...CLIENT_NOTE_KINDS] },
  subject: { in: [...CLIENT_NOTE_SUBJECTS] },
  deletedAt: null,
};

/** A client's pain flag the coach hasn't acknowledged (add the author). */
const openPainFlagWhere = {
  kind: "pain" as const,
  subject: { in: [...CLIENT_NOTE_SUBJECTS] },
  acknowledgedAt: null,
  deletedAt: null,
};

/**
 * Unacknowledged pain flags each client wrote, from any workout, finished or not (sync only
 * accepts a client's note on their own session).
 */
async function countOpenPainFlags(
  db: PrismaClient,
  clientIds: readonly string[],
): Promise<Map<string, number>> {
  const rows = await db.note.groupBy({
    by: ["authorId"],
    where: { ...openPainFlagWhere, authorId: { in: [...clientIds] } },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.authorId, row._count._all]));
}

/** A workout as history shows it, with its logged sets in workout order. */
const sessionDetailSelect = {
  id: true,
  localDate: true,
  planDayTitle: true,
  startedAt: true,
  completedAt: true,
  readinessEnergy: true,
  readinessSoreness: true,
  sets: {
    where: { deletedAt: null },
    orderBy: [{ exercisePosition: "asc" }, { position: "asc" }],
    select: {
      id: true,
      exerciseId: true,
      exercisePosition: true,
      position: true,
      setType: true,
      reps: true,
      loadKg: true,
      durationSeconds: true,
      prescribedRepMin: true,
      prescribedRepMax: true,
      prescribedLoadKg: true,
      prescribedRir: true,
      prescribedDurationSeconds: true,
      exercise: { select: { name: true, category: true } },
      swappedFrom: { select: { name: true } },
    },
  },
} satisfies Prisma.WorkoutSessionSelect;

const toSessionDetail = (
  row: Prisma.WorkoutSessionGetPayload<{ select: typeof sessionDetailSelect }>,
  notes: SessionNoteRecord[],
): SessionDetailRecord => ({
  id: row.id,
  localDate: fromUtcDate(row.localDate),
  title: row.planDayTitle,
  startedAt: row.startedAt,
  completedAt: row.completedAt,
  readinessEnergy: row.readinessEnergy,
  readinessSoreness: row.readinessSoreness,
  notes,
  sets: row.sets.map(({ exercise, swappedFrom, ...set }) => ({
    ...set,
    exerciseName: exercise.name,
    category: exercise.category,
    swappedFromName: swappedFrom?.name ?? null,
    loadKg: Number(set.loadKg),
    prescribedLoadKg: toNumber(set.prescribedLoadKg),
  })),
});

const replySelect = {
  id: true,
  authorId: true,
  body: true,
  createdAt: true,
  author: { select: { displayName: true } },
} as const;

const toReplyRecord = (row: {
  id: string;
  authorId: string;
  body: string;
  createdAt: Date;
  author: { displayName: string };
}): NoteReplyRecord => ({
  id: row.id,
  coachId: row.authorId,
  coachName: row.author.displayName,
  body: row.body,
  createdAt: row.createdAt,
});

/** The client's own notes on these sessions and their exercises, by session, oldest first. */
async function listSessionNotes(
  db: PrismaClient,
  clientId: string,
  sessionIds: readonly string[],
  repliesBy: string | null,
): Promise<Map<string, SessionNoteRecord[]>> {
  if (sessionIds.length === 0) return new Map();
  const rows = await db.note.findMany({
    where: {
      authorId: clientId,
      subjectId: { in: [...sessionIds] },
      subject: { in: [...CLIENT_NOTE_SUBJECTS] },
      kind: { in: [...CLIENT_NOTE_KINDS] },
      deletedAt: null,
    },
    // The id is a UUIDv7 from the device's clock: the order they were written, even offline.
    orderBy: { id: "asc" },
    select: {
      id: true,
      subjectId: true,
      subjectPosition: true,
      subjectName: true,
      kind: true,
      body: true,
      createdAt: true,
      acknowledgedAt: true,
      replies: {
        where: repliesBy === null ? {} : { authorId: repliesBy },
        orderBy: { createdAt: "asc" },
        select: replySelect,
      },
    },
  });
  const bySession = new Map<string, SessionNoteRecord[]>();
  for (const row of rows) {
    const list = bySession.get(row.subjectId) ?? [];
    list.push({
      id: row.id,
      exercisePosition: row.subjectPosition,
      subjectName: row.subjectName,
      // Filtered to the client's kinds above.
      kind: row.kind as WorkoutNoteKind,
      body: row.body,
      createdAt: row.createdAt,
      acknowledgedAt: row.acknowledgedAt,
      replies: row.replies.map(toReplyRecord),
    });
    bySession.set(row.subjectId, list);
  }
  return bySession;
}

/**
 * The client's weekly target from `localDate` on. The latest action wins from its date: a second
 * change that day replaces the first, and one dated later (a fallback date is a day ahead, see
 * targetChangeDate) is dropped, so it can't override this newer change.
 */
/** Each coach keeps their own target history for the client (their calendar is their own). */
async function recordWeeklyTarget(
  tx: Prisma.TransactionClient,
  clientId: string,
  coachId: string,
  weeklyTarget: number | null,
  localDate: string,
) {
  const effectiveFrom = toUtcDate(localDate);
  await tx.weeklyTargetChange.deleteMany({
    where: { clientId, coachId, effectiveFrom: { gt: effectiveFrom } },
  });
  await tx.weeklyTargetChange.upsert({
    where: { clientId_coachId_effectiveFrom: { clientId, coachId, effectiveFrom } },
    create: { clientId, coachId, weeklyTarget, effectiveFrom },
    update: { weeklyTarget },
  });
}

/** The client's calendar would hold more workouts than a plan can (PRD §8.3). */
class CalendarFull extends Error {
  constructor() {
    super("full");
  }
}

class AssignAborted extends Error {
  constructor() {
    super("notFound");
  }
}

const assignmentSelect = {
  id: true,
  planId: true,
  scheduleMode: true,
  startedAt: true,
} as const;

/** A finished, non-deleted session: what makes a scheduled workout done (PRD §8.3). */
const doneSessionWhere = { completedAt: { not: null }, deletedAt: null } as const;
/** Any non-deleted session (in progress or done): locks a scheduled workout against coach edits. */
const startedSessionWhere = { deletedAt: null } as const;

const scheduledSessionSelect = {
  id: true,
  localDate: true,
  planDay: { include: planDetailInclude.days.include },
  sessions: { where: startedSessionWhere, select: { id: true }, take: 1 },
} satisfies Prisma.ScheduledWorkoutSelect;

function toScheduledSession(
  row: Prisma.ScheduledWorkoutGetPayload<{ select: typeof scheduledSessionSelect }>,
): ScheduledSessionRecord | null {
  if (!row.planDay) return null;
  return {
    id: row.id,
    localDate: fromUtcDate(row.localDate),
    locked: row.sessions.length > 0,
    day: toPlanDayRecord(row.planDay),
  };
}

/**
 * What a client's own move leaves behind (PRD §8.3): the date it was planned on, or null once it is
 * back there. Null altogether when they may not move it there.
 */
export function clientMove(
  row: { localDate: string; movedFrom: string | null },
  to: string,
  now: Date,
): { movedFrom: string | null } | null {
  const plannedOn = row.movedFrom ?? row.localDate;
  const allowed = isClientMoveAllowed(
    { from: row.localDate, to, plannedOn },
    now.toISOString().slice(0, 10),
  );
  return allowed ? { movedFrom: to === plannedOn ? null : plannedOn } : null;
}

const scheduledSelect = {
  id: true,
  assignmentId: true,
  planDayId: true,
  dayTitle: true,
  localDate: true,
  originalLocalDate: true,
  clientMovedFrom: true,
  planDay: { select: { title: true } },
  sessions: {
    where: startedSessionWhere,
    orderBy: { startedAt: "asc" },
    select: { localDate: true, completedAt: true },
  },
} as const;

/** The planned date of a workout the client moved. Trained on that date after all, it isn't moved. */
export const movedFrom = (plannedOn: string | null, localDate: string) =>
  plannedOn === localDate ? null : plannedOn;

function toScheduledRecord(row: {
  id: string;
  assignmentId: string;
  planDayId: string | null;
  dayTitle: string;
  localDate: Date;
  originalLocalDate: Date | null;
  clientMovedFrom: Date | null;
  planDay: { title: string } | null;
  sessions: { localDate: Date; completedAt: Date | null }[];
}): ScheduledWorkoutRecord {
  const started = row.sessions[0];
  const done = row.sessions
    .filter((s) => s.completedAt !== null)
    .toSorted((a, b) => a.completedAt!.getTime() - b.completedAt!.getTime())[0];
  return {
    id: row.id,
    assignmentId: row.assignmentId,
    planDayId: row.planDayId,
    title: row.planDay?.title ?? row.dayTitle,
    localDate: fromUtcDate(row.localDate),
    startedDate: started ? fromUtcDate(started.localDate) : null,
    doneDate: done ? fromUtcDate(done.localDate) : null,
    plannedOn: fromUtcDate(row.clientMovedFrom ?? row.originalLocalDate ?? row.localDate),
    movedFrom: movedFrom(
      row.clientMovedFrom && fromUtcDate(row.clientMovedFrom),
      fromUtcDate(row.localDate),
    ),
  };
}

/**
 * Sessions let go of these plans before the plans are deleted, so logged history stays (PRD §5).
 * Leaving it to SET NULL fails: a session has three links into its plan, and Postgres checks the
 * others while clearing one.
 */
async function unlinkSessions(
  tx: Prisma.TransactionClient,
  plan: Prisma.PlanWhereInput,
): Promise<void> {
  await tx.workoutSession.updateMany({
    where: {
      OR: [
        { assignment: { plan } },
        { planDay: { plan } },
        { scheduledWorkout: { assignment: { plan } } },
      ],
    },
    data: { assignmentId: null, planDayId: null, scheduledWorkoutId: null },
  });
}

const futureScheduleWhere = (assignmentId: string, from: string) => ({
  assignmentId,
  localDate: { gte: toUtcDate(from) },
  sessions: { none: startedSessionWhere },
});

/** Removes an assignment's scheduled workouts dated on or after `from` that aren't done. */
async function clearFutureSchedule(
  tx: Prisma.TransactionClient,
  assignmentId: string,
  from: string,
): Promise<void> {
  await tx.scheduledWorkout.deleteMany({ where: futureScheduleWhere(assignmentId, from) });
}

/**
 * As `clearFutureSchedule`, returning the removed workouts that still have a plan day: the ones
 * an undo can add back (PRD §8.3).
 */
async function takeFutureSchedule(
  tx: Prisma.TransactionClient,
  assignmentId: string,
  from: string,
): Promise<ScheduledWorkoutInput[]> {
  const rows = await tx.scheduledWorkout.findMany({
    where: futureScheduleWhere(assignmentId, from),
    select: { id: true, planDayId: true, localDate: true },
    orderBy: [{ localDate: "asc" }, { id: "asc" }],
  });
  await tx.scheduledWorkout.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
  return rows.flatMap((row) =>
    row.planDayId === null
      ? []
      : [{ id: row.id, planDayId: row.planDayId, localDate: fromUtcDate(row.localDate) }],
  );
}

/** The last date an ending block was current: the day before `localDate`, never before it began. */
export function endedOnFor(startsOn: string | null, localDate: string): string {
  const before = addDays(localDate, -1);
  return startsOn !== null && startsOn > before ? startsOn : before;
}

const endedOnDate = (startsOn: Date | null, localDate: string) =>
  toUtcDate(endedOnFor(startsOn && fromUtcDate(startsOn), localDate));

/** Ended blocks oldest first, then the current block, then queued blocks in order (PRD §8.5). */
export function sortProgram(
  blocks: (ProgramBlockRecord & { position: number; startedAt: Date })[],
): ProgramBlockRecord[] {
  const rank = { ended: 0, current: 1, queued: 2 } as const;
  return blocks
    .toSorted(
      (a, b) =>
        rank[a.status] - rank[b.status] ||
        (a.status === "queued"
          ? a.position - b.position
          : (a.startsOn ?? "").localeCompare(b.startsOn ?? "") ||
            a.startedAt.getTime() - b.startedAt.getTime()) ||
        a.id.localeCompare(b.id),
    )
    .map(({ position: _p, startedAt: _s, ...block }) => block);
}

/** Another request moved the program on first: this one changes nothing. */
class ProgramRaced extends Error {
  constructor() {
    super("raced");
  }
}

const currentBlockSelect = {
  id: true,
  startsOn: true,
  lengthWeeks: true,
  lengthSessions: true,
  _count: { select: { sessions: { where: doneSessionWhere } } },
} as const;

/**
 * Ends the current block whose successor starts on `startsOn` (PRD §8.5). Its last day is the day
 * before, or for a sessions block the day of its last completed session. Throws ProgramRaced when
 * another request already ended it.
 */
async function endBlock(
  tx: Prisma.TransactionClient,
  current: { id: string; startsOn: Date | null; lengthSessions: number | null },
  startsOn: string,
  now: Date,
): Promise<void> {
  let endedOn = endedOnFor(current.startsOn && fromUtcDate(current.startsOn), startsOn);
  if (current.lengthSessions !== null) {
    const last = await tx.workoutSession.findFirst({
      where: { assignmentId: current.id, ...doneSessionWhere },
      orderBy: { localDate: "desc" },
      select: { localDate: true },
    });
    if (last) endedOn = fromUtcDate(last.localDate);
  }
  await clearFutureSchedule(tx, current.id, startsOn);
  const ended = await tx.assignment.updateMany({
    where: { id: current.id, endedAt: null },
    data: { endedAt: now, endedOn: toUtcDate(endedOn) },
  });
  if (ended.count === 0) throw new ProgramRaced();
}

const blockStartSelect = {
  id: true,
  planId: true,
  coachId: true,
  scheduleMode: true,
  weekdays: true,
  lengthWeeks: true,
  lengthSessions: true,
} as const;

/**
 * Makes a queued block the client's current block from `startsOn` (PRD §8.5). A calendar block
 * gets its dates by quick fill on its weekdays for its length. Its plan's weekly target counts
 * from `startsOn` on (PRD §18). The previous current block must already be ended.
 */
async function startBlock(
  tx: Prisma.TransactionClient,
  clientId: string,
  block: {
    id: string;
    planId: string;
    coachId: string;
    scheduleMode: ScheduleMode;
    weekdays: number[] | null;
    lengthWeeks: number | null;
    lengthSessions: number | null;
  },
  startsOn: string,
  now: Date,
): Promise<void> {
  const started = await tx.assignment.updateMany({
    where: { id: block.id, queued: true, endedAt: null },
    data: { queued: false, startsOn: toUtcDate(startsOn), startedAt: now },
  });
  if (started.count === 0) throw new ProgramRaced();
  const plan = await tx.plan.findUniqueOrThrow({
    where: { id: block.planId },
    select: {
      weeklyTarget: true,
      days: { orderBy: { position: "asc" }, select: { id: true, title: true } },
    },
  });
  await recordWeeklyTarget(tx, clientId, block.coachId, plan.weeklyTarget, startsOn);
  if (block.scheduleMode !== "calendar") return;
  const entries = blockCalendar({ ...block, startsOn, days: plan.days });
  if (entries.length === 0) return;
  await tx.scheduledWorkout.createMany({
    data: entries.map(({ localDate, day }) => ({
      id: uuidv7(),
      assignmentId: block.id,
      planDayId: day.id,
      dayTitle: day.title,
      localDate: toUtcDate(localDate),
    })),
  });
}

/** Keeps a plan's day positions 0, 1, 2... so "Day 2 of 3" reads right. Moves go through
 *  negatives, because positions are unique. */
async function renumberDays(tx: Prisma.TransactionClient, planId: string) {
  const days = await tx.planDay.findMany({
    where: { planId },
    orderBy: { position: "asc" },
    select: { id: true, position: true },
  });
  const moved = days.flatMap((day, index) => (day.position === index ? [] : [{ ...day, index }]));
  for (const day of moved) {
    await tx.planDay.update({ where: { id: day.id }, data: { position: -1 - day.index } });
  }
  for (const day of moved) {
    await tx.planDay.update({ where: { id: day.id }, data: { position: day.index } });
  }
}

/**
 * The client's calendar (PRD §8.3): their current assignment when it is this coach's copy for
 * them, switched to the calendar and left open-ended. Otherwise a new, empty calendar plan
 * starts today and the current assignment ends. Queued blocks go, with their plan copies.
 */
async function ensureCalendar(
  tx: Prisma.TransactionClient,
  coachId: string,
  clientId: string,
  title: string,
  now: Date,
  localDate: string,
): Promise<{ assignmentId: string; planId: string }> {
  const queued = await tx.assignment.findMany({
    where: { clientId, coachId, endedAt: null, queued: true },
    select: { id: true, planId: true },
  });
  if (queued.length > 0) {
    await tx.assignment.deleteMany({ where: { id: { in: queued.map((b) => b.id) } } });
    await tx.plan.deleteMany({
      where: { id: { in: queued.map((b) => b.planId) }, forClientId: clientId },
    });
  }
  const current = await tx.assignment.findFirst({
    where: { clientId, coachId, endedAt: null, queued: false },
    select: {
      id: true,
      planId: true,
      scheduleMode: true,
      startsOn: true,
      lengthWeeks: true,
      lengthSessions: true,
      plan: { select: { ownerId: true, forClientId: true, weeklyTarget: true } },
    },
  });
  if (current && current.plan.ownerId === coachId && current.plan.forClientId === clientId) {
    const switching = current.scheduleMode !== "calendar";
    if (switching || current.lengthWeeks !== null || current.lengthSessions !== null) {
      await tx.assignment.update({
        where: { id: current.id },
        data: { scheduleMode: "calendar", lengthWeeks: null, lengthSessions: null },
      });
    }
    if (switching || current.plan.weeklyTarget !== null) {
      // The calendar's weeks count the workouts scheduled in them, not a weekly target. A
      // rotation copy takes the calendar's title, so it doesn't keep its old plan's name.
      await tx.plan.update({
        where: { id: current.planId },
        data: { weeklyTarget: null, weeklyTargetMax: null, ...(switching ? { title } : {}) },
      });
      await recordWeeklyTarget(tx, clientId, coachId, null, localDate);
    }
    return { assignmentId: current.id, planId: current.planId };
  }
  const plan = await tx.plan.create({
    data: { ownerId: coachId, title, forClientId: clientId },
    select: { id: true },
  });
  if (current) {
    await clearFutureSchedule(tx, current.id, localDate);
    const ended = await tx.assignment.updateMany({
      where: { id: current.id, endedAt: null },
      data: { endedAt: now, endedOn: endedOnDate(current.startsOn, localDate) },
    });
    if (ended.count === 0) throw new ProgramRaced();
  }
  const created = await tx.assignment.create({
    data: {
      planId: plan.id,
      clientId,
      coachId,
      startedAt: now,
      scheduleMode: "calendar",
      startsOn: toUtcDate(localDate),
    },
    select: { id: true },
  });
  // The calendar has no weekly target: its weeks count the workouts scheduled in them.
  await recordWeeklyTarget(tx, clientId, coachId, null, localDate);
  return { assignmentId: created.id, planId: plan.id };
}

export function prismaAssignmentStore(
  getDb: () => PrismaClient,
): Pick<
  Store,
  | "assignPlan"
  | "listScheduled"
  | "nextScheduled"
  | "addScheduled"
  | "moveScheduled"
  | "moveScheduledByClient"
  | "removeScheduled"
  | "getScheduledSession"
  | "saveScheduledSession"
  | "addToCalendar"
  | "findActiveAssignment"
  | "listProgram"
  | "addBlock"
  | "updateBlock"
  | "removeBlock"
  | "advanceProgram"
  | "latestCompletionsByDay"
  | "listSessionsBetween"
  | "countFinishedSessions"
  | "listFinishedSessionDates"
  | "listWeeklyTargetChanges"
  | "listProgressSessions"
  | "coachCounts"
  | "clientActivity"
  | "weeklyTargetFor"
  | "listDigestSessions"
  | "listSessionHistory"
  | "getSessionDetail"
  | "listWorkingSetsBefore"
> {
  return {
    async assignPlan(coachId, clientId, planId, now, localDate, scheduleMode) {
      try {
        return await getDb().$transaction(async (tx) => {
          const source = await tx.plan.findFirst({
            where: { id: planId, ownerId: coachId },
            include: planCopyInclude,
          });
          if (!source) throw new AssignAborted();

          const current = await tx.assignment.findFirst({
            where: { clientId, coachId, endedAt: null, queued: false },
            select: {
              ...assignmentSelect,
              startsOn: true,
              lengthWeeks: true,
              lengthSessions: true,
              _count: { select: { sessions: { where: doneSessionWhere } } },
              plan: { select: { sourcePlanId: true } },
            },
          });
          // The plan the client already follows, or its library plan: only the mode can change.
          const same =
            current !== null &&
            (current.planId === planId ||
              (!source.isTemplate && current.plan.sourcePlanId === planId));
          if (current && same) {
            if (current.scheduleMode === scheduleMode) {
              const { id, planId: currentPlanId, scheduleMode: mode, startedAt } = current;
              return {
                kind: "assigned" as const,
                assignment: {
                  id,
                  planId: currentPlanId,
                  scheduleMode: mode,
                  startedAt,
                  planTitle: source.title,
                },
                removed: [],
              };
            }
            const removed =
              scheduleMode === "rotation"
                ? await takeFutureSchedule(tx, current.id, localDate)
                : [];
            const updated = await tx.assignment.update({
              where: { id: current.id },
              data: { scheduleMode },
              select: assignmentSelect,
            });
            return {
              kind: "assigned" as const,
              assignment: { ...updated, planTitle: source.title },
              removed,
            };
          }

          // Every assignment copies the plan (PRD §8.5): the client's plan is a separate Plan row.
          const copy = await tx.plan.create({
            data: planCopyData(source, coachId, false, clientId),
            select: { id: true },
          });

          // Ending the old assignment keeps its sessions and their links (PRD §5).
          if (current) {
            await clearFutureSchedule(tx, current.id, localDate);
            await tx.assignment.update({
              where: { id: current.id },
              data: { endedAt: now, endedOn: endedOnDate(current.startsOn, localDate) },
            });
          }
          // Switching plans mid-block keeps the block's end, so queued blocks start on time.
          const length = current
            ? remainingLength(
                {
                  startsOn: current.startsOn && fromUtcDate(current.startsOn),
                  lengthWeeks: current.lengthWeeks,
                  lengthSessions: current.lengthSessions,
                },
                localDate,
                current._count.sessions,
              )
            : { lengthWeeks: null, lengthSessions: null };
          const created = await tx.assignment.create({
            data: {
              planId: copy.id,
              clientId,
              coachId,
              startedAt: now,
              scheduleMode,
              startsOn: toUtcDate(localDate),
              ...length,
            },
            select: assignmentSelect,
          });
          await recordWeeklyTarget(tx, clientId, coachId, source.weeklyTarget, localDate);
          return {
            kind: "assigned" as const,
            assignment: { ...created, planTitle: source.title },
            removed: [],
          };
        });
      } catch (err) {
        if (err instanceof AssignAborted) return { kind: "notFound" };
        // Another assignment for this client won the race on the one-active index.
        if (isUniqueViolation(err)) return { kind: "conflict" };
        throw err;
      }
    },

    async findActiveAssignment(clientId, coachId) {
      if (coachId === null) return null;
      const assignment = await getDb().assignment.findFirst({
        where: { clientId, coachId, endedAt: null, queued: false },
        select: {
          ...assignmentSelect,
          startsOn: true,
          lengthWeeks: true,
          lengthSessions: true,
          weekdays: true,
          plan: {
            select: {
              title: true,
              sourcePlanId: true,
              suggestedWeekdays: true,
              frequency: true,
              weeklyTarget: true,
              weeklyTargetMax: true,
              days: {
                orderBy: { position: "asc" },
                select: {
                  id: true,
                  position: true,
                  title: true,
                  description: true,
                  muscleTagsOverride: true,
                  exercises: {
                    orderBy: { position: "asc" },
                    select: {
                      restSeconds: true,
                      supersetGroup: true,
                      exercise: { select: { primaryMuscles: true } },
                      sets: {
                        orderBy: { position: "asc" },
                        select: { setType: true, targetDurationSeconds: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!assignment) return null;
      const { plan, ...rest } = assignment;
      return {
        ...rest,
        startsOn: rest.startsOn && fromUtcDate(rest.startsOn),
        planTitle: plan.title,
        sourcePlanId: plan.sourcePlanId,
        weekdays: rest.weekdays.length > 0 ? rest.weekdays : plan.suggestedWeekdays,
        frequency: plan.frequency,
        weeklyTarget: plan.weeklyTarget,
        weeklyTargetMax: plan.frequency === "flexible" ? plan.weeklyTargetMax : null,
        days: plan.days.map((day) => ({
          ...day,
          exercises: day.exercises.map(({ exercise, ...pe }) => ({
            ...pe,
            primaryMuscles: exercise.primaryMuscles,
          })),
        })),
      };
    },

    async listProgram(clientId, coachId) {
      if (coachId === null) return [];
      const rows = await getDb().assignment.findMany({
        where: { clientId, coachId },
        select: {
          id: true,
          planId: true,
          scheduleMode: true,
          queued: true,
          position: true,
          startsOn: true,
          endedOn: true,
          lengthWeeks: true,
          lengthSessions: true,
          weekdays: true,
          startedAt: true,
          endedAt: true,
          plan: {
            select: {
              title: true,
              frequency: true,
              weeklyTarget: true,
              weeklyTargetMax: true,
              suggestedWeekdays: true,
              _count: { select: { days: true } },
            },
          },
          _count: { select: { sessions: { where: doneSessionWhere } } },
        },
      });
      return sortProgram(
        rows.map((row) => ({
          ...blockSettingsOf(row.plan),
          id: row.id,
          planId: row.planId,
          planTitle: row.plan.title,
          dayCount: row.plan._count.days,
          scheduleMode: row.scheduleMode,
          status: row.endedAt !== null ? "ended" : row.queued ? "queued" : "current",
          startsOn: row.startsOn && fromUtcDate(row.startsOn),
          endedOn: row.endedOn && fromUtcDate(row.endedOn),
          lengthWeeks: row.lengthWeeks,
          lengthSessions: row.lengthSessions,
          weekdays: (row.weekdays ?? []) as IsoWeekday[],
          completedSessions: row._count.sessions,
          position: row.position,
          startedAt: row.startedAt,
        })),
      );
    },

    async addBlock(coachId, clientId, input, now, localDate) {
      try {
        return await getDb().$transaction(async (tx) => {
          const source = await tx.plan.findFirst({
            where: { id: input.planId, ownerId: coachId },
            include: planCopyInclude,
          });
          if (!source) throw new AssignAborted();
          let current: {
            id: string;
            startsOn: Date | null;
            lengthWeeks: number | null;
            lengthSessions: number | null;
            _count: { sessions: number };
          } | null = await tx.assignment.findFirst({
            where: { clientId, coachId, endedAt: null, queued: false },
            select: currentBlockSelect,
          });
          const queued = await tx.assignment.findMany({
            where: { clientId, coachId, endedAt: null, queued: true },
            orderBy: [{ position: "asc" }, { id: "asc" }],
            select: { id: true },
          });
          if (queued.length >= MAX_QUEUED_BLOCKS) return { kind: "tooMany" as const };
          // A current block already over with nothing after it ends today: the new block starts
          // now rather than back on the day after the old one's end.
          if (
            current &&
            queued.length === 0 &&
            isBlockOver(
              {
                startsOn: current.startsOn && fromUtcDate(current.startsOn),
                lengthWeeks: current.lengthWeeks,
                lengthSessions: current.lengthSessions,
              },
              localDate,
              current._count.sessions,
            )
          ) {
            await endBlock(tx, current, localDate, now);
            current = null;
          }

          const copy = await tx.plan.create({
            data: planCopyData(source, coachId, false, clientId),
            select: { id: true },
          });
          const startNow = !current && queued.length === 0;
          // Behind a block with no length, "after" would wait forever: it starts next Monday too.
          const first =
            current !== null &&
            (input.start === "nextMonday" ||
              (current.lengthWeeks === null && current.lengthSessions === null));
          // Queued blocks keep positions 0..n-1; a "next Monday" block goes first.
          for (const [index, block] of queued.entries()) {
            await tx.assignment.update({
              where: { id: block.id },
              data: { position: first ? index + 1 : index },
            });
          }
          const created = await tx.assignment.create({
            data: {
              planId: copy.id,
              clientId,
              coachId,
              scheduleMode: input.scheduleMode,
              queued: true,
              position: first ? 0 : queued.length,
              lengthWeeks: input.lengthWeeks,
              lengthSessions: input.lengthSessions,
              weekdays: input.weekdays,
            },
            select: blockStartSelect,
          });
          if (startNow) {
            await startBlock(tx, clientId, created, localDate, now);
            return { kind: "added" as const, blockId: created.id, status: "current" as const };
          }
          if (first && current) {
            // The current block ends this Sunday, so the new one starts next Monday.
            const startsOn = current.startsOn ? fromUtcDate(current.startsOn) : localDate;
            await tx.assignment.update({
              where: { id: current.id },
              data: {
                startsOn: toUtcDate(startsOn),
                lengthWeeks: weeksToEndThisWeek(startsOn, localDate),
                lengthSessions: null,
              },
            });
          }
          return { kind: "added" as const, blockId: created.id, status: "queued" as const };
        });
      } catch (err) {
        if (err instanceof AssignAborted) return { kind: "notFound" };
        if (isUniqueViolation(err) || err instanceof ProgramRaced) return { kind: "conflict" };
        throw err;
      }
    },

    async updateBlock(coachId, clientId, blockId, update, localDate) {
      return getDb().$transaction(async (tx) => {
        const block = await tx.assignment.findFirst({
          where: { id: blockId, clientId, endedAt: null, plan: { ownerId: coachId } },
          select: {
            ...blockStartSelect,
            queued: true,
            startsOn: true,
            _count: { select: { sessions: { where: doneSessionWhere } } },
          },
        });
        if (!block) return "notFound";
        if (
          !block.queued &&
          !lengthKeepsEnd(
            { startsOn: block.startsOn && fromUtcDate(block.startsOn), ...update },
            localDate,
            block._count.sessions,
          )
        ) {
          return "tooShort";
        }
        await tx.assignment.update({
          where: { id: block.id },
          data: { lengthWeeks: update.lengthWeeks, lengthSessions: update.lengthSessions },
        });
        // A current calendar block's dates follow its new length (PRD §8.5).
        if (block.queued || block.scheduleMode !== "calendar" || block.startsOn === null) {
          return "updated";
        }
        const days = await tx.planDay.findMany({
          where: { planId: block.planId },
          orderBy: { position: "asc" },
          select: { id: true, title: true },
        });
        const base = { startsOn: fromUtcDate(block.startsOn), weekdays: block.weekdays, days };
        const before = blockCalendar({
          ...base,
          lengthWeeks: block.lengthWeeks,
          lengthSessions: block.lengthSessions,
        });
        const after = blockCalendar({ ...base, ...update });
        const lastAfter = after.at(-1)?.localDate ?? base.startsOn;
        if (after.length < before.length) {
          await clearFutureSchedule(
            tx,
            block.id,
            lastAfter >= localDate ? addDays(lastAfter, 1) : localDate,
          );
        }
        const added = after.slice(before.length).filter((e) => e.localDate >= localDate);
        if (added.length > 0) {
          await tx.scheduledWorkout.createMany({
            data: added.map(({ localDate: date, day }) => ({
              id: uuidv7(),
              assignmentId: block.id,
              planDayId: day.id,
              dayTitle: day.title,
              localDate: toUtcDate(date),
            })),
          });
        }
        return "updated";
      });
    },

    async removeBlock(coachId, clientId, blockId) {
      const db = getDb();
      return db.$transaction(async (tx) => {
        const block = await tx.assignment.findFirst({
          where: { id: blockId, clientId, endedAt: null, queued: true, plan: { ownerId: coachId } },
          select: { id: true, planId: true, plan: { select: { forClientId: true } } },
        });
        if (!block) return "notFound" as const;
        // The client's own copy goes with it (deleting the plan removes the block too).
        if (block.plan.forClientId === clientId) {
          await tx.plan.delete({ where: { id: block.planId } });
        } else {
          await tx.assignment.delete({ where: { id: block.id } });
        }
        const rest = await tx.assignment.findMany({
          where: { clientId, coachId, endedAt: null, queued: true },
          orderBy: [{ position: "asc" }, { id: "asc" }],
          select: { id: true },
        });
        for (const [index, row] of rest.entries()) {
          await tx.assignment.update({ where: { id: row.id }, data: { position: index } });
        }
        return "removed" as const;
      });
    },

    async advanceProgram(clientId, coachId, localDate, now) {
      if (coachId === null) return false;
      const db = getDb();
      // Most reads have nothing queued: skip the transaction then.
      const waiting = await db.assignment.count({
        where: { clientId, coachId, endedAt: null, queued: true },
      });
      if (waiting === 0) return false;
      try {
        return await db.$transaction(async (tx) => {
          let changed = false;
          for (let step = 0; step <= MAX_QUEUED_BLOCKS; step++) {
            const next = await tx.assignment.findFirst({
              where: { clientId, coachId, endedAt: null, queued: true },
              orderBy: [{ position: "asc" }, { id: "asc" }],
              select: blockStartSelect,
            });
            if (!next) break;
            const current = await tx.assignment.findFirst({
              where: { clientId, coachId, endedAt: null, queued: false },
              select: currentBlockSelect,
            });
            let startsOn = localDate;
            if (current) {
              const block = {
                startsOn: current.startsOn && fromUtcDate(current.startsOn),
                lengthWeeks: current.lengthWeeks,
                lengthSessions: current.lengthSessions,
              };
              if (!isBlockOver(block, localDate, current._count.sessions)) break;
              // Backdating is safe: addBlock never queues behind a block that is already over.
              startsOn = nextBlockStart(block, localDate);
              await endBlock(tx, current, startsOn, now);
            }
            await startBlock(tx, clientId, next, startsOn, now);
            changed = true;
          }
          return changed;
        });
      } catch (err) {
        // Another request moved the program on at the same time.
        if (isUniqueViolation(err) || err instanceof ProgramRaced) return false;
        throw err;
      }
    },

    async listScheduled(clientId, from, to, assignmentId, coachId) {
      if (coachId === null) return [];
      const rows = await getDb().scheduledWorkout.findMany({
        where: {
          assignment: {
            clientId,
            ...(assignmentId !== null && { id: assignmentId }),
            ...(coachId !== undefined && { coachId }),
          },
          localDate: { gte: toUtcDate(from), lte: toUtcDate(to) },
        },
        orderBy: [{ localDate: "asc" }, { id: "asc" }],
        select: scheduledSelect,
      });
      return rows.map(toScheduledRecord);
    },

    async nextScheduled(clientId, assignmentId, after) {
      const row = await getDb().scheduledWorkout.findFirst({
        where: {
          assignment: { id: assignmentId, clientId },
          localDate: { gt: toUtcDate(after) },
          planDayId: { not: null },
          sessions: { none: doneSessionWhere },
        },
        orderBy: [{ localDate: "asc" }, { id: "asc" }],
        select: scheduledSelect,
      });
      return row ? toScheduledRecord(row) : null;
    },

    async addScheduled(clientId, assignmentId, entries, replaceFrom) {
      const db = getDb();
      const dayIds = [...new Set(entries.map((e) => e.planDayId))];
      // Only days of this client's own assignment's plan, with their titles copied in.
      const days = await db.planDay.findMany({
        where: {
          id: { in: dayIds },
          plan: { assignments: { some: { id: assignmentId, clientId } } },
        },
        select: { id: true, title: true },
      });
      if (days.length !== dayIds.length) return "badDay";
      const titleOf = new Map(days.map((day) => [day.id, day.title]));
      await db.$transaction(async (tx) => {
        if (replaceFrom !== null) await clearFutureSchedule(tx, assignmentId, replaceFrom);
        await tx.scheduledWorkout.createMany({
          data: entries.map((entry) => ({
            id: entry.id,
            assignmentId,
            planDayId: entry.planDayId,
            dayTitle: titleOf.get(entry.planDayId)!,
            localDate: toUtcDate(entry.localDate),
          })),
          // A repeated write (a retry, or undoing a removal) leaves stored ids as they are.
          skipDuplicates: true,
        });
      });
      return "added";
    },

    async moveScheduled(clientId, assignmentId, id, localDate) {
      const db = getDb();
      const where = { id, assignment: { id: assignmentId, clientId } };
      const { count } = await db.scheduledWorkout.updateMany({
        where: { ...where, sessions: { none: startedSessionWhere } },
        data: {
          localDate: toUtcDate(localDate),
          originalLocalDate: null,
          clientMovedAt: null,
          clientMovedFrom: null,
        },
      });
      if (count > 0) return "moved";
      return (await db.scheduledWorkout.count({ where })) > 0 ? "locked" : "notFound";
    },

    async moveScheduledByClient(clientId, assignmentId, id, localDate, from, now) {
      const db = getDb();
      const where = { id, assignment: { id: assignmentId, clientId } };
      const row = await db.scheduledWorkout.findFirst({
        where,
        select: { localDate: true, clientMovedFrom: true },
      });
      if (!row) return "notFound";
      const on = fromUtcDate(row.localDate);
      // Moved there already: the answer to the first try got lost.
      if (from !== null && on !== from) return on === localDate ? "moved" : "changed";
      const move = clientMove(
        {
          localDate: on,
          movedFrom: row.clientMovedFrom && fromUtcDate(row.clientMovedFrom),
        },
        localDate,
        now,
      );
      if (move === null) return "outOfRange";
      const { count } = await db.scheduledWorkout.updateMany({
        // Only from the date it was checked on, and not once it is started.
        where: { ...where, localDate: row.localDate, sessions: { none: startedSessionWhere } },
        data: {
          localDate: toUtcDate(localDate),
          originalLocalDate: null,
          clientMovedAt: move.movedFrom === null ? null : now,
          clientMovedFrom: move.movedFrom && toUtcDate(move.movedFrom),
        },
      });
      if (count > 0) return "moved";
      // Started, or moved or removed since it was read.
      const started = await db.scheduledWorkout.count({
        where: { ...where, sessions: { some: startedSessionWhere } },
      });
      return started > 0 ? "locked" : "changed";
    },

    async getScheduledSession(clientId, assignmentId, id) {
      const row = await getDb().scheduledWorkout.findFirst({
        where: { id, assignment: { id: assignmentId, clientId } },
        select: scheduledSessionSelect,
      });
      return row ? toScheduledSession(row) : null;
    },

    async saveScheduledSession(coachId, clientId, assignmentId, id, input) {
      return getDb().$transaction(async (tx) => {
        // Only the calendar's owner edits it: a coach who took over a client starts their own.
        const where = {
          id,
          assignment: { id: assignmentId, clientId, plan: { ownerId: coachId } },
        };
        const row = await tx.scheduledWorkout.findFirst({
          where,
          select: {
            planDayId: true,
            planDay: { select: { muscleTagsOverride: true } },
            assignment: { select: { planId: true } },
            // Once the client starts it (maybe offline), it is theirs: the plan they follow stays.
            sessions: { where: { deletedAt: null }, select: { id: true }, take: 1 },
          },
        });
        if (!row) return "notFound" as const;
        if (row.sessions.length > 0) return "locked" as const;
        const exerciseIds = [...new Set(input.exercises.map((e) => e.exerciseId))];
        if (exerciseIds.length > 0) {
          const valid = await tx.exercise.count({
            where: {
              id: { in: exerciseIds },
              OR: [{ ownerCoachId: null, retiredAt: null }, { ownerCoachId: coachId }],
            },
          });
          if (valid !== exerciseIds.length) return "invalidExercise" as const;
        }
        const planId = row.assignment.planId;
        const title = input.title.trim();
        const fields = {
          title,
          description: normalizeDescription(input.description),
          exercises: { create: exercisesCreateData(input.exercises) },
        };
        // A workout an older calendar shares with other dates is split off: only this date changes.
        const shared =
          row.planDayId === null ||
          (await tx.scheduledWorkout.count({
            where: { planDayId: row.planDayId, id: { not: id } },
          })) > 0;
        let dayId = row.planDayId;
        if (shared || dayId === null) {
          const last = await tx.planDay.aggregate({ where: { planId }, _max: { position: true } });
          const day = await tx.planDay.create({
            data: {
              planId,
              position: (last._max.position ?? -1) + 1,
              muscleTagsOverride: row.planDay?.muscleTagsOverride ?? [],
              ...fields,
            },
            select: { id: true },
          });
          dayId = day.id;
        } else {
          await tx.planExercise.deleteMany({ where: { planDayId: dayId } });
          await tx.planDay.update({ where: { id: dayId }, data: fields });
        }
        await tx.scheduledWorkout.update({
          where: { id },
          data: { planDayId: dayId, dayTitle: title },
        });
        // A newer updatedAt keeps an older builder draft of the calendar from saving over it.
        await tx.plan.update({ where: { id: planId }, data: { updatedAt: new Date() } });
        const saved = await tx.scheduledWorkout.findUniqueOrThrow({
          where: { id },
          select: scheduledSessionSelect,
        });
        return { kind: "saved" as const, session: toScheduledSession(saved)! };
      });
    },

    async removeScheduled(clientId, assignmentId, id) {
      const where = { id, assignment: { id: assignmentId, clientId } };
      return getDb().$transaction(async (tx) => {
        const row = await tx.scheduledWorkout.findFirst({
          where,
          select: { planDayId: true, assignment: { select: { planId: true } } },
        });
        const { count } = await tx.scheduledWorkout.deleteMany({
          where: { ...where, sessions: { none: startedSessionWhere } },
        });
        // The session's copy stays until the calendar next changes, so Undo can put it back.
        if (count === 0) return row ? "locked" : "notFound";
        return "removed" as const;
      });
    },

    async addToCalendar(coachId, clientId, input, now, localDate) {
      try {
        return await getDb().$transaction(
          async (tx) => {
            const calendar = await ensureCalendar(
              tx,
              coachId,
              clientId,
              input.calendarTitle,
              now,
              localDate,
            );
            if (input.planId !== null) {
              const library = await tx.plan.count({
                where: { id: input.planId, ownerId: coachId, forClientId: null },
              });
              if (library === 0) throw new AssignAborted();
            }
            // A newer updatedAt keeps an older builder draft of the calendar from saving over it.
            await tx.plan.update({
              where: { id: calendar.planId },
              data: {
                updatedAt: now,
                ...(input.planId !== null && { sourcePlanId: input.planId }),
              },
            });

            // Every date gets its own copy, from a library day or a session already on the calendar.
            const sourceIds = [
              ...new Set(input.entries.flatMap((e) => (e.sourceDayId ? [e.sourceDayId] : []))),
            ];
            const sources = await tx.planDay.findMany({
              where: {
                id: { in: sourceIds },
                plan: {
                  ownerId: coachId,
                  OR: [{ forClientId: null }, { id: calendar.planId }],
                },
              },
              include: planCopyInclude.days.include,
            });
            if (sources.length !== sourceIds.length) throw new AssignAborted();
            const sourceOf = new Map(sources.map((source) => [source.id, source]));
            const last = await tx.planDay.aggregate({
              where: { planId: calendar.planId },
              _max: { position: true },
            });
            let position = (last._max.position ?? -1) + 1;
            const created: string[] = [];

            if (input.replace) {
              const replaced = await tx.scheduledWorkout.findMany({
                where: {
                  assignmentId: calendar.assignmentId,
                  localDate: {
                    gte: toUtcDate(input.replace.from),
                    lte: toUtcDate(input.replace.to),
                  },
                  // A workout the client started (maybe offline, not yet done) keeps its date.
                  sessions: { none: { deletedAt: null } },
                },
                select: { id: true, planDayId: true },
              });
              await tx.scheduledWorkout.deleteMany({
                where: { id: { in: replaced.map((row) => row.id) } },
              });
              for (const row of replaced) if (row.planDayId) created.push(row.planDayId);
            }
            // After any replacing, a retry leaves stored sessions as they are, with no new copies.
            const stored = new Set(
              (
                await tx.scheduledWorkout.findMany({
                  where: { id: { in: input.entries.map((e) => e.id) } },
                  select: { id: true },
                })
              ).map((row) => row.id),
            );
            // Every copy is written in three batched inserts, so a long calendar stays one quick
            // transaction.
            const rows = dayRows();
            const data: Prisma.ScheduledWorkoutCreateManyInput[] = [];
            for (const entry of input.entries) {
              if (stored.has(entry.id)) continue;
              // A new session is its own empty day.
              const source =
                entry.sourceDayId !== undefined ? sourceOf.get(entry.sourceDayId)! : null;
              const day = rows.add(calendar.planId, position++, source ?? emptyDay(entry.title!));
              created.push(day.id);
              data.push({
                id: entry.id,
                assignmentId: calendar.assignmentId,
                planDayId: day.id,
                dayTitle: day.title,
                localDate: toUtcDate(entry.localDate),
              });
            }
            await rows.write(tx);
            // A repeated write leaves stored ids as they are; its new copies are pruned below.
            await tx.scheduledWorkout.createMany({ data, skipDuplicates: true });

            // A day goes some weeks after every workout scheduled with it is done (history keeps its
            // title): until then the coach can repeat it. And
            // a day this call left unused goes: a copy it made (a retry) or one whose dates it
            // replaced. A missed workout keeps its day, so the client can still do it late.
            await tx.planDay.deleteMany({
              where: {
                planId: calendar.planId,
                OR: [
                  {
                    scheduled: {
                      some: {},
                      none: {
                        OR: [
                          { sessions: { none: doneSessionWhere } },
                          { localDate: { gte: toUtcDate(addDays(localDate, -KEEP_DONE_DAYS)) } },
                        ],
                      },
                    },
                  },
                  // A session removed from the calendar leaves its copy for Undo until now. One
                  // being trained stays.
                  {
                    scheduled: { none: {} },
                    sessions: { none: { completedAt: null, deletedAt: null } },
                  },
                  { id: { in: created }, scheduled: { none: {} } },
                ],
              },
            });
            const open = await tx.planDay.count({
              where: {
                planId: calendar.planId,
                NOT: { scheduled: { some: {}, none: { sessions: { none: doneSessionWhere } } } },
              },
            });
            if (open > MAX_CALENDAR_DAYS) {
              throw new CalendarFull();
            }
            // Positions only order a calendar's copies, so gaps are fine; they restart well before
            // they outgrow their column.
            if (position > 10_000) await renumberDays(tx, calendar.planId);
            return { kind: "added" as const, planId: calendar.planId };
            // A template of many weeks copies a lot of rows: more than the default 5 s allows.
          },
          { timeout: 15_000 },
        );
      } catch (err) {
        if (err instanceof AssignAborted) return { kind: "notFound" };
        if (err instanceof CalendarFull) return { kind: "full" };
        if (err instanceof ProgramRaced || isUniqueViolation(err)) return { kind: "conflict" };
        throw err;
      }
    },

    async latestCompletionsByDay(assignmentId) {
      const rows = await getDb().workoutSession.groupBy({
        by: ["planDayId"],
        where: { assignmentId, completedAt: { not: null }, deletedAt: null },
        _max: { completedAt: true },
      });
      return rows.flatMap((row) =>
        row._max.completedAt
          ? [{ planDayId: row.planDayId, completedAt: row._max.completedAt }]
          : [],
      );
    },

    async listSessionsBetween(clientId, from, to) {
      const sessions = await getDb().workoutSession.findMany({
        where: {
          clientId,
          deletedAt: null,
          localDate: { gte: toUtcDate(from), lte: toUtcDate(to) },
        },
        select: { localDate: true, completedAt: true },
      });
      return sessions.map((s) => ({
        localDate: fromUtcDate(s.localDate),
        completed: s.completedAt !== null,
      }));
    },

    async countFinishedSessions(clientId, from) {
      return getDb().workoutSession.count({
        where: {
          clientId,
          deletedAt: null,
          completedAt: { not: null },
          ...(from !== undefined && { localDate: { gte: toUtcDate(from) } }),
        },
      });
    },

    async listFinishedSessionDates(clientId) {
      const rows = await getDb().workoutSession.findMany({
        where: { clientId, deletedAt: null, completedAt: { not: null } },
        select: { localDate: true },
      });
      return rows.map((row) => fromUtcDate(row.localDate));
    },

    async listWeeklyTargetChanges(clientId, coachId) {
      if (coachId === null) return [];
      const rows = await getDb().weeklyTargetChange.findMany({
        where: { clientId, coachId },
        orderBy: { effectiveFrom: "asc" },
        select: { effectiveFrom: true, weeklyTarget: true },
      });
      return rows.map((row) => ({
        effectiveFrom: fromUtcDate(row.effectiveFrom),
        weeklyTarget: row.weeklyTarget,
      }));
    },

    async listProgressSessions(clientId) {
      const rows = await getDb().workoutSession.findMany({
        where: { clientId, deletedAt: null, completedAt: { not: null } },
        orderBy: [{ completedAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          localDate: true,
          sets: {
            where: { deletedAt: null },
            orderBy: [{ exercisePosition: "asc" }, { position: "asc" }],
            select: {
              exerciseId: true,
              setType: true,
              reps: true,
              loadKg: true,
              durationSeconds: true,
              exercise: { select: { name: true, primaryMuscles: true, category: true } },
            },
          },
        },
      });
      return rows.map((row) => ({
        id: row.id,
        localDate: fromUtcDate(row.localDate),
        sets: row.sets.map((set) => ({
          exerciseId: set.exerciseId,
          exerciseName: set.exercise.name,
          primaryMuscles: set.exercise.primaryMuscles,
          category: set.exercise.category,
          setType: set.setType,
          reps: set.reps,
          loadKg: Number(set.loadKg),
          durationSeconds: set.durationSeconds,
        })),
      }));
    },

    async coachCounts(coachId, from, to) {
      const db = getDb();
      const [activeClients, plans, clientWorkouts] = await Promise.all([
        db.coachClient.count({ where: { coachId, status: "active" } }),
        db.plan.count({ where: { ownerId: coachId, forClientId: null } }),
        db.workoutSession.count({
          where: {
            client: { clientLinks: { some: { coachId, status: "active" } } },
            deletedAt: null,
            completedAt: { not: null },
            localDate: { gte: toUtcDate(from), lte: toUtcDate(to) },
          },
        }),
      ]);
      return { activeClients, plans, clientWorkouts };
    },

    async clientActivity(coachId, from, to) {
      const db = getDb();
      const links = await db.coachClient.findMany({
        where: { coachId, status: "active" },
        select: { clientId: true },
      });
      const clientIds = links.map((link) => link.clientId);
      if (clientIds.length === 0) return [];
      const week = { gte: toUtcDate(from), lte: toUtcDate(to) };
      // One query each, for every client at once.
      const [sessions, last, food, checkIns, assignments, lastScheduled] = await Promise.all([
        db.workoutSession.findMany({
          where: { clientId: { in: clientIds }, deletedAt: null, localDate: week },
          select: { clientId: true, localDate: true, completedAt: true },
        }),
        db.workoutSession.groupBy({
          by: ["clientId"],
          where: { clientId: { in: clientIds }, deletedAt: null, completedAt: { not: null } },
          _max: { localDate: true },
        }),
        db.foodEntry.groupBy({
          by: ["clientId", "localDate"],
          where: { clientId: { in: clientIds }, deletedAt: null, localDate: week },
        }),
        db.nutritionCheckIn.groupBy({
          by: ["clientId", "localDate"],
          where: {
            clientId: { in: clientIds },
            deletedAt: null,
            result: { not: null },
            localDate: week,
          },
        }),
        db.assignment.findMany({
          where: { clientId: { in: clientIds }, coachId, endedAt: null, queued: false },
          select: {
            id: true,
            clientId: true,
            scheduleMode: true,
            plan: { select: { weeklyTarget: true } },
            scheduled: { where: { localDate: week }, select: scheduledSelect },
          },
        }),
        db.scheduledWorkout.groupBy({
          by: ["assignmentId"],
          where: {
            assignment: { clientId: { in: clientIds }, coachId, endedAt: null, queued: false },
          },
          _max: { localDate: true },
        }),
      ]);
      const openPainFlags = await countOpenPainFlags(db, clientIds);
      return clientIds.map((clientId) => {
        const lastDate = last.find((row) => row.clientId === clientId)?._max.localDate;
        const assignment = assignments.find((row) => row.clientId === clientId);
        const lastPlanned = lastScheduled.find((row) => row.assignmentId === assignment?.id)?._max
          .localDate;
        return {
          clientId,
          hasPlan: assignment !== undefined,
          weeklyTarget: assignment?.plan.weeklyTarget ?? null,
          scheduleMode: assignment?.scheduleMode ?? "rotation",
          lastScheduledDate: lastPlanned ? fromUtcDate(lastPlanned) : null,
          scheduled:
            assignment?.scheduleMode === "calendar"
              ? assignment.scheduled.map(toScheduledRecord)
              : [],
          sessions: sessions
            .filter((row) => row.clientId === clientId)
            .map((row) => ({
              localDate: fromUtcDate(row.localDate),
              completed: row.completedAt !== null,
            })),
          lastSessionDate: lastDate ? fromUtcDate(lastDate) : null,
          foodLogDays: new Set(
            [...food, ...checkIns]
              .filter((row) => row.clientId === clientId)
              .map((row) => row.localDate.getTime()),
          ).size,
          openPainFlags: openPainFlags.get(clientId) ?? 0,
        };
      });
    },

    // The query form of targetForWeek (packages/shared): keep the two in step.
    async weeklyTargetFor(clientId, coachId, weekEnd) {
      if (coachId === null) return null;
      const row = await getDb().weeklyTargetChange.findFirst({
        where: { clientId, coachId, effectiveFrom: { lte: toUtcDate(weekEnd) } },
        orderBy: { effectiveFrom: "desc" },
        select: { weeklyTarget: true },
      });
      return row?.weeklyTarget ?? null;
    },

    async listDigestSessions(clientId, from, to) {
      const db = getDb();
      const rows = await db.workoutSession.findMany({
        where: { clientId, localDate: { gte: toUtcDate(from), lte: toUtcDate(to) } },
        orderBy: [{ completedAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
        select: {
          id: true,
          localDate: true,
          planDayTitle: true,
          completedAt: true,
          deletedAt: true,
          readinessEnergy: true,
          readinessSoreness: true,
          sets: {
            where: { deletedAt: null },
            orderBy: [{ exercisePosition: "asc" }, { position: "asc" }],
            select: {
              exerciseId: true,
              setType: true,
              reps: true,
              loadKg: true,
              durationSeconds: true,
              exercise: { select: { name: true, category: true } },
            },
          },
        },
      });
      const flags =
        rows.length === 0
          ? []
          : await db.note.findMany({
              where: {
                authorId: clientId,
                kind: "pain",
                subject: { in: [...CLIENT_NOTE_SUBJECTS] },
                subjectId: { in: rows.map((row) => row.id) },
                deletedAt: null,
              },
              select: { subjectId: true, acknowledgedAt: true },
            });
      return rows.map((row) => ({
        id: row.id,
        localDate: fromUtcDate(row.localDate),
        title: row.planDayTitle,
        completedAt: row.completedAt,
        deleted: row.deletedAt !== null,
        readinessEnergy: row.readinessEnergy,
        readinessSoreness: row.readinessSoreness,
        sets: row.sets.map(({ exercise, ...set }) => ({
          ...set,
          loadKg: Number(set.loadKg),
          exerciseName: exercise.name,
          category: exercise.category,
        })),
        painFlags: flags
          .filter((flag) => flag.subjectId === row.id)
          .map((flag) => ({ acknowledged: flag.acknowledgedAt !== null })),
      }));
    },

    async listSessionHistory(clientId, before, limit, repliesBy) {
      const rows = await getDb().workoutSession.findMany({
        where: {
          clientId,
          deletedAt: null,
          completedAt: before ? { lt: before } : { not: null },
        },
        orderBy: [{ completedAt: "desc" }, { id: "desc" }],
        take: limit,
        select: sessionDetailSelect,
      });
      const ids = rows.map((row) => row.id);
      const notes = await listSessionNotes(getDb(), clientId, ids, repliesBy);
      return rows.map((row) => ({
        ...toSessionDetail(row, notes.get(row.id) ?? []),
        completedAt: row.completedAt!,
      }));
    },

    async getSessionDetail(clientId, sessionId, repliesBy) {
      const row = await getDb().workoutSession.findFirst({
        where: { id: sessionId, clientId },
        select: { ...sessionDetailSelect, deletedAt: true },
      });
      if (!row) return null;
      const notes = (await listSessionNotes(getDb(), clientId, [row.id], repliesBy)).get(row.id);
      if (row.deletedAt !== null && !notes) return null;
      return toSessionDetail(row, notes ?? []);
    },

    async listWorkingSetsBefore(clientId, exerciseIds, before) {
      if (exerciseIds.length === 0) return [];
      // Only what a PR is measured against, as for the workout day: the most reps at each load,
      // and the most within the estimated-1RM range. Bounded by distinct loads, not by sets.
      const db = getDb();
      const where = {
        exerciseId: { in: [...exerciseIds] },
        setType: "working" as const,
        durationSeconds: null,
        exercise: { category: "strength" },
        deletedAt: null,
        session: { clientId, deletedAt: null, completedAt: { lt: before } },
      };
      const best = (reps: Prisma.IntFilter<"LoggedSet">) =>
        db.loggedSet.groupBy({
          by: ["exerciseId", "loadKg"],
          where: { ...where, reps },
          _max: { reps: true },
        });
      const rows = await Promise.all([best({ gt: 0 }), best({ gt: 0, lte: E1RM_MAX_REPS })]);
      return rows.flat().flatMap((row) =>
        row._max.reps === null
          ? []
          : [
              {
                exerciseId: row.exerciseId,
                setType: "working" as const,
                reps: row._max.reps,
                loadKg: Number(row.loadKg),
              },
            ],
      );
    },
  };
}

const macroSelect = { kcal: true, proteinG: true, carbsG: true, fatG: true } as const;

function fromDecimalMacros(row: {
  kcal: number;
  proteinG: Prisma.Decimal;
  carbsG: Prisma.Decimal;
  fatG: Prisma.Decimal;
}): NutritionMacros {
  return {
    kcal: row.kcal,
    proteinG: Number(row.proteinG),
    carbsG: Number(row.carbsG),
    fatG: Number(row.fatG),
  };
}

const syncTimes = (record: { updatedAt: string; deletedAt: string | null }) => ({
  updatedAt: new Date(record.updatedAt),
  deletedAt: record.deletedAt === null ? null : new Date(record.deletedAt),
});

/**
 * Last-write-wins upsert keyed by the client's id, without a read-then-write race: a guarded
 * update applies only when the stored row is the caller's and older; otherwise the row is
 * created, or the outcome is `stale` (the caller's, not newer) or `forbidden` (someone else's).
 */
/** Whether a set was deleted only after its workout was finished. */
export const removedAfterFinish = (
  set: { deletedAt: string | null; updatedAt: string },
  completedAt: Date | string | null | undefined,
): boolean =>
  set.deletedAt !== null && !!completedAt && new Date(set.updatedAt) > new Date(completedAt);

async function lwwUpsert(ops: {
  updateIfOlder: () => Promise<{ count: number }>;
  create: () => Promise<unknown>;
  findOwner: () => Promise<{ clientId: string; updatedAt: Date } | null>;
  clientId: string;
  updatedAt: string;
}): Promise<SyncStatus> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if ((await ops.updateIfOlder()).count > 0) return "applied";
    const existing = await ops.findOwner();
    if (existing) {
      if (existing.clientId !== ops.clientId) return "forbidden";
      // A concurrent write may have landed between the two calls; compare again.
      if (!incomingWins({ updatedAt: existing.updatedAt.toISOString() }, ops.updatedAt)) {
        return "stale";
      }
      continue;
    }
    try {
      await ops.create();
      return "applied";
    } catch (err) {
      // Another request created it meanwhile; decide again against that row.
      if (!isUniqueViolation(err)) throw err;
    }
  }
  return "stale";
}

export function prismaFoodStore(
  getDb: () => PrismaClient,
): Pick<
  Store,
  | "listFoodEntries"
  | "listFavoriteMeals"
  | "syncFoodEntry"
  | "syncFavoriteMeal"
  | "listRecentFood"
  | "listCheckIns"
  | "syncCheckIn"
> {
  return {
    async listRecentFood(clientId, from, to, limit) {
      const rows = await getDb().foodEntry.findMany({
        where: {
          clientId,
          deletedAt: null,
          name: { not: null },
          localDate: { gte: toUtcDate(from), lte: toUtcDate(to) },
        },
        orderBy: [{ localDate: "desc" }, { id: "desc" }],
        take: limit,
        select: { id: true, name: true, localDate: true, createdAt: true, ...macroSelect },
      });
      return rows.map((row) => ({
        name: row.name ?? "",
        localDate: fromUtcDate(row.localDate),
        // When the device logged it (its UUIDv7 id), not when it synced: offline logs sync late.
        loggedAt: new Date(uuidv7Time(row.id) ?? row.createdAt.getTime()).toISOString(),
        ...fromDecimalMacros(row),
      }));
    },

    async listCheckIns(clientId, from, to) {
      const rows = await getDb().nutritionCheckIn.findMany({
        where: {
          clientId,
          deletedAt: null,
          localDate: { gte: toUtcDate(from), lte: toUtcDate(to) },
        },
        select: { id: true, localDate: true, result: true, proteinHit: true, updatedAt: true },
      });
      return latestCheckInPerDate(
        rows.map((row) => ({
          id: row.id,
          localDate: fromUtcDate(row.localDate),
          result: row.result,
          proteinHit: row.proteinHit,
          updatedAt: row.updatedAt.toISOString(),
          deletedAt: null,
        })),
      );
    },

    syncCheckIn(clientId, record) {
      const db = getDb();
      const data = {
        localDate: toUtcDate(record.localDate),
        result: record.result,
        proteinHit: record.proteinHit,
        ...syncTimes(record),
      };
      return lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        updateIfOlder: () =>
          db.nutritionCheckIn.updateMany({
            where: { id: record.id, clientId, updatedAt: { lt: data.updatedAt } },
            data,
          }),
        create: () => db.nutritionCheckIn.create({ data: { id: record.id, clientId, ...data } }),
        findOwner: () =>
          db.nutritionCheckIn.findUnique({
            where: { id: record.id },
            select: { clientId: true, updatedAt: true },
          }),
      });
    },

    async listFoodEntries(clientId, from, to) {
      const rows = await getDb().foodEntry.findMany({
        where: {
          clientId,
          deletedAt: null,
          localDate: { gte: toUtcDate(from), lte: toUtcDate(to) },
        },
        orderBy: [{ localDate: "asc" }, { id: "asc" }],
        select: { id: true, localDate: true, name: true, updatedAt: true, ...macroSelect },
      });
      return rows.map((row) => ({
        id: row.id,
        localDate: fromUtcDate(row.localDate),
        name: row.name,
        ...fromDecimalMacros(row),
        updatedAt: row.updatedAt.toISOString(),
        deletedAt: null,
      }));
    },

    async listFavoriteMeals(clientId) {
      const rows = await getDb().favoriteMeal.findMany({
        where: { clientId, deletedAt: null },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: { id: true, name: true, updatedAt: true, ...macroSelect },
      });
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        ...fromDecimalMacros(row),
        updatedAt: row.updatedAt.toISOString(),
        deletedAt: null,
      }));
    },

    syncFoodEntry(clientId, record) {
      const db = getDb();
      const data = {
        localDate: toUtcDate(record.localDate),
        name: record.name,
        kcal: record.kcal,
        proteinG: roundMacro(record.proteinG),
        carbsG: roundMacro(record.carbsG),
        fatG: roundMacro(record.fatG),
        ...syncTimes(record),
      };
      return lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        updateIfOlder: () =>
          db.foodEntry.updateMany({
            where: { id: record.id, clientId, updatedAt: { lt: data.updatedAt } },
            data,
          }),
        create: () => db.foodEntry.create({ data: { id: record.id, clientId, ...data } }),
        findOwner: () =>
          db.foodEntry.findUnique({
            where: { id: record.id },
            select: { clientId: true, updatedAt: true },
          }),
      });
    },

    syncFavoriteMeal(clientId, record) {
      const db = getDb();
      const data = {
        name: record.name,
        kcal: record.kcal,
        proteinG: roundMacro(record.proteinG),
        carbsG: roundMacro(record.carbsG),
        fatG: roundMacro(record.fatG),
        ...syncTimes(record),
      };
      return lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        updateIfOlder: () =>
          db.favoriteMeal.updateMany({
            where: { id: record.id, clientId, updatedAt: { lt: data.updatedAt } },
            data,
          }),
        create: () => db.favoriteMeal.create({ data: { id: record.id, clientId, ...data } }),
        findOwner: () =>
          db.favoriteMeal.findUnique({
            where: { id: record.id },
            select: { clientId: true, updatedAt: true },
          }),
      });
    },
  };
}

/** Two gym names count as the same regardless of letter case. */
export function sameGymName(a: string, b: string): boolean {
  return a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;
}

export function prismaAvailabilityStore(
  getDb: () => PrismaClient,
): Pick<
  Store,
  | "listExerciseAvailability"
  | "syncExerciseAvailability"
  | "listGymIds"
  | "createGym"
  | "renameGym"
  | "deleteGym"
> {
  return {
    async listExerciseAvailability(clientId) {
      const db = getDb();
      const [planned, logged, rows, gyms] = await Promise.all([
        db.planExercise.findMany({
          // Plans assigned to the client (their copies, and older direct assignments).
          where: {
            planDay: {
              plan: { OR: [{ forClientId: clientId }, { assignments: { some: { clientId } } }] },
            },
          },
          select: { exerciseId: true },
          distinct: ["exerciseId"],
        }),
        db.loggedSet.findMany({
          where: { deletedAt: null, session: { clientId, deletedAt: null } },
          select: { exerciseId: true },
          distinct: ["exerciseId"],
        }),
        db.exerciseAvailability.findMany({
          where: { clientId },
          select: { exerciseId: true, gymIds: true, notGymIds: true, updatedAt: true },
        }),
        db.gym.findMany({
          where: { userId: clientId },
          select: { id: true, name: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        }),
      ]);
      const known = new Set(gyms.map((gym) => gym.id));
      const ids = new Set([
        ...planned.map((row) => row.exerciseId),
        ...logged.map((row) => row.exerciseId),
        // Cleared ones too, so every device learns of the clear.
        ...rows.map((row) => row.exerciseId),
      ]);
      const exercises = await db.exercise.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, name: true, primaryMuscles: true },
      });
      const byExercise = new Map(rows.map((row) => [row.exerciseId, row]));
      return {
        gyms,
        exercises: exercises
          .map((exercise) => {
            const row = byExercise.get(exercise.id);
            const sets = row ? cleanGymSets(row, known) : { gymIds: [], notGymIds: [] };
            return {
              exerciseId: exercise.id,
              name: exercise.name,
              primaryMuscles: exercise.primaryMuscles,
              gymIds: sets.gymIds,
              notGymIds: sets.notGymIds,
              updatedAt: row ? row.updatedAt.toISOString() : null,
            };
          })
          .toSorted(
            (a, b) => a.name.localeCompare(b.name) || a.exerciseId.localeCompare(b.exerciseId),
          ),
      };
    },

    async listGymIds(userId) {
      const gyms = await getDb().gym.findMany({ where: { userId }, select: { id: true } });
      return new Set(gyms.map((gym) => gym.id));
    },

    async syncExerciseAvailability(clientId, record, knownGymIds) {
      const db = getDb();
      const exercise = await db.exercise.findUnique({
        where: { id: record.exerciseId },
        select: { ownerCoachId: true },
      });
      if (!exercise) return "forbidden";
      // Library exercises, the client's own, and their coaches' (past or present) custom ones.
      if (exercise.ownerCoachId !== null && exercise.ownerCoachId !== clientId) {
        const link = await db.coachClient.findFirst({
          where: { coachId: exercise.ownerCoachId, clientId, status: { in: ["active", "ended"] } },
          select: { id: true },
        });
        if (!link) return "forbidden";
      }
      const sets = cleanGymSets(record, knownGymIds);
      const key = { clientId, exerciseId: record.exerciseId };
      const data = { ...sets, updatedAt: new Date(record.updatedAt) };
      return lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        updateIfOlder: () =>
          db.exerciseAvailability.updateMany({
            where: { ...key, updatedAt: { lt: data.updatedAt } },
            data,
          }),
        create: () => db.exerciseAvailability.create({ data: { ...key, ...data } }),
        findOwner: () =>
          db.exerciseAvailability.findUnique({
            where: { clientId_exerciseId: key },
            select: { clientId: true, updatedAt: true },
          }),
      });
    },

    async createGym(userId, name, max) {
      const db = getDb();
      // Two adds at once may pass max or the name check by one; gyms are the person's own list,
      // so limits that hold approximately are enough (as meal picks).
      const gyms = await db.gym.findMany({ where: { userId }, select: { name: true } });
      if (gyms.length >= max) return "full";
      if (gyms.some((gym) => sameGymName(gym.name, name))) return "duplicate";
      return db.gym.create({ data: { userId, name }, select: { id: true, name: true } });
    },

    async renameGym(userId, gymId, name) {
      const db = getDb();
      const gyms = await db.gym.findMany({ where: { userId }, select: { id: true, name: true } });
      if (!gyms.some((gym) => gym.id === gymId)) return "notFound";
      if (gyms.some((gym) => gym.id !== gymId && sameGymName(gym.name, name))) return "duplicate";
      return db.gym.update({
        where: { id: gymId },
        data: { name },
        select: { id: true, name: true },
      });
    },

    async deleteGym(userId, gymId) {
      // Exercises keep its id until next written; reads skip ids of gyms that are gone.
      const { count } = await getDb().gym.deleteMany({ where: { id: gymId, userId } });
      return count > 0;
    },
  };
}

const toNumber = (value: Prisma.Decimal | null) => (value === null ? null : Number(value));

export function prismaWorkoutStore(
  getDb: () => PrismaClient,
): Pick<
  Store,
  | "getWorkoutDay"
  | "listOpenWorkouts"
  | "syncWorkoutSession"
  | "syncLoggedSet"
  | "syncNote"
  | "acknowledgePainFlag"
  | "replyToNote"
  | "removeReply"
  | "listUnseenReplies"
  | "markReplySeen"
  | "listOpenPainFlags"
> {
  return {
    async getWorkoutDay(clientId, dayId) {
      const db = getDb();
      const day = await db.planDay.findFirst({
        where: {
          id: dayId,
          plan: { assignments: { some: { clientId, endedAt: null, queued: false } } },
        },
        select: {
          id: true,
          title: true,
          description: true,
          plan: {
            select: {
              assignments: {
                where: { clientId, endedAt: null, queued: false },
                select: { id: true },
              },
            },
          },
          exercises: {
            orderBy: { position: "asc" },
            select: {
              position: true,
              supersetGroup: true,
              restSeconds: true,
              trackingMode: true,
              section: true,
              activeRest: true,
              cues: true,
              exercise: {
                select: {
                  id: true,
                  name: true,
                  category: true,
                  equipment: true,
                  imagePath: true,
                  videoUrl: true,
                  animationClip: true,
                  primaryMuscles: true,
                  secondaryMuscles: true,
                  defaultCues: true,
                },
              },
              sets: {
                orderBy: { position: "asc" },
                select: {
                  position: true,
                  setType: true,
                  repMin: true,
                  repMax: true,
                  targetLoadKg: true,
                  targetRir: true,
                  targetDurationSeconds: true,
                },
              },
            },
          },
        },
      });
      const assignment = day?.plan.assignments[0];
      if (!day || !assignment) return null;

      // Last time: for each exercise, the most recent finished session that logged it, and its
      // sets. A session in progress (this one) never counts.
      const exerciseIds = [...new Set(day.exercises.map((pe) => pe.exercise.id))];
      const logged = {
        deletedAt: null,
        session: { clientId, deletedAt: null, completedAt: { not: null } },
      };
      // Swap candidates: library exercises and the client's own (solo), sharing a muscle with the
      // day. Fetched alongside last time's sets.
      const poolQuery = db.exercise.findMany({
        where: {
          OR: [{ ownerCoachId: null, retiredAt: null }, { ownerCoachId: clientId }],
          primaryMuscles: {
            hasSome: [...new Set(day.exercises.flatMap((pe) => pe.exercise.primaryMuscles))],
          },
        },
        select: {
          id: true,
          name: true,
          category: true,
          equipment: true,
          primaryMuscles: true,
          imagePath: true,
          videoUrl: true,
          animationClip: true,
          defaultCues: true,
        },
      });
      const previousQuery = Promise.all(
        exerciseIds.map(async (exerciseId) => {
          const latest = await db.loggedSet.findFirst({
            where: { exerciseId, ...logged },
            orderBy: { completedAt: "desc" },
            select: { sessionId: true },
          });
          if (!latest) return [];
          return db.loggedSet.findMany({
            where: { exerciseId, sessionId: latest.sessionId, ...logged },
            select: {
              exerciseId: true,
              sessionId: true,
              position: true,
              setType: true,
              reps: true,
              loadKg: true,
              durationSeconds: true,
              exercisePosition: true,
              prescribedLoadKg: true,
              prescribedRepMin: true,
              prescribedRepMax: true,
              swappedFromExerciseId: true,
              completedAt: true,
            },
          });
        }),
      ).then(async (groups) => {
        const sets = groups.flat();
        // Pain that time holds back a heavier suggestion. Only where it was, never its text.
        const flags = await db.note.findMany({
          where: {
            authorId: clientId,
            kind: "pain",
            subject: { in: [...CLIENT_NOTE_SUBJECTS] },
            subjectId: { in: [...new Set(sets.map((set) => set.sessionId))] },
            deletedAt: null,
          },
          select: { subjectId: true, subjectPosition: true },
        });
        return sets.map(({ exercisePosition, ...set }) => ({
          ...set,
          pain: flags.some(
            ({ subjectId, subjectPosition }) =>
              subjectId === set.sessionId &&
              (subjectPosition === null || subjectPosition === exercisePosition),
          ),
        }));
      });

      // For PRs (PRD §11): the client's best working sets of the day's exercises and of the swap
      // candidates, from finished sessions. Only what a PR can be measured against is sent: the
      // most reps at each load, and the most within the estimated-1RM range.
      const alternativesQuery = poolQuery.then((pool) =>
        day.exercises.map((pe) =>
          swapSuggestions(pe.exercise, pool).map(({ category: _category, ...option }) => option),
        ),
      );
      const recordsQuery = alternativesQuery.then((alternatives) => {
        const ids = [...new Set([...exerciseIds, ...alternatives.flat().map((a) => a.id)])];
        const where = {
          exerciseId: { in: ids },
          setType: "working" as const,
          durationSeconds: null,
          exercise: { category: "strength" },
          ...logged,
        };
        const best = (reps: Prisma.IntFilter<"LoggedSet">) =>
          db.loggedSet.groupBy({
            by: ["exerciseId", "loadKg"],
            where: { ...where, reps },
            _max: { reps: true },
          });
        return Promise.all([best({ gt: 0 }), best({ gt: 0, lte: E1RM_MAX_REPS })]);
      });

      // Awaited together, so no rejection is left unhandled.
      const [previous, alternatives, records] = await Promise.all([
        previousQuery,
        alternativesQuery,
        recordsQuery,
      ]);
      const recordSets = new Map<string, { exerciseId: string; loadKg: number; reps: number }>();
      for (const row of records.flat()) {
        const reps = row._max.reps;
        if (reps === null) continue;
        const loadKg = Number(row.loadKg);
        recordSets.set(`${row.exerciseId}:${loadKg}:${reps}`, {
          exerciseId: row.exerciseId,
          loadKg,
          reps,
        });
      }

      return {
        assignmentId: assignment.id,
        dayId: day.id,
        title: day.title,
        description: day.description,
        exercises: day.exercises.map((pe, index) => ({
          position: pe.position,
          exerciseId: pe.exercise.id,
          name: pe.exercise.name,
          category: pe.exercise.category,
          equipment: pe.exercise.equipment,
          trackingMode: pe.trackingMode && isTrackingMode(pe.trackingMode) ? pe.trackingMode : null,
          section: isWorkoutSection(pe.section) ? pe.section : null,
          activeRest: pe.activeRest,
          imagePath: pe.exercise.imagePath,
          videoUrl: pe.exercise.videoUrl,
          animationClip: pe.exercise.animationClip,
          primaryMuscles: pe.exercise.primaryMuscles,
          secondaryMuscles: pe.exercise.secondaryMuscles,
          cues: pe.cues.length > 0 ? pe.cues : pe.exercise.defaultCues,
          restSeconds: pe.restSeconds,
          supersetGroup: pe.supersetGroup,
          alternatives: alternatives[index]!,
          sets: pe.sets.map((set) => ({ ...set, targetLoadKg: toNumber(set.targetLoadKg) })),
        })),
        previousSets: previous.map((set) => ({
          ...set,
          loadKg: Number(set.loadKg),
          prescribedLoadKg: toNumber(set.prescribedLoadKg),
          completedAt: set.completedAt.toISOString(),
        })),
        recordSets: [...recordSets.values()],
      };
    },

    async listOpenWorkouts(clientId, since, known) {
      const db = getDb();
      const include = { sets: { omit: { createdAt: true }, orderBy: { id: "asc" } } } as const;
      const [open, mine] = await Promise.all([
        db.workoutSession.findFirst({
          where: { clientId, completedAt: null, deletedAt: null, startedAt: { gte: since } },
          orderBy: { startedAt: "desc" },
          include,
        }),
        known ? db.workoutSession.findFirst({ where: { id: known, clientId }, include }) : null,
      ]);
      return [mine, open?.id === mine?.id ? null : open].flatMap((row) =>
        row
          ? {
              session: {
                id: row.id,
                localDate: row.localDate.toISOString().slice(0, 10),
                assignmentId: row.assignmentId,
                planDayId: row.planDayId,
                planDayTitle: row.planDayTitle,
                scheduledWorkoutId: row.scheduledWorkoutId,
                startedAt: row.startedAt.toISOString(),
                completedAt: row.completedAt?.toISOString() ?? null,
                readinessEnergy: row.readinessEnergy,
                readinessSoreness: row.readinessSoreness,
                updatedAt: row.updatedAt.toISOString(),
                deletedAt: row.deletedAt?.toISOString() ?? null,
              },
              sets: row.sets.map((set) => ({
                ...set,
                loadKg: Number(set.loadKg),
                prescribedLoadKg: toNumber(set.prescribedLoadKg),
                completedAt: set.completedAt.toISOString(),
                updatedAt: set.updatedAt.toISOString(),
                deletedAt: set.deletedAt?.toISOString() ?? null,
              })),
            }
          : [],
      );
    },

    async syncWorkoutSession(clientId, record) {
      const db = getDb();
      // Keep links only to the client's own assignment and to a day of its plan.
      const assignment = record.assignmentId
        ? await db.assignment.findFirst({
            where: { id: record.assignmentId, clientId },
            select: { id: true, planId: true },
          })
        : null;
      const planDay =
        assignment && record.planDayId
          ? await db.planDay.findFirst({
              where: { id: record.planDayId, planId: assignment.planId },
              select: { id: true },
            })
          : null;
      // And only to a scheduled workout of that assignment (PRD §8.3). Undefined from older
      // builds: the stored link stays.
      const scheduled =
        assignment && record.scheduledWorkoutId
          ? await db.scheduledWorkout.findFirst({
              where: { id: record.scheduledWorkoutId, assignmentId: assignment.id },
              select: { id: true },
            })
          : null;
      const data = {
        localDate: toUtcDate(record.localDate),
        assignmentId: assignment?.id ?? null,
        planDayId: planDay?.id ?? null,
        ...(record.scheduledWorkoutId !== undefined && {
          scheduledWorkoutId: scheduled?.id ?? null,
        }),
        planDayTitle: record.planDayTitle,
        startedAt: new Date(record.startedAt),
        completedAt: record.completedAt === null ? null : new Date(record.completedAt),
        // Null from a device that never heard of the answer given on another one: it stays.
        ...definedFields({
          readinessEnergy: record.readinessEnergy ?? undefined,
          readinessSoreness: record.readinessSoreness ?? undefined,
        }),
        ...syncTimes(record),
      };
      const outcome = await lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        // A finished workout is final: a device that still shows it open can't cancel or reopen it.
        // Nor can it reopen one cancelled on another device; finishing it there still counts.
        updateIfOlder: () =>
          db.workoutSession.updateMany({
            where: {
              id: record.id,
              clientId,
              ...((data.completedAt === null || data.deletedAt !== null) && { completedAt: null }),
              ...(data.completedAt === null && data.deletedAt === null && { deletedAt: null }),
              updatedAt: { lt: data.updatedAt },
            },
            data,
          }),
        create: () => db.workoutSession.create({ data: { id: record.id, clientId, ...data } }),
        findOwner: () =>
          db.workoutSession.findUnique({
            where: { id: record.id },
            select: { clientId: true, updatedAt: true },
          }),
      });
      if (outcome === "applied" && record.completedAt !== null) {
        // The first time the server stores the completion, for the coach's inbox.
        await db.workoutSession.updateMany({
          where: { id: record.id, clientId, completedAt: { not: null }, completedReceivedAt: null },
          data: { completedReceivedAt: new Date() },
        });
      }
      // Reconcile the linked scheduled workout's date from current DB state inside a transaction:
      // - Active session exists -> move `localDate` to the earliest active session's date and
      //   remember `originalLocalDate` if not already saved.
      // - No active session remains (all cancelled) -> restore `originalLocalDate` and clear it.
      if (outcome === "applied") {
        const scheduledId =
          scheduled?.id ??
          (record.scheduledWorkoutId === undefined
            ? ((
                await db.workoutSession.findUnique({
                  where: { id: record.id },
                  select: { scheduledWorkoutId: true },
                })
              )?.scheduledWorkoutId ?? null)
            : null);
        if (scheduledId) {
          await db.$transaction(async (tx) => {
            const current = await tx.scheduledWorkout.findFirst({
              where: { id: scheduledId, assignment: { clientId } },
              select: { id: true, localDate: true, originalLocalDate: true },
            });
            if (!current) return;
            const earliest = await tx.workoutSession.findFirst({
              where: { scheduledWorkoutId: current.id, deletedAt: null },
              orderBy: [{ startedAt: "asc" }, { id: "asc" }],
              select: { localDate: true },
            });
            if (earliest) {
              if (current.localDate.getTime() !== earliest.localDate.getTime()) {
                await tx.scheduledWorkout.updateMany({
                  where: { id: current.id },
                  data: {
                    localDate: earliest.localDate,
                    ...(current.originalLocalDate === null && {
                      originalLocalDate: current.localDate,
                    }),
                  },
                });
              }
            } else if (current.originalLocalDate !== null) {
              await tx.scheduledWorkout.updateMany({
                where: { id: current.id },
                data: { localDate: current.originalLocalDate, originalLocalDate: null },
              });
            }
          });
        }
      }
      return outcome;
    },

    async syncLoggedSet(clientId, record) {
      const db = getDb();
      const exerciseIds = [
        ...new Set([record.exerciseId, record.swappedFromExerciseId ?? record.exerciseId]),
      ];
      const [session, visible] = await Promise.all([
        db.workoutSession.findUnique({
          where: { id: record.sessionId },
          select: { clientId: true, completedAt: true },
        }),
        // The performed exercise and, after a swap, the plan's one. Each must be a library
        // exercise, the client's own, or from a plan the client has been assigned: never another
        // coach's private exercise the client was never given. Retired ones count, so sets logged
        // offline before the coach deleted their account still save.
        db.exercise.count({
          where: {
            id: { in: exerciseIds },
            OR: [
              { ownerCoachId: null },
              { ownerCoachId: clientId },
              {
                planExercises: {
                  some: { planDay: { plan: { assignments: { some: { clientId } } } } },
                },
              },
            ],
          },
        }),
      ]);
      if (!session) return "retry";
      if (session.clientId !== clientId || visible !== exerciseIds.length) return "forbidden";
      // Nor can such a device remove a finished workout's sets, except one logged twice.
      if (removedAfterFinish(record, session.completedAt)) {
        const twins = await db.loggedSet.count({
          where: {
            id: { not: record.id },
            sessionId: record.sessionId,
            exercisePosition: record.exercisePosition,
            position: record.position,
            deletedAt: null,
          },
        });
        if (twins === 0) return "stale";
      }
      const data = {
        exerciseId: record.exerciseId,
        exercisePosition: record.exercisePosition,
        position: record.position,
        setType: record.setType,
        reps: record.reps,
        loadKg: record.loadKg,
        durationSeconds: record.durationSeconds ?? null,
        prescribedRepMin: record.prescribedRepMin,
        prescribedRepMax: record.prescribedRepMax,
        prescribedLoadKg: record.prescribedLoadKg,
        prescribedRir: record.prescribedRir,
        prescribedDurationSeconds: record.prescribedDurationSeconds ?? null,
        swappedFromExerciseId: record.swappedFromExerciseId,
        completedAt: new Date(record.completedAt),
        ...syncTimes(record),
      };
      return lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        // A set never moves to another session: the update matches its stored session.
        updateIfOlder: () =>
          db.loggedSet.updateMany({
            where: {
              id: record.id,
              sessionId: record.sessionId,
              session: { clientId },
              updatedAt: { lt: data.updatedAt },
            },
            data,
          }),
        create: () =>
          db.loggedSet.create({ data: { id: record.id, sessionId: record.sessionId, ...data } }),
        findOwner: async () => {
          const row = await db.loggedSet.findUnique({
            where: { id: record.id },
            select: { sessionId: true, updatedAt: true, session: { select: { clientId: true } } },
          });
          if (!row) return null;
          // Someone else's set, or this id under another session: either way not this update.
          const mine = row.session.clientId === clientId && row.sessionId === record.sessionId;
          return { clientId: mine ? clientId : "", updatedAt: row.updatedAt };
        },
      });
    },

    async syncNote(clientId, record) {
      const db = getDb();
      const session = await db.workoutSession.findUnique({
        where: { id: record.subjectId },
        select: { clientId: true },
      });
      if (!session) return "retry";
      if (session.clientId !== clientId) return "forbidden";
      // Never acknowledgedAt: that is the coach's.
      const data = {
        subject: record.subject,
        subjectPosition: record.subjectPosition,
        subjectName: record.subjectName || null,
        kind: record.noteKind,
        body: record.body,
        ...syncTimes(record),
      };
      return lwwUpsert({
        clientId,
        updatedAt: record.updatedAt,
        // A note never moves to another session or author: the update matches both.
        updateIfOlder: () =>
          db.note.updateMany({
            where: {
              id: record.id,
              authorId: clientId,
              subjectId: record.subjectId,
              updatedAt: { lt: data.updatedAt },
            },
            data,
          }),
        create: () =>
          db.note.create({
            data: { id: record.id, authorId: clientId, subjectId: record.subjectId, ...data },
          }),
        findOwner: async () => {
          const row = await db.note.findUnique({
            where: { id: record.id },
            select: { authorId: true, subjectId: true, updatedAt: true },
          });
          if (!row) return null;
          const mine = row.authorId === clientId && row.subjectId === record.subjectId;
          return { clientId: mine ? clientId : "", updatedAt: row.updatedAt };
        },
      });
    },

    async acknowledgePainFlag(clientId, noteId, now) {
      const db = getDb();
      const where = {
        id: noteId,
        authorId: clientId,
        kind: "pain" as const,
        subject: { in: [...CLIENT_NOTE_SUBJECTS] },
        deletedAt: null,
      };
      // Only the first acknowledgement sets the time.
      await db.note.updateMany({
        where: { ...where, acknowledgedAt: null },
        data: { acknowledgedAt: now },
      });
      const row = await db.note.findFirst({ where, select: { acknowledgedAt: true } });
      return row?.acknowledgedAt ?? null;
    },

    async replyToNote(coachId, clientId, noteId, body, now) {
      const save = () =>
        getDb().$transaction(async (tx) => {
          const key = { noteId_authorId: { noteId, authorId: coachId } };
          const note = await tx.note.findFirst({
            where: { ...clientNoteWhere, id: noteId, authorId: clientId },
            select: { kind: true, acknowledgedAt: true },
          });
          if (!note) return null;
          const last = await tx.noteReply.findUnique({
            where: key,
            select: { createdAt: true },
          });
          const reply = await tx.noteReply.upsert({
            where: key,
            create: { noteId, authorId: coachId, body, createdAt: now },
            // A changed reply is news again, under a new id: putting the old one away can't hide it.
            update: { id: uuidv7(), body, createdAt: now, seenAt: null },
            select: replySelect,
          });
          const acknowledges =
            note.kind === "pain" &&
            (note.acknowledgedAt === null || isAcknowledgedBy(last, note.acknowledgedAt));
          if (!acknowledges) {
            return { reply: toReplyRecord(reply), acknowledgedAt: note.acknowledgedAt };
          }
          await tx.note.update({ where: { id: noteId }, data: { acknowledgedAt: now } });
          return { reply: toReplyRecord(reply), acknowledgedAt: now };
        });
      // Two first replies at once: the second one replaces the first.
      return save().catch((err: unknown) => {
        if (isUniqueViolation(err)) return save();
        throw err;
      });
    },

    async removeReply(coachId, clientId, noteId) {
      return getDb().$transaction(async (tx) => {
        const note = await tx.note.findFirst({
          where: { ...clientNoteWhere, id: noteId, authorId: clientId },
          select: {
            acknowledgedAt: true,
            replies: { where: { authorId: coachId }, select: { id: true, createdAt: true } },
          },
        });
        const reply = note?.replies[0];
        if (!note || !reply) return note?.acknowledgedAt ?? null;
        await tx.noteReply.deleteMany({ where: { id: reply.id } });
        if (!isAcknowledgedBy(reply, note.acknowledgedAt)) return note.acknowledgedAt;
        await tx.note.update({ where: { id: noteId }, data: { acknowledgedAt: null } });
        return null;
      });
    },

    async listUnseenReplies(clientId, since) {
      const db = getDb();
      const rows = await db.noteReply.findMany({
        where: {
          seenAt: null,
          createdAt: { gte: since },
          note: { ...clientNoteWhere, authorId: clientId },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          ...replySelect,
          note: {
            select: { kind: true, body: true, subject: true, subjectId: true, subjectName: true },
          },
        },
      });
      if (rows.length === 0) return [];
      const sessions = await db.workoutSession.findMany({
        where: { id: { in: [...new Set(rows.map((row) => row.note.subjectId))] }, clientId },
        select: { id: true, localDate: true, planDayTitle: true },
      });
      return rows.flatMap(({ note, ...row }) => {
        const session = sessions.find(({ id }) => id === note.subjectId);
        if (!session) return [];
        return [
          {
            ...toReplyRecord(row),
            note: {
              kind: note.kind as WorkoutNoteKind,
              body: note.body,
              subjectName: note.subjectName,
              wholeWorkout: note.subject === "session",
            },
            session: {
              id: session.id,
              localDate: fromUtcDate(session.localDate),
              title: session.planDayTitle,
            },
          },
        ];
      });
    },

    async markReplySeen(clientId, replyId, now) {
      const db = getDb();
      const where = { id: replyId, note: { authorId: clientId } };
      await db.noteReply.updateMany({ where: { ...where, seenAt: null }, data: { seenAt: now } });
      return (await db.noteReply.count({ where })) > 0;
    },

    async listOpenPainFlags(clientId) {
      const db = getDb();
      const flags = await db.note.findMany({
        where: { ...openPainFlagWhere, authorId: clientId },
        orderBy: { id: "asc" },
        select: {
          id: true,
          body: true,
          createdAt: true,
          subject: true,
          subjectName: true,
          subjectId: true,
        },
      });
      if (flags.length === 0) return [];
      const sessions = await db.workoutSession.findMany({
        where: { id: { in: [...new Set(flags.map((flag) => flag.subjectId))] }, clientId },
        select: { id: true, localDate: true, planDayTitle: true },
      });
      const byId = new Map(sessions.map((row) => [row.id, row]));
      return flags.flatMap(({ subjectId, subject, ...flag }) => {
        const session = byId.get(subjectId);
        if (!session) return [];
        return [
          {
            ...flag,
            wholeWorkout: subject === "session",
            localDate: fromUtcDate(session.localDate),
            sessionTitle: session.planDayTitle,
          },
        ];
      });
    },
  };
}
