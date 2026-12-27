// Test helpers: a local signing key standing in for Supabase's, and an in-memory store.
import {
  addDays,
  blockCalendar,
  type DayType,
  E1RM_MAX_REPS,
  cleanGymSets,
  type ExerciseAvailabilityRecord,
  type FavoriteMealRecord,
  type FoodEntryRecord,
  incomingWins,
  isBlockOver,
  type IsoWeekday,
  type LoggedSetRecord,
  MAX_QUEUED_BLOCKS,
  nextBlockStart,
  type NutritionMacros,
  type NutritionCheckInRecord,
  type NutritionLevel,
  DEFAULT_NUTRITION_LEVEL,
  latestCheckInPerDate,
  uuidv7Time,
  resolveNutritionDay,
  resolveTrainingWith,
  roundGrams,
  type ScheduleMode,
  type CoachPlan,
  swapSuggestions,
  CLIENT_NOTE_SUBJECTS,
  targetChangeDate,
  targetForWeek,
  uuidv7,
  type WeeklyTargetChangeRecord,
  type WorkoutNoteRecord,
  type WorkoutSessionRecord,
  weeksToEndThisWeek,
  lengthKeepsEnd,
  remainingLength,
} from "@formfuel/shared";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { createTokenVerifier } from "./auth/verify-token";
import {
  clientMove,
  movedFrom,
  definedFields,
  endedOnFor,
  KEEP_DONE_DAYS,
  MAX_CALENDAR_DAYS,
  MAX_LIBRARY_PLAN_DAYS,
  type ExerciseListRecord,
  type ExerciseRecord,
  type InboxEventRecord,
  mergeInbox,
  type NutritionTargetRecord,
  type MealPickRecord,
  type CoachProfileRecord,
  type PlanDetailRecord,
  type ScheduledWorkoutInput,
  type ScheduledWorkoutRecord,
  isAcknowledgedBy,
  removedAfterFinish,
  sameGymName,
  sortAssignees,
  sortProgram,
  type Store,
  summarizePlanDays,
  type SyncStatus,
  type UserRecord,
  type NoteReplyRecord,
  type SessionDetailRecord,
} from "./store";

export interface StoredInvite {
  id: string;
  tokenHash: string;
  coachId: string;
  clientName: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedByUserId: string | null;
}

export const SUPABASE_URL = "https://project.supabase.test";
const ISSUER = `${SUPABASE_URL}/auth/v1`;

export async function testKeys() {
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "ES256" };
  const verifyToken = createTokenVerifier({
    supabaseUrl: SUPABASE_URL,
    keys: createLocalJWKSet({ keys: [jwk] }),
  });

  /** Signs an access token shaped like Supabase's. Override claims to make bad ones. */
  function sign(sub: string, claims: Record<string, unknown> = {}, expiresIn = "1h") {
    return new SignJWT({ role: "authenticated", aal: "aal1", ...claims })
      .setProtectedHeader({ alg: "ES256", kid: "test-key" })
      .setSubject(sub)
      .setIssuer(ISSUER)
      .setAudience("authenticated")
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(privateKey);
  }

  return { verifyToken, sign, privateKey };
}

export interface Link {
  coachId: string;
  clientId: string;
  status: "invited" | "active" | "ended";
  createdAt?: Date;
  endedAt?: Date | null;
}

export interface MemoryExercise extends Omit<ExerciseRecord, "category"> {
  category?: string;
  ownerCoachId: string | null;
  /** Kept only for other people's history, out of every library (account deletion). */
  retiredAt?: Date | null;
}

interface StoredPlan {
  ownerId: string;
  isTemplate?: boolean;
  /** A client's copy (PRD §8.5): kept out of the library. */
  forClientId?: string | null;
  sourcePlanId?: string | null;
  detail: PlanDetailRecord;
}

export interface MemorySession {
  /** Set for sessions that arrived through sync. */
  id?: string;
  record?: WorkoutSessionRecord;
  clientId: string;
  localDate: string;
  deletedAt?: string | null | undefined;
  assignmentId?: string | null;
  planDayId?: string | null;
  scheduledWorkoutId?: string | null;
  completedAt?: string | null;
  /** When the server stored the completion; tests may leave it out, as migrated rows read completedAt. */
  completedReceivedAt?: string | null;
}

export interface MemoryAssignment {
  id: string;
  planId: string;
  clientId: string;
  scheduleMode?: ScheduleMode;
  startedAt: Date;
  endedAt: Date | null;
  queued?: boolean;
  position?: number;
  startsOn?: string | null;
  endedOn?: string | null;
  lengthWeeks?: number | null;
  lengthSessions?: number | null;
  weekdays?: IsoWeekday[];
}

/** The client's current block (PRD §8.5): not ended and not queued. */
const isCurrent = (a: MemoryAssignment) => a.endedAt === null && !a.queued;

export interface MemoryScheduled {
  id: string;
  assignmentId: string;
  planDayId: string;
  dayTitle: string;
  localDate: string;
  originalLocalDate?: string | null;
  clientMovedAt?: Date | null;
  clientMovedFrom?: string | null;
  /** When it was added; tests set it to put it in the inbox (the database always has one). */
  createdAt?: Date;
}

/** The same last-write-wins rule as the Prisma store. */
function lww<T extends { updatedAt: string; proteinG: number; carbsG: number; fatG: number }>(
  table: Map<string, T & { clientId: string }>,
  clientId: string,
  record: T & { id: string },
): SyncStatus {
  const existing = table.get(record.id);
  if (existing && existing.clientId !== clientId) return "forbidden";
  if (!incomingWins(existing ?? null, record.updatedAt)) return "stale";
  table.set(record.id, {
    ...record,
    proteinG: roundGrams(record.proteinG),
    carbsG: roundGrams(record.carbsG),
    fatG: roundGrams(record.fatG),
    updatedAt: new Date(record.updatedAt).toISOString(),
    clientId,
  });
  return "applied";
}
const strip = <T extends { clientId: string }>({ clientId: _c, ...rest }: T) => rest;

const removeWhere = <T>(list: T[], gone: (row: T) => boolean) => {
  for (let i = list.length - 1; i >= 0; i--) if (gone(list[i]!)) list.splice(i, 1);
};
const removeRows = <T>(table: Map<string, T>, gone: (row: T, key: string) => boolean) => {
  for (const [key, row] of table) if (gone(row, key)) table.delete(key);
};

export function memoryStore(
  links: Link[] = [],
  initialExercises: MemoryExercise[] = [],
  initialSessions: MemorySession[] = [],
) {
  // Tests may leave out selfCoached; reads fill in the default like the database does.
  const users = new Map<
    string,
    Omit<UserRecord, "selfCoached" | "trainingDaysPerWeek"> & {
      selfCoached?: boolean;
      trainingDaysPerWeek?: number | null;
    }
  >();
  const readUser = (id: string): UserRecord | undefined => {
    const user = users.get(id);
    return user && { selfCoached: false, trainingDaysPerWeek: null, ...user };
  };
  const userName = (id: string) => readUser(id)?.displayName ?? "";
  /** Each client's pick of whose plan they train with (User.trainingWithId). */
  const trainingWithIds = new Map<string, string>();
  const exercises = new Map<string, MemoryExercise>(initialExercises.map((e) => [e.id, e]));
  const plans = new Map<string, StoredPlan>();
  const sessions: MemorySession[] = [...initialSessions];
  const nutritionTargets = new Map<string, NutritionTargetRecord[]>();
  const coachPlans = new Map<string, CoachPlan>();
  const coachProfiles = new Map<string, CoachProfileRecord>();
  const assignments: MemoryAssignment[] = [];
  const scheduled: MemoryScheduled[] = [];
  /** A scheduled workout as the Prisma store reads it: a deleted day reads as null (PRD §8.3). */
  const readScheduled = (row: MemoryScheduled): ScheduledWorkoutRecord => {
    const assignment = assignments.find((a) => a.id === row.assignmentId);
    const day = plans
      .get(assignment?.planId ?? "")
      ?.detail.days.find((d) => d.id === row.planDayId);
    const active = sessions
      .filter((x) => x.scheduledWorkoutId === row.id && !x.deletedAt)
      .toSorted((a, b) =>
        (a.record?.startedAt ?? a.localDate).localeCompare(b.record?.startedAt ?? b.localDate),
      );
    const started = active[0];
    const done = active
      .filter((x) => x.completedAt)
      .toSorted((a, b) => a.completedAt!.localeCompare(b.completedAt!))[0];
    return {
      id: row.id,
      assignmentId: row.assignmentId,
      planDayId: day ? day.id : null,
      title: day?.title ?? row.dayTitle,
      localDate: row.localDate,
      startedDate: started ? started.localDate : null,
      doneDate: done ? done.localDate : null,
      movedFrom: movedFrom(row.clientMovedFrom ?? null, row.localDate),
      plannedOn: row.clientMovedFrom ?? row.originalLocalDate ?? row.localDate,
    };
  };
  const scheduledOf = (clientId: string, assignmentId: string | null) =>
    scheduled.filter((row) =>
      assignments.some(
        (a) =>
          a.id === row.assignmentId &&
          a.clientId === clientId &&
          (assignmentId === null || a.id === assignmentId),
      ),
    );
  /** As clearFutureSchedule: removes the assignment's unstarted workouts dated on or after `from`. */
  const clearFuture = (assignmentId: string, from: string): ScheduledWorkoutInput[] => {
    const removed: ScheduledWorkoutInput[] = [];
    for (let i = scheduled.length - 1; i >= 0; i--) {
      const row = scheduled[i]!;
      if (row.assignmentId !== assignmentId || row.localDate < from) continue;
      const read = readScheduled(row);
      if (read.startedDate !== null) continue;
      for (const x of sessions) if (x.scheduledWorkoutId === row.id) x.scheduledWorkoutId = null;
      scheduled.splice(i, 1);
      if (read.planDayId !== null) {
        removed.push({ id: row.id, planDayId: read.planDayId, localDate: row.localDate });
      }
    }
    return removed.toSorted(
      (a, b) => a.localDate.localeCompare(b.localDate) || a.id.localeCompare(b.id),
    );
  };
  const foodEntries = new Map<string, FoodEntryRecord & { clientId: string }>();
  /** Tracking levels by `${clientId}:${coachId}`. */
  const nutritionLevels = new Map<string, NutritionLevel>();
  const mealPicks: (MealPickRecord & { clientId: string; coachId: string })[] = [];
  const checkIns = new Map<string, NutritionCheckInRecord & { clientId: string }>();
  const favoriteMeals = new Map<string, FavoriteMealRecord & { clientId: string }>();
  const loggedSets = new Map<string, LoggedSetRecord>();
  /** Where a client can do an exercise, by `${clientId}:${exerciseId}`. */
  const availability = new Map<string, ExerciseAvailabilityRecord & { clientId: string }>();
  /** Each person's gyms, oldest first. */
  const gyms: { id: string; userId: string; name: string }[] = [];
  const gymIdsOf = (userId: string) =>
    new Set(gyms.filter((gym) => gym.userId === userId).map((gym) => gym.id));
  /** Coaches' replies to notes, one per coach on each note. */
  const replies: (NoteReplyRecord & { noteId: string; seenAt: Date | null })[] = [];
  const repliesTo = (noteId: string, repliesBy: string | null) =>
    replies
      .filter((r) => r.noteId === noteId && (repliesBy === null || r.coachId === repliesBy))
      .map(({ noteId: _noteId, seenAt: _seenAt, ...reply }) => reply);
  /** Notes by id, with their author and the coach's acknowledgement. */
  const notes = new Map<
    string,
    WorkoutNoteRecord & { authorId: string; createdAt: string; acknowledgedAt: string | null }
  >();
  const openFlags = (clientId: string) =>
    [...notes.values()]
      .filter(
        (n) =>
          n.authorId === clientId && n.noteKind === "pain" && !n.deletedAt && !n.acknowledgedAt,
      )
      .toSorted((a, b) => a.id.localeCompare(b.id));

  const nameOf = (id: string) => exercises.get(id)?.name ?? "";
  /** Weekly target history by client and coach, as recordWeeklyTarget keeps it. */
  const weeklyTargets = new Map<string, WeeklyTargetChangeRecord[]>();
  const recordTarget = (
    clientId: string,
    coachId: string,
    weeklyTarget: number | null,
    effectiveFrom: string,
  ) => {
    // As recordWeeklyTarget: this newer change replaces any dated on or after it.
    const key = `${clientId}:${coachId}`;
    const changes = (weeklyTargets.get(key) ?? []).filter(
      (change) => change.effectiveFrom < effectiveFrom,
    );
    weeklyTargets.set(key, [...changes, { effectiveFrom, weeklyTarget }]);
  };
  const toPublicExercise = ({
    ownerCoachId: _owner,
    retiredAt: _retired,
    ...rest
  }: MemoryExercise): ExerciseRecord => ({
    ...rest,
    category: rest.category ?? "strength",
  });
  const toListExercise = (exercise: MemoryExercise): ExerciseListRecord => ({
    ...toPublicExercise(exercise),
    isCustom: exercise.ownerCoachId !== null,
  });

  const invites: StoredInvite[] = [];

  /** A deep copy with new ids throughout, like the Prisma store (PRD §5). */
  function copyStored(
    ownerId: string,
    source: StoredPlan,
    isTemplate: boolean,
    forClientId: string | null = null,
  ): PlanDetailRecord {
    const detail = structuredClone(source.detail);
    detail.id = uuidv7();
    detail.isTemplate = isTemplate;
    detail.updatedAt = new Date().toISOString();
    for (const day of detail.days) {
      day.id = uuidv7();
      for (const pe of day.exercises) {
        pe.id = uuidv7();
        for (const set of pe.sets) set.id = uuidv7();
      }
    }
    plans.set(detail.id, {
      ownerId,
      isTemplate,
      detail,
      ...(forClientId !== null && {
        forClientId,
        sourcePlanId: source.sourcePlanId ?? source.detail.id,
      }),
    });
    return structuredClone(detail);
  }
  const active = (coachId: string | undefined, clientId: string) =>
    links.find(
      (l) =>
        (coachId === undefined || l.coachId === coachId) &&
        l.clientId === clientId &&
        l.status === "active",
    );
  const doneSessions = (assignmentId: string) =>
    sessions.filter((x) => x.assignmentId === assignmentId && x.completedAt && !x.deletedAt).length;
  /** Whose plan an assignment follows, as the database's Assignment.coachId. */
  const coachOf = (a: MemoryAssignment) => plans.get(a.planId)?.ownerId;
  /** The client's current assignment from `coachId`: one per coach (as the unique index). */
  const currentOf = (clientId: string, coachId: string | null) =>
    assignments.find((a) => a.clientId === clientId && isCurrent(a) && coachOf(a) === coachId);
  const queuedOf = (clientId: string, coachId: string | null) =>
    assignments
      .filter(
        (a) => a.clientId === clientId && a.endedAt === null && a.queued && coachOf(a) === coachId,
      )
      .toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id.localeCompare(b.id));
  /** As the Prisma store's endBlock (PRD §8.5). */
  const endBlock = (current: MemoryAssignment, startsOn: string, now: Date) => {
    let endedOn = endedOnFor(current.startsOn ?? null, startsOn);
    if (current.lengthSessions != null) {
      const last = sessions
        .filter((x) => x.assignmentId === current.id && x.completedAt && !x.deletedAt)
        .map((x) => x.localDate)
        .toSorted()
        .at(-1);
      if (last) endedOn = last;
    }
    clearFuture(current.id, startsOn);
    current.endedAt = now;
    current.endedOn = endedOn;
  };
  /** As the Prisma store's calendar update after a length change (PRD §8.5). */
  const refillCalendar = (
    block: MemoryAssignment,
    before: { lengthWeeks: number | null; lengthSessions: number | null },
    localDate: string,
  ) => {
    if (block.queued || block.scheduleMode !== "calendar" || !block.startsOn) return;
    const days = plans.get(block.planId)?.detail.days ?? [];
    const base = { startsOn: block.startsOn, weekdays: block.weekdays ?? [], days };
    const old = blockCalendar({ ...base, ...before });
    const now = blockCalendar({
      ...base,
      lengthWeeks: block.lengthWeeks ?? null,
      lengthSessions: block.lengthSessions ?? null,
    });
    const lastNow = now.at(-1)?.localDate ?? block.startsOn;
    if (now.length < old.length) {
      clearFuture(block.id, lastNow >= localDate ? addDays(lastNow, 1) : localDate);
    }
    for (const { localDate: date, day } of now.slice(old.length)) {
      if (date < localDate) continue;
      scheduled.push({
        id: uuidv7(),
        assignmentId: block.id,
        planDayId: day.id,
        dayTitle: day.title,
        localDate: date,
      });
    }
  };
  /** As the Prisma store's startBlock (PRD §8.5). */
  const startBlock = (block: MemoryAssignment, startsOn: string, now: Date) => {
    block.queued = false;
    block.startsOn = startsOn;
    block.startedAt = now;
    const plan = plans.get(block.planId)!;
    recordTarget(block.clientId, plan.ownerId, plan.detail.weeklyTarget, startsOn);
    if (block.scheduleMode !== "calendar") return;
    for (const { localDate, day } of blockCalendar({
      startsOn,
      weekdays: block.weekdays ?? [],
      lengthWeeks: block.lengthWeeks ?? null,
      lengthSessions: block.lengthSessions ?? null,
      days: plan.detail.days,
    })) {
      scheduled.push({
        id: uuidv7(),
        assignmentId: block.id,
        planDayId: day.id,
        dayTitle: day.title,
        localDate,
      });
    }
  };
  const sessionDetail = (
    x: (typeof sessions)[number],
    repliesBy: string | null,
  ): SessionDetailRecord => ({
    id: x.id!,
    localDate: x.localDate,
    title: x.record!.planDayTitle,
    startedAt: new Date(x.record!.startedAt),
    completedAt: x.completedAt ? new Date(x.completedAt) : null,
    readinessEnergy: x.record!.readinessEnergy ?? null,
    readinessSoreness: x.record!.readinessSoreness ?? null,
    notes: [...notes.values()]
      .filter((n) => n.subjectId === x.id && n.authorId === x.clientId && !n.deletedAt)
      .toSorted((a, b) => a.id.localeCompare(b.id))
      .map((n) => ({
        id: n.id,
        exercisePosition: n.subjectPosition,
        subjectName: n.subjectName,
        kind: n.noteKind,
        body: n.body,
        createdAt: new Date(n.createdAt),
        acknowledgedAt: n.acknowledgedAt ? new Date(n.acknowledgedAt) : null,
        replies: repliesTo(n.id, repliesBy),
      })),
    sets: [...loggedSets.values()]
      .filter((set) => set.sessionId === x.id && !set.deletedAt)
      .toSorted((a, b) => a.exercisePosition - b.exercisePosition || a.position - b.position)
      .map((set) => ({
        id: set.id,
        exerciseId: set.exerciseId,
        exerciseName: nameOf(set.exerciseId),
        swappedFromName: set.swappedFromExerciseId ? nameOf(set.swappedFromExerciseId) : null,
        exercisePosition: set.exercisePosition,
        position: set.position,
        setType: set.setType,
        reps: set.reps,
        loadKg: set.loadKg,
        durationSeconds: set.durationSeconds ?? null,
        prescribedRepMin: set.prescribedRepMin,
        prescribedRepMax: set.prescribedRepMax,
        prescribedLoadKg: set.prescribedLoadKg,
        prescribedRir: set.prescribedRir,
        prescribedDurationSeconds: set.prescribedDurationSeconds ?? null,
        category: exercises.get(set.exerciseId)?.category ?? "strength",
      })),
  });
  const inboxSeen = new Map<string, Date>();
  const store: Store = {
    async inboxSeenAt(userId) {
      return inboxSeen.get(userId) ?? null;
    },
    async markInboxSeen(userId, upTo) {
      inboxSeen.set(userId, upTo);
    },
    async inboxEvents(userId, since, limit) {
      const clientIds = links
        .filter((l) => l.coachId === userId && l.status === "active")
        .map((l) => l.clientId);
      const coachLinks = links.filter((l) => l.clientId === userId && l.status === "active");
      const events: InboxEventRecord[] = [];
      for (const x of sessions) {
        if (!clientIds.includes(x.clientId) || x.deletedAt || !x.completedAt) continue;
        const at = new Date(x.completedReceivedAt ?? x.completedAt);
        if (at < since) continue;
        events.push({
          id: `workoutFinished:${x.id ?? `${x.clientId}:${x.localDate}`}`,
          kind: "workoutFinished",
          view: "coach",
          at,
          personId: x.clientId,
          personName: userName(x.clientId),
          title: x.record?.planDayTitle ?? null,
          count: null,
          sessionId: x.id ?? null,
        });
      }
      for (const n of notes.values()) {
        if (!clientIds.includes(n.authorId) || n.deletedAt) continue;
        if (n.noteKind !== "note" && n.noteKind !== "pain") continue;
        if (!CLIENT_NOTE_SUBJECTS.includes(n.subject)) continue;
        const at = new Date(n.createdAt);
        if (at < since) continue;
        const kind = n.noteKind === "pain" ? "painFlag" : "note";
        events.push({
          id: `${kind}:${n.id}`,
          kind,
          view: "coach",
          at,
          personId: n.authorId,
          personName: userName(n.authorId),
          title: null,
          count: null,
          sessionId: n.subjectId,
        });
      }
      for (const reply of replies) {
        const note = notes.get(reply.noteId);
        if (!note || note.authorId !== userId || note.deletedAt || reply.createdAt < since)
          continue;
        if (!coachLinks.some((l) => l.coachId === reply.coachId)) continue;
        events.push({
          id: `coachReplied:${reply.id}`,
          kind: "coachReplied",
          view: "client",
          at: reply.createdAt,
          personId: reply.coachId,
          personName: userName(reply.coachId),
          title: null,
          count: null,
          sessionId: note.subjectId,
        });
      }
      for (const i of invites) {
        if (i.coachId !== userId || !i.acceptedAt || i.acceptedAt < since) continue;
        if (!i.acceptedByUserId || !clientIds.includes(i.acceptedByUserId)) continue;
        events.push({
          id: `inviteAccepted:${i.id}`,
          kind: "inviteAccepted",
          view: "coach",
          at: i.acceptedAt,
          personId: i.acceptedByUserId,
          personName: userName(i.acceptedByUserId),
          title: null,
          count: null,
        });
      }
      for (const row of clientIds.flatMap((clientId) => scheduledOf(clientId, null))) {
        if (!row.clientMovedAt || row.clientMovedAt < since) continue;
        if (row.clientMovedFrom === row.localDate) continue;
        const assignment = assignments.find((a) => a.id === row.assignmentId)!;
        if (plans.get(assignment.planId)?.ownerId !== userId) continue;
        events.push({
          id: `workoutMoved:${row.id}`,
          kind: "workoutMoved",
          view: "coach",
          at: row.clientMovedAt,
          personId: assignment.clientId,
          personName: userName(assignment.clientId),
          title: row.dayTitle,
          count: null,
          date: row.localDate,
        });
      }
      // Each coach's own calendar, and only what they added since they started coaching.
      for (const coachLink of coachLinks) {
        const from =
          coachLink.createdAt && coachLink.createdAt > since ? coachLink.createdAt : since;
        const groups = new Map<string, { assignmentId: string; at: Date; count: number }>();
        for (const row of scheduledOf(userId, null)) {
          if (!row.createdAt || row.createdAt < from) continue;
          const assignment = assignments.find((a) => a.id === row.assignmentId);
          if (plans.get(assignment?.planId ?? "")?.ownerId !== coachLink.coachId) continue;
          const key = `${row.assignmentId}:${row.createdAt.getTime()}`;
          const group = groups.get(key) ?? {
            assignmentId: row.assignmentId,
            at: row.createdAt,
            count: 0,
          };
          group.count += 1;
          groups.set(key, group);
        }
        for (const [key, group] of groups) {
          events.push({
            id: `workoutsScheduled:${key}`,
            kind: "workoutsScheduled",
            view: "client",
            at: group.at,
            personId: coachLink.coachId,
            personName: userName(coachLink.coachId),
            title: null,
            count: group.count,
          });
        }
      }
      return mergeInbox(events, limit);
    },
    async ensureUser(id, { displayName }) {
      const user = readUser(id) ?? {
        id,
        displayName,
        unitPreference: "kg",
        isCoach: false,
        selfCoached: false,
        trainingDaysPerWeek: null,
      };
      users.set(id, user);
      return user;
    },
    async trainingDaysOf(id) {
      return readUser(id)?.trainingDaysPerWeek ?? null;
    },
    async coachPlan(userId) {
      return {
        plan: coachPlans.get(userId) ?? "free",
        clients: links.filter((l) => l.coachId === userId && l.status === "active").length,
      };
    },
    async coachProfile(userId) {
      const profile = coachProfiles.get(userId);
      return profile ? { ...profile, specialties: [...profile.specialties] } : null;
    },
    async saveCoachProfile(userId, profile) {
      coachProfiles.set(userId, { ...profile, specialties: [...profile.specialties] });
      return { ...profile, specialties: [...profile.specialties] };
    },
    async updateUser(id, update) {
      const user = { ...readUser(id)!, ...definedFields(update) };
      users.set(id, user);
      return user;
    },
    async deleteUser(id, now) {
      const planUses = (planId: string, exerciseId: string) =>
        plans
          .get(planId)
          ?.detail.days.some((d) => d.exercises.some((e) => e.exerciseId === exerciseId));
      for (const [exerciseId, exercise] of exercises) {
        if (exercise.ownerCoachId !== id) continue;
        const keep =
          [...loggedSets.values()].some(
            (set) =>
              (set.exerciseId === exerciseId || set.swappedFromExerciseId === exerciseId) &&
              sessions.some((x) => x.id === set.sessionId && x.clientId !== id),
          ) || assignments.some((a) => a.clientId !== id && planUses(a.planId, exerciseId));
        if (!keep) exercises.delete(exerciseId);
        else {
          exercises.set(exerciseId, {
            ...exercise,
            ownerCoachId: null,
            retiredAt: now,
            defaultCues: [],
            videoUrl: null,
            imagePath: null,
          });
        }
      }
      const mine = (row: { clientId: string }) => row.clientId === id;
      removeRows(loggedSets, (set) => sessions.some((x) => x.id === set.sessionId && mine(x)));
      removeWhere(sessions, mine);
      removeRows(plans, (plan) => plan.ownerId === id || plan.forClientId === id);
      removeWhere(assignments, (a) => mine(a) || !plans.has(a.planId));
      removeWhere(scheduled, (row) => !assignments.some((a) => a.id === row.assignmentId));
      for (const x of sessions) {
        if (x.assignmentId && !assignments.some((a) => a.id === x.assignmentId)) {
          x.assignmentId = null;
          x.planDayId = null;
          x.scheduledWorkoutId = null;
        }
      }
      for (const table of [foodEntries, favoriteMeals, checkIns, availability]) {
        removeRows<{ clientId: string }>(table, mine);
      }
      for (const table of [nutritionTargets, nutritionLevels, weeklyTargets]) {
        removeRows<unknown>(table, (_, key) => key.split(":").includes(id));
      }
      removeRows(notes, (note) => note.authorId === id);
      removeWhere(mealPicks, (pick) => mine(pick) || pick.coachId === id);
      removeWhere(gyms, (gym) => gym.userId === id);
      removeWhere(links, (link) => mine(link) || link.coachId === id);
      removeWhere(invites, (invite) => invite.coachId === id);
      for (const invite of invites) {
        if (invite.acceptedByUserId !== id) continue;
        invite.acceptedByUserId = null;
        invite.clientName = null;
      }
      trainingWithIds.delete(id);
      for (const [clientId, coachId] of trainingWithIds) {
        if (coachId === id) trainingWithIds.delete(clientId);
      }
      coachProfiles.delete(id);
      coachPlans.delete(id);
      users.delete(id);
    },
    async isActiveCoachOf(coachId, clientId) {
      return links.some(
        (l) => l.coachId === coachId && l.clientId === clientId && l.status === "active",
      );
    },
    async hasActiveCoach(clientId) {
      return links.some((l) => l.clientId === clientId && l.status === "active");
    },
    async createInvite(input) {
      const invite = {
        ...input,
        id: `0193a8f0-0000-7000-8000-${String(invites.length + 1).padStart(12, "0")}`,
        acceptedAt: null,
        acceptedByUserId: null,
      };
      invites.push(invite);
      return { id: invite.id, clientName: invite.clientName, expiresAt: invite.expiresAt };
    },
    async findInvite(tokenHash) {
      const invite = invites.find((i) => i.tokenHash === tokenHash);
      if (!invite) return null;
      const { id, coachId, clientName, expiresAt, acceptedAt } = invite;
      const coachName = users.get(coachId)?.displayName ?? "";
      return { id, coachId, coachName, clientName, expiresAt, acceptedAt };
    },
    async acceptInvite(inviteId, clientId, now, trainNow) {
      const invite = invites.find((i) => i.id === inviteId);
      if (invite && active(invite.coachId, clientId)) return "alreadyCoached";
      if (!invite || invite.acceptedAt || invite.expiresAt <= now) return "unavailable";
      invite.acceptedAt = now;
      invite.acceptedByUserId = clientId;
      const keep = trainNow ? invite.coachId : await this.trainingWith(clientId);
      links.push({ coachId: invite.coachId, clientId, status: "active", createdAt: now });
      if (keep) trainingWithIds.set(clientId, keep);
      return "accepted";
    },
    async trainingWith(clientId) {
      const user = readUser(clientId);
      if (!user) return null;
      return resolveTrainingWith({
        clientId,
        chosen: trainingWithIds.get(clientId) ?? null,
        solo: user.isCoach && user.selfCoached,
        coachIds: links
          .filter((l) => l.clientId === clientId && l.status === "active")
          .map((l) => l.coachId),
      });
    },
    async setTrainingWith(clientId, coachId) {
      trainingWithIds.set(clientId, coachId);
    },
    async listClients(coachId) {
      return links
        .filter((l) => l.coachId === coachId && l.status === "active")
        .map((l) => ({
          clientId: l.clientId,
          since: l.createdAt ?? new Date(0),
          name:
            users.get(l.clientId)?.displayName ||
            invites.findLast((i) => i.coachId === coachId && i.acceptedByUserId === l.clientId)
              ?.clientName ||
            null,
        }));
    },
    async listCoaches(clientId) {
      return links
        .filter((l) => l.clientId === clientId && l.status === "active")
        .map((l) => ({
          coachId: l.coachId,
          name: users.get(l.coachId)?.displayName ?? "",
          since: l.createdAt ?? new Date(0),
        }));
    },
    async endRelationship(coachId, clientId, now) {
      const link = active(coachId, clientId);
      if (!link) return false;
      link.status = "ended";
      link.endedAt = now;
      for (let i = assignments.length - 1; i >= 0; i--) {
        const a = assignments[i]!;
        if (a.queued && a.clientId === clientId && plans.get(a.planId)?.ownerId === coachId) {
          assignments.splice(i, 1);
          if (plans.get(a.planId)?.forClientId === clientId) plans.delete(a.planId);
        }
      }
      for (const a of assignments) {
        if (a.clientId === clientId && isCurrent(a) && plans.get(a.planId)?.ownerId === coachId) {
          const tomorrow = addDays(targetChangeDate(undefined, now), 1);
          clearFuture(a.id, tomorrow);
          a.endedAt = now;
          a.endedOn = endedOnFor(a.startsOn ?? null, tomorrow);
          recordTarget(clientId, coachId, null, targetChangeDate(undefined, now));
        }
      }
      return true;
    },
    async listExercises(userId, query) {
      const q = query?.trim().toLowerCase();
      return [...exercises.values()]
        .filter((e) => (e.ownerCoachId === null && !e.retiredAt) || e.ownerCoachId === userId)
        .filter((e) => (!q ? true : e.name.toLowerCase().includes(q)))
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map(toListExercise);
    },
    async recentExerciseIds(ownerId, limit) {
      const ids = [...plans.values()]
        .filter((plan) => plan.ownerId === ownerId)
        .toSorted((a, b) => b.detail.updatedAt.localeCompare(a.detail.updatedAt))
        .flatMap((plan) =>
          plan.detail.days.flatMap((day) => day.exercises.map((e) => e.exerciseId)),
        );
      return [...new Set(ids)].slice(0, limit);
    },
    async lastLoggedExercise(clientId, exerciseId) {
      const finished = new Map(
        sessions
          .filter((x) => x.clientId === clientId && !x.deletedAt && x.completedAt && x.id)
          .map((x) => [x.id!, x]),
      );
      const sets = [...loggedSets.values()].filter(
        (set) => set.exerciseId === exerciseId && !set.deletedAt && finished.has(set.sessionId),
      );
      // The most recently finished session with the exercise, as the Prisma store does.
      const latest = [...new Set(sets.map((set) => set.sessionId))]
        .map((id) => finished.get(id)!)
        .toSorted((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))[0];
      if (!latest) return null;
      return {
        localDate: latest.localDate,
        sets: sets
          .filter((set) => set.sessionId === latest.id)
          .toSorted((a, b) => a.exercisePosition - b.exercisePosition || a.position - b.position)
          .map(({ setType, reps, loadKg, durationSeconds }) => ({
            setType,
            reps,
            loadKg,
            durationSeconds: durationSeconds ?? null,
          })),
      };
    },
    async createExercise(coachId, input) {
      const exercise: MemoryExercise = {
        id: uuidv7(),
        imagePath: null,
        animationClip: null,
        ...input,
        ownerCoachId: coachId,
      };
      exercises.set(exercise.id, exercise);
      return toListExercise(exercise);
    },
    async updateExercise(coachId, exerciseId, input) {
      const existing = exercises.get(exerciseId);
      if (!existing || existing.ownerCoachId !== coachId) return null;
      const updated = { ...existing, ...input };
      exercises.set(exerciseId, updated);
      return toListExercise(updated);
    },
    async deleteExercise(coachId, exerciseId) {
      const existing = exercises.get(exerciseId);
      if (!existing || existing.ownerCoachId !== coachId) return "notFound";
      const inPlan = [...plans.values()].some((p) =>
        p.detail.days.some((d) => d.exercises.some((e) => e.exerciseId === exerciseId)),
      );
      const logged = [...loggedSets.values()].some(
        (set) => set.exerciseId === exerciseId || set.swappedFromExerciseId === exerciseId,
      );
      if (inPlan || logged) return "inUse";
      exercises.delete(exerciseId);
      return "deleted";
    },
    async listPlans(coachId) {
      return [...plans.values()]
        .filter((p) => p.ownerId === coachId && !p.forClientId)
        .toSorted((a, b) => b.detail.updatedAt.localeCompare(a.detail.updatedAt))
        .map(({ detail, isTemplate }) => ({
          id: detail.id,
          title: detail.title,
          description: detail.description,
          frequency: detail.frequency,
          weeklyTarget: detail.weeklyTarget,
          weeklyTargetMax: detail.weeklyTargetMax,
          suggestedWeekdays: detail.suggestedWeekdays,
          isTemplate: isTemplate ?? false,
          ...summarizePlanDays(detail.days),
          assignees: sortAssignees(
            assignments
              .filter(
                (a) =>
                  (a.planId === detail.id || plans.get(a.planId)?.sourcePlanId === detail.id) &&
                  isCurrent(a) &&
                  (a.clientId === coachId ||
                    links.some(
                      (l) =>
                        l.coachId === coachId && l.clientId === a.clientId && l.status === "active",
                    )),
              )
              .map((a) => ({
                id: a.clientId,
                displayName:
                  users.get(a.clientId)?.displayName ||
                  invites.findLast(
                    (i) => i.coachId === coachId && i.acceptedByUserId === a.clientId,
                  )?.clientName ||
                  "",
                isSelf: a.clientId === coachId,
              })),
          ),
          updatedAt: detail.updatedAt,
        }));
    },
    async getPlan(coachId, planId) {
      const entry = plans.get(planId);
      if (!entry || entry.ownerId !== coachId) return null;
      return structuredClone({ ...entry.detail, isTemplate: entry.isTemplate ?? false });
    },
    async createPlan(coachId, input) {
      const detail: PlanDetailRecord = {
        id: uuidv7(),
        title: input.title.trim(),
        description: input.description?.trim() || null,
        frequency: "strict",
        weeklyTarget: input.weeklyTarget ?? null,
        weeklyTargetMax: null,
        suggestedWeekdays: [],
        isTemplate: false,
        days: [],
        updatedAt: new Date().toISOString(),
      };
      plans.set(detail.id, { ownerId: coachId, detail });
      return structuredClone(detail);
    },
    async savePlan(coachId, planId, input, localDate) {
      const entry = plans.get(planId);
      if (!entry || entry.ownerId !== coachId) return { kind: "notFound" };
      if (
        assignments.some(
          (a) => a.planId === planId && isCurrent(a) && a.scheduleMode === "calendar",
        )
      ) {
        return { kind: "calendar" };
      }
      if ((entry.forClientId ?? null) === null && input.days.length > MAX_LIBRARY_PLAN_DAYS) {
        return { kind: "tooManyDays" };
      }

      for (const day of input.days) {
        for (const ex of day.exercises) {
          const found = exercises.get(ex.exerciseId);
          if (!found || (found.ownerCoachId !== null && found.ownerCoachId !== coachId)) {
            return { kind: "invalidExercise" };
          }
        }
      }

      const existingDayIds = new Set(entry.detail.days.map((d) => d.id));
      const usedDayIds = new Set<string>();
      const detail: PlanDetailRecord = {
        id: planId,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        frequency: input.frequency ?? entry.detail.frequency,
        weeklyTarget: input.weeklyTarget,
        weeklyTargetMax:
          (input.frequency ?? entry.detail.frequency) === "flexible"
            ? input.weeklyTargetMax !== undefined
              ? input.weeklyTargetMax
              : entry.detail.weeklyTargetMax
            : null,
        suggestedWeekdays: input.suggestedWeekdays ?? entry.detail.suggestedWeekdays,
        isTemplate: entry.isTemplate ?? false,
        updatedAt: new Date().toISOString(),
        days: input.days.map((day, dayIndex) => {
          const reuseId = day.id && existingDayIds.has(day.id) && !usedDayIds.has(day.id);
          const id = reuseId && day.id ? day.id : uuidv7();
          usedDayIds.add(id);
          return {
            id,
            position: dayIndex,
            title: day.title.trim(),
            description: day.description?.trim() || null,
            exercises: day.exercises.map((ex, exIndex) => ({
              id: uuidv7(),
              position: exIndex,
              exerciseId: ex.exerciseId,
              supersetGroup: ex.supersetGroup ?? null,
              restSeconds: ex.restSeconds,
              trackingMode: ex.trackingMode ?? null,
              section: ex.section ?? null,
              activeRest: ex.activeRest ?? false,
              cues: ex.cues,
              exercise: toPublicExercise(exercises.get(ex.exerciseId)!),
              sets: ex.sets.map((s, setIndex) => ({
                id: uuidv7(),
                position: setIndex,
                setType: s.setType,
                repMin: s.repMin,
                repMax: s.repMax,
                targetLoadKg: s.targetLoadKg,
                targetRir: s.targetRir,
                targetDurationSeconds: s.targetDurationSeconds ?? null,
              })),
            })),
          };
        }),
      };
      if (entry.detail.weeklyTarget !== input.weeklyTarget) {
        for (const a of assignments) {
          if (a.planId === planId && isCurrent(a)) {
            recordTarget(a.clientId, coachId, input.weeklyTarget, localDate);
          }
        }
      }
      // As the Prisma store: a deleted day's scheduled workouts from `localDate` on go, unless started.
      const keptIds = new Set(detail.days.map((d) => d.id));
      for (let i = scheduled.length - 1; i >= 0; i--) {
        const row = scheduled[i]!;
        if (!existingDayIds.has(row.planDayId) || keptIds.has(row.planDayId)) continue;
        if (row.localDate < localDate || readScheduled(row).startedDate !== null) continue;
        scheduled.splice(i, 1);
      }
      plans.set(planId, { ...entry, isTemplate: entry.isTemplate ?? false, detail });
      return { kind: "saved", plan: structuredClone(detail) };
    },
    async copyPlan(coachId, planId, { asTemplate, title }) {
      const source = plans.get(planId);
      if (!source || source.ownerId !== coachId) return null;
      const copy = copyStored(coachId, source, asTemplate);
      if (title) {
        copy.title = title;
        const stored = plans.get(copy.id);
        if (stored) stored.detail.title = title;
      }
      return copy;
    },
    async deletePlan(coachId, planId, now) {
      const entry = plans.get(planId);
      if (!entry || entry.ownerId !== coachId) return false;
      plans.delete(planId);
      for (const a of assignments) {
        if (a.planId === planId && isCurrent(a)) {
          recordTarget(a.clientId, coachId, null, targetChangeDate(undefined, now));
        }
      }
      const gone = new Set(assignments.filter((a) => a.planId === planId).map((a) => a.id));
      for (const session of sessions) {
        if (!session.assignmentId || !gone.has(session.assignmentId)) continue;
        Object.assign(session, { assignmentId: null, planDayId: null, scheduledWorkoutId: null });
      }
      removeWhere(scheduled, (row) => gone.has(row.assignmentId));
      removeWhere(assignments, (a) => gone.has(a.id));
      return true;
    },
    async assignPlan(coachId, clientId, planId, now, localDate, scheduleMode) {
      const source = plans.get(planId);
      if (!source || source.ownerId !== coachId) return { kind: "notFound" };
      const current = currentOf(clientId, coachId);
      const planTitle = source.detail.title;
      const same =
        current !== undefined &&
        (current.planId === planId ||
          (!source.isTemplate && plans.get(current.planId)?.sourcePlanId === planId));
      if (current && same) {
        let removed: ScheduledWorkoutInput[] = [];
        if ((current.scheduleMode ?? "rotation") !== scheduleMode) {
          if (scheduleMode === "rotation") removed = clearFuture(current.id, localDate);
          current.scheduleMode = scheduleMode;
        }
        const { id, startedAt } = current;
        return {
          kind: "assigned",
          assignment: { id, planId: current.planId, planTitle, scheduleMode, startedAt },
          removed,
        };
      }
      // Every assignment copies the plan (PRD §8.5).
      const assignedPlanId = copyStored(coachId, source, false, clientId).id;
      if (current) {
        clearFuture(current.id, localDate);
        current.endedAt = now;
        current.endedOn = endedOnFor(current.startsOn ?? null, localDate);
      }
      const length = current
        ? remainingLength(
            {
              startsOn: current.startsOn ?? null,
              lengthWeeks: current.lengthWeeks ?? null,
              lengthSessions: current.lengthSessions ?? null,
            },
            localDate,
            doneSessions(current.id),
          )
        : { lengthWeeks: null, lengthSessions: null };
      const created: MemoryAssignment = {
        id: uuidv7(),
        planId: assignedPlanId,
        clientId,
        scheduleMode,
        startedAt: now,
        endedAt: null,
        startsOn: localDate,
        ...length,
      };
      assignments.push(created);
      recordTarget(clientId, coachId, source.detail.weeklyTarget, localDate);
      return {
        kind: "assigned",
        assignment: {
          id: created.id,
          planId: assignedPlanId,
          planTitle,
          scheduleMode,
          startedAt: now,
        },
        removed: [],
      };
    },
    async listScheduled(clientId, from, to, assignmentId, coachId) {
      if (coachId === null) return [];
      return scheduledOf(clientId, assignmentId)
        .filter(
          (row) =>
            coachId === undefined ||
            coachOf(assignments.find((a) => a.id === row.assignmentId)!) === coachId,
        )
        .filter((row) => row.localDate >= from && row.localDate <= to)
        .map(readScheduled)
        .toSorted((a, b) => a.localDate.localeCompare(b.localDate) || a.id.localeCompare(b.id));
    },
    async nextScheduled(clientId, assignmentId, after) {
      return (
        scheduledOf(clientId, assignmentId)
          .filter((row) => row.localDate > after)
          .map(readScheduled)
          .filter((row) => row.planDayId !== null && row.doneDate === null)
          .toSorted(
            (a, b) => a.localDate.localeCompare(b.localDate) || a.id.localeCompare(b.id),
          )[0] ?? null
      );
    },
    async addScheduled(clientId, assignmentId, entries, replaceFrom) {
      const assignment = assignments.find((a) => a.id === assignmentId && a.clientId === clientId);
      const days = plans.get(assignment?.planId ?? "")?.detail.days ?? [];
      if (!entries.every((e) => days.some((d) => d.id === e.planDayId))) return "badDay";
      if (replaceFrom !== null) clearFuture(assignmentId, replaceFrom);
      for (const entry of entries) {
        if (scheduled.some((row) => row.id === entry.id)) continue;
        scheduled.push({
          ...entry,
          assignmentId,
          dayTitle: days.find((d) => d.id === entry.planDayId)!.title,
        });
      }
      return "added";
    },
    async moveScheduled(clientId, assignmentId, id, localDate) {
      const row = scheduledOf(clientId, assignmentId).find((r) => r.id === id);
      if (!row) return "notFound";
      if (readScheduled(row).startedDate !== null) return "locked";
      row.localDate = localDate;
      row.originalLocalDate = null;
      row.clientMovedAt = null;
      row.clientMovedFrom = null;
      return "moved";
    },
    async moveScheduledByClient(clientId, assignmentId, id, localDate, from, now) {
      const row = scheduledOf(clientId, assignmentId).find((r) => r.id === id);
      if (!row) return "notFound";
      if (from !== null && row.localDate !== from) {
        return row.localDate === localDate ? "moved" : "changed";
      }
      const move = clientMove(
        { localDate: row.localDate, movedFrom: row.clientMovedFrom ?? null },
        localDate,
        now,
      );
      if (move === null) return "outOfRange";
      if (readScheduled(row).startedDate !== null) return "locked";
      row.localDate = localDate;
      row.originalLocalDate = null;
      row.clientMovedAt = move.movedFrom === null ? null : now;
      row.clientMovedFrom = move.movedFrom;
      return "moved";
    },
    async getScheduledSession(clientId, assignmentId, id) {
      const row = scheduledOf(clientId, assignmentId).find((r) => r.id === id);
      const plan = plans.get(assignments.find((a) => a.id === assignmentId)?.planId ?? "");
      const day = plan?.detail.days.find((d) => d.id === row?.planDayId);
      if (!row || !day) return null;
      return structuredClone({
        id: row.id,
        localDate: row.localDate,
        locked: sessions.some((x) => x.scheduledWorkoutId === row.id && !x.deletedAt),
        day,
      });
    },
    async saveScheduledSession(coachId, clientId, assignmentId, id, input) {
      const row = scheduledOf(clientId, assignmentId).find((r) => r.id === id);
      const plan = plans.get(assignments.find((a) => a.id === assignmentId)?.planId ?? "");
      const owned = plan?.ownerId === coachId;
      if (!row || !plan || !owned) return "notFound";
      if (sessions.some((x) => x.scheduledWorkoutId === id && !x.deletedAt)) return "locked";
      for (const ex of input.exercises) {
        const found = exercises.get(ex.exerciseId);
        if (!found || (found.ownerCoachId !== null && found.ownerCoachId !== coachId)) {
          return "invalidExercise";
        }
      }
      const days = plan.detail.days;
      const fields = {
        title: input.title.trim(),
        description: input.description?.trim() || null,
        exercises: input.exercises.map((ex, exIndex) => ({
          id: uuidv7(),
          position: exIndex,
          exerciseId: ex.exerciseId,
          supersetGroup: ex.supersetGroup ?? null,
          restSeconds: ex.restSeconds,
          trackingMode: ex.trackingMode ?? null,
          section: ex.section ?? null,
          activeRest: ex.activeRest ?? false,
          cues: ex.cues,
          exercise: toPublicExercise(exercises.get(ex.exerciseId)!),
          sets: ex.sets.map((set, setIndex) => ({
            id: uuidv7(),
            position: setIndex,
            ...set,
            targetDurationSeconds: set.targetDurationSeconds ?? null,
          })),
        })),
      };
      // As the Prisma store: a workout shared with other dates is split off first.
      const shared = scheduled.some((r) => r.id !== id && r.planDayId === row.planDayId);
      const existing = days.find((d) => d.id === row.planDayId);
      if (shared || !existing) {
        const day = { id: uuidv7(), position: days.length, ...fields };
        days.push(day);
        row.planDayId = day.id;
      } else {
        Object.assign(existing, fields);
      }
      row.dayTitle = fields.title;
      return {
        kind: "saved",
        session: (await this.getScheduledSession(clientId, assignmentId, id))!,
      };
    },
    async removeScheduled(clientId, assignmentId, id) {
      const row = scheduledOf(clientId, assignmentId).find((r) => r.id === id);
      if (!row) return "notFound";
      if (readScheduled(row).startedDate !== null) return "locked";
      for (const x of sessions) if (x.scheduledWorkoutId === id) x.scheduledWorkoutId = null;
      scheduled.splice(scheduled.indexOf(row), 1);
      // As the Prisma store: the copy stays for Undo until the calendar next changes.
      return "removed";
    },
    async addToCalendar(coachId, clientId, input, now, localDate) {
      // Validate before writing anything, as the Prisma transaction does.
      const current = currentOf(clientId, coachId);
      const currentPlan = current && plans.get(current.planId);
      const keep =
        current !== undefined &&
        currentPlan?.ownerId === coachId &&
        currentPlan.forClientId === clientId;
      const sourceIds = [
        ...new Set(input.entries.flatMap((e) => (e.sourceDayId ? [e.sourceDayId] : []))),
      ];
      const sourceOf = new Map<string, { day: PlanDetailRecord["days"][number] }>();
      for (const id of sourceIds) {
        for (const [planId, plan] of plans) {
          const day = plan.detail.days.find((d) => d.id === id);
          if (!day || plan.ownerId !== coachId) continue;
          const own = keep && planId === current.planId;
          if ((plan.forClientId ?? null) === null || own) sourceOf.set(id, { day });
        }
      }
      if (sourceOf.size !== sourceIds.length) return { kind: "notFound" };
      const library = input.planId !== null ? plans.get(input.planId) : undefined;
      if (
        input.planId !== null &&
        (library?.ownerId !== coachId || (library.forClientId ?? null) !== null)
      ) {
        return { kind: "notFound" };
      }

      for (const block of queuedOf(clientId, coachId)) {
        assignments.splice(assignments.indexOf(block), 1);
        if (plans.get(block.planId)?.forClientId === clientId) plans.delete(block.planId);
      }
      let calendar: MemoryAssignment;
      if (keep) {
        calendar = current;
        const { detail } = plans.get(calendar.planId)!;
        // A rotation copy takes the calendar's title, as in the Prisma store.
        if (calendar.scheduleMode !== "calendar") detail.title = input.calendarTitle;
        calendar.scheduleMode = "calendar";
        calendar.lengthWeeks = null;
        calendar.lengthSessions = null;
        detail.weeklyTarget = null;
        detail.weeklyTargetMax = null;
        recordTarget(clientId, coachId, null, localDate);
      } else {
        const planId = uuidv7();
        plans.set(planId, {
          ownerId: coachId,
          forClientId: clientId,
          detail: {
            id: planId,
            title: input.calendarTitle,
            description: null,
            isTemplate: false,
            frequency: "strict",
            weeklyTarget: null,
            weeklyTargetMax: null,
            suggestedWeekdays: [],
            updatedAt: now.toISOString(),
            days: [],
          },
        });
        if (current) {
          clearFuture(current.id, localDate);
          current.endedAt = now;
          current.endedOn = endedOnFor(current.startsOn ?? null, localDate);
        }
        calendar = {
          id: uuidv7(),
          planId,
          clientId,
          scheduleMode: "calendar",
          startedAt: now,
          endedAt: null,
          startsOn: localDate,
        };
        assignments.push(calendar);
        recordTarget(clientId, coachId, null, localDate);
      }
      const stored = plans.get(calendar.planId)!;
      if (input.planId !== null) stored.sourcePlanId = input.planId;
      const before = structuredClone(stored.detail.days);
      stored.detail.updatedAt = now.toISOString();
      const days = stored.detail.days;
      let position = Math.max(-1, ...days.map((d) => d.position)) + 1;
      const addDay = (day: Omit<PlanDetailRecord["days"][number], "id" | "position">) => {
        const copy = structuredClone({ ...day, id: uuidv7(), position: position++ });
        for (const pe of copy.exercises) {
          pe.id = uuidv7();
          for (const set of pe.sets) set.id = uuidv7();
        }
        days.push(copy);
        return copy;
      };

      if (input.replace) {
        const { from, to } = input.replace;
        for (let i = scheduled.length - 1; i >= 0; i--) {
          const row = scheduled[i]!;
          if (row.assignmentId !== calendar.id || row.localDate < from || row.localDate > to) {
            continue;
          }
          // A workout the client started keeps its date.
          if (sessions.some((x) => x.scheduledWorkoutId === row.id && !x.deletedAt)) continue;
          scheduled.splice(i, 1);
        }
      }
      // Every date gets its own copy; a retry makes none for a session already stored.
      for (const entry of input.entries) {
        if (scheduled.some((row) => row.id === entry.id)) continue;
        const day =
          entry.sourceDayId !== undefined
            ? addDay(sourceOf.get(entry.sourceDayId)!.day)
            : addDay({ title: entry.title!, description: null, exercises: [] });
        scheduled.push({
          id: entry.id,
          assignmentId: calendar.id,
          planDayId: day.id,
          dayTitle: day.title,
          localDate: entry.localDate,
        });
      }
      // As the Prisma store: a day goes some weeks after every workout on it is done, or once no
      // date uses it.
      const rows = scheduled.filter((row) => row.assignmentId === calendar.id);
      const isOpen = (row: (typeof rows)[number]) => readScheduled(row).doneDate === null;
      const keepDay = (id: string) => {
        const on = rows.filter((row) => row.planDayId === id);
        // A copy no date uses goes, unless the client is training it.
        if (on.length === 0) {
          return sessions.some((x) => x.planDayId === id && !x.completedAt && !x.deletedAt);
        }
        return on.some(
          (row) => isOpen(row) || row.localDate >= addDays(localDate, -KEEP_DONE_DAYS),
        );
      };
      const left = days.filter((d) => keepDay(d.id));
      const open = left.filter((d) => {
        const on = rows.filter((row) => row.planDayId === d.id);
        return on.length === 0 || on.some(isOpen);
      });
      if (open.length > MAX_CALENDAR_DAYS) {
        // Nothing is written: put back what this call changed.
        stored.detail.days = before;
        return { kind: "full" };
      }
      stored.detail.days = left.map((d, index) => ({ ...d, position: index }));
      return { kind: "added", planId: calendar.planId };
    },
    async listProgram(clientId, coachId) {
      return sortProgram(
        assignments
          .filter((a) => a.clientId === clientId && plans.has(a.planId) && coachOf(a) === coachId)
          .map((a) => {
            const { detail } = plans.get(a.planId)!;
            return {
              frequency: detail.frequency,
              weeklyTarget: detail.weeklyTarget,
              weeklyTargetMax: detail.weeklyTargetMax,
              suggestedWeekdays: detail.suggestedWeekdays,
              id: a.id,
              planId: a.planId,
              planTitle: detail.title,
              dayCount: detail.days.length,
              scheduleMode: a.scheduleMode ?? "rotation",
              status: a.endedAt !== null ? "ended" : a.queued ? "queued" : "current",
              startsOn: a.startsOn ?? null,
              endedOn: a.endedOn ?? null,
              lengthWeeks: a.lengthWeeks ?? null,
              lengthSessions: a.lengthSessions ?? null,
              weekdays: a.weekdays ?? [],
              completedSessions: doneSessions(a.id),
              position: a.position ?? 0,
              startedAt: a.startedAt,
            };
          }),
      );
    },
    async addBlock(coachId, clientId, input, now, localDate) {
      const source = plans.get(input.planId);
      if (!source || source.ownerId !== coachId) return { kind: "notFound" };
      let current = currentOf(clientId, coachId);
      const queued = queuedOf(clientId, coachId);
      if (queued.length >= MAX_QUEUED_BLOCKS) return { kind: "tooMany" };
      if (
        current &&
        queued.length === 0 &&
        isBlockOver(
          {
            startsOn: current.startsOn ?? null,
            lengthWeeks: current.lengthWeeks ?? null,
            lengthSessions: current.lengthSessions ?? null,
          },
          localDate,
          doneSessions(current.id),
        )
      ) {
        endBlock(current, localDate, now);
        current = undefined;
      }
      const copy = copyStored(coachId, source, false, clientId);
      const startNow = !current && queued.length === 0;
      const first =
        current !== undefined &&
        (input.start === "nextMonday" ||
          ((current.lengthWeeks ?? null) === null && (current.lengthSessions ?? null) === null));
      queued.forEach((a, index) => {
        a.position = first ? index + 1 : index;
      });
      const created: MemoryAssignment = {
        id: uuidv7(),
        planId: copy.id,
        clientId,
        scheduleMode: input.scheduleMode,
        startedAt: now,
        endedAt: null,
        queued: true,
        position: first ? 0 : queued.length,
        lengthWeeks: input.lengthWeeks,
        lengthSessions: input.lengthSessions,
        weekdays: input.weekdays,
      };
      assignments.push(created);
      if (startNow) {
        startBlock(created, localDate, now);
        return { kind: "added", blockId: created.id, status: "current" };
      }
      if (first && current) {
        const startsOn = current.startsOn ?? localDate;
        current.startsOn = startsOn;
        current.lengthWeeks = weeksToEndThisWeek(startsOn, localDate);
        current.lengthSessions = null;
      }
      return { kind: "added", blockId: created.id, status: "queued" };
    },
    async updateBlock(coachId, clientId, blockId, update, localDate) {
      const block = assignments.find(
        (a) =>
          a.id === blockId &&
          a.clientId === clientId &&
          a.endedAt === null &&
          plans.get(a.planId)?.ownerId === coachId,
      );
      if (!block) return "notFound";
      if (
        !block.queued &&
        !lengthKeepsEnd(
          { startsOn: block.startsOn ?? null, ...update },
          localDate,
          doneSessions(block.id),
        )
      ) {
        return "tooShort";
      }
      const before = {
        lengthWeeks: block.lengthWeeks ?? null,
        lengthSessions: block.lengthSessions ?? null,
      };
      block.lengthWeeks = update.lengthWeeks;
      block.lengthSessions = update.lengthSessions;
      refillCalendar(block, before, localDate);
      return "updated";
    },
    async removeBlock(coachId, clientId, blockId) {
      const index = assignments.findIndex(
        (a) =>
          a.id === blockId &&
          a.clientId === clientId &&
          a.endedAt === null &&
          a.queued &&
          plans.get(a.planId)?.ownerId === coachId,
      );
      if (index < 0) return "notFound";
      const [block] = assignments.splice(index, 1);
      if (plans.get(block!.planId)?.forClientId === clientId) plans.delete(block!.planId);
      queuedOf(clientId, coachId).forEach((a, i) => {
        a.position = i;
      });
      return "removed";
    },
    async advanceProgram(clientId, coachId, localDate, now) {
      let changed = false;
      for (let step = 0; step <= MAX_QUEUED_BLOCKS; step++) {
        const next = queuedOf(clientId, coachId)[0];
        if (!next) break;
        const current = currentOf(clientId, coachId);
        let startsOn = localDate;
        if (current) {
          const block = {
            startsOn: current.startsOn ?? null,
            lengthWeeks: current.lengthWeeks ?? null,
            lengthSessions: current.lengthSessions ?? null,
          };
          if (!isBlockOver(block, localDate, doneSessions(current.id))) break;
          startsOn = nextBlockStart(block, localDate);
          endBlock(current, startsOn, now);
        }
        startBlock(next, startsOn, now);
        changed = true;
      }
      return changed;
    },
    async findActiveAssignment(clientId, coachId) {
      const assignment = currentOf(clientId, coachId);
      const plan = assignment && plans.get(assignment.planId);
      if (!assignment || !plan) return null;
      return {
        id: assignment.id,
        planId: assignment.planId,
        planTitle: plan.detail.title,
        sourcePlanId: plan.sourcePlanId ?? null,
        weekdays: assignment.weekdays?.length ? assignment.weekdays : plan.detail.suggestedWeekdays,
        scheduleMode: assignment.scheduleMode ?? "rotation",
        startedAt: assignment.startedAt,
        startsOn: assignment.startsOn ?? null,
        lengthWeeks: assignment.lengthWeeks ?? null,
        lengthSessions: assignment.lengthSessions ?? null,
        frequency: plan.detail.frequency,
        weeklyTargetMax: plan.detail.weeklyTargetMax,
        weeklyTarget: plan.detail.weeklyTarget,
        days: plan.detail.days.map((day) => ({
          id: day.id,
          position: day.position,
          title: day.title,
          description: day.description,
          muscleTagsOverride: [],
          exercises: day.exercises.map((pe) => ({
            restSeconds: pe.restSeconds,
            supersetGroup: pe.supersetGroup,
            primaryMuscles: pe.exercise.primaryMuscles,
            sets: pe.sets.map((s) => ({
              setType: s.setType,
              targetDurationSeconds: s.targetDurationSeconds,
            })),
          })),
        })),
      };
    },
    async latestCompletionsByDay(assignmentId) {
      const latest = new Map<string | null, string>();
      for (const s of sessions) {
        if (s.assignmentId !== assignmentId || !s.completedAt || s.deletedAt) continue;
        const key = s.planDayId ?? null;
        const prev = latest.get(key);
        if (!prev || Date.parse(s.completedAt) > Date.parse(prev)) latest.set(key, s.completedAt);
      }
      return [...latest].map(([planDayId, completedAt]) => ({
        planDayId,
        completedAt: new Date(completedAt),
      }));
    },
    async clientActivity(coachId, from, to) {
      return links
        .filter((l) => l.coachId === coachId && l.status === "active")
        .map(({ clientId }) => {
          const mine = sessions.filter((x) => x.clientId === clientId && !x.deletedAt);
          const assignment = currentOf(clientId, coachId);
          const finished = mine.filter((x) => x.completedAt).map((x) => x.localDate);
          const foodDays = new Set(
            [...foodEntries.values(), ...[...checkIns.values()].filter((c) => c.result !== null)]
              .filter(
                (e) =>
                  e.clientId === clientId &&
                  !e.deletedAt &&
                  e.localDate >= from &&
                  e.localDate <= to,
              )
              .map((e) => e.localDate),
          );
          return {
            clientId,
            hasPlan: Boolean(assignment),
            weeklyTarget: (assignment && plans.get(assignment.planId)?.detail.weeklyTarget) ?? null,
            scheduleMode: assignment?.scheduleMode ?? "rotation",
            lastScheduledDate:
              scheduled
                .filter((row) => row.assignmentId === assignment?.id)
                .map((row) => row.localDate)
                .toSorted()
                .at(-1) ?? null,
            scheduled:
              assignment?.scheduleMode === "calendar"
                ? scheduledOf(clientId, assignment.id)
                    .filter((row) => row.localDate >= from && row.localDate <= to)
                    .map(readScheduled)
                : [],
            sessions: mine
              .filter((x) => x.localDate >= from && x.localDate <= to)
              .map((x) => ({ localDate: x.localDate, completed: Boolean(x.completedAt) })),
            lastSessionDate: finished.toSorted().at(-1) ?? null,
            foodLogDays: foodDays.size,
            openPainFlags: openFlags(clientId).length,
          };
        });
    },
    async weeklyTargetFor(clientId, coachId, weekEnd) {
      if (coachId === null) return null;
      return targetForWeek(weeklyTargets.get(`${clientId}:${coachId}`) ?? [], weekEnd);
    },
    async listDigestSessions(clientId, from, to) {
      return sessions
        .filter(
          (x) =>
            x.clientId === clientId && x.id && x.record && x.localDate >= from && x.localDate <= to,
        )
        .toSorted(
          (a, b) =>
            (a.completedAt ? Date.parse(a.completedAt) : Infinity) -
              (b.completedAt ? Date.parse(b.completedAt) : Infinity) || a.id!.localeCompare(b.id!),
        )
        .map((x) => ({
          id: x.id!,
          localDate: x.localDate,
          title: x.record!.planDayTitle,
          completedAt: x.completedAt ? new Date(x.completedAt) : null,
          deleted: Boolean(x.deletedAt),
          readinessEnergy: x.record!.readinessEnergy ?? null,
          readinessSoreness: x.record!.readinessSoreness ?? null,
          sets: [...loggedSets.values()]
            .filter((set) => set.sessionId === x.id && !set.deletedAt)
            .toSorted((a, b) => a.exercisePosition - b.exercisePosition || a.position - b.position)
            .map(({ exerciseId, setType, reps, loadKg, durationSeconds }) => ({
              exerciseId,
              setType,
              reps,
              loadKg,
              durationSeconds: durationSeconds ?? null,
              exerciseName: nameOf(exerciseId),
              category: exercises.get(exerciseId)?.category ?? "strength",
            })),
          painFlags: [...notes.values()]
            .filter(
              (n) =>
                n.subjectId === x.id &&
                n.authorId === clientId &&
                n.noteKind === "pain" &&
                CLIENT_NOTE_SUBJECTS.includes(n.subject) &&
                !n.deletedAt,
            )
            .map((n) => ({ acknowledged: n.acknowledgedAt !== null })),
        }));
    },
    async listSessionHistory(clientId, before, limit, repliesBy) {
      return sessions
        .filter(
          (x) =>
            x.clientId === clientId &&
            !x.deletedAt &&
            x.id &&
            x.record &&
            x.completedAt &&
            (!before || Date.parse(x.completedAt) < before.getTime()),
        )
        .toSorted(
          (a, b) =>
            Date.parse(b.completedAt!) - Date.parse(a.completedAt!) || b.id!.localeCompare(a.id!),
        )
        .slice(0, limit)
        .map((x) => ({ ...sessionDetail(x, repliesBy), completedAt: new Date(x.completedAt!) }));
    },
    async getSessionDetail(clientId, sessionId, repliesBy) {
      const x = sessions.find((one) => one.id === sessionId && one.clientId === clientId);
      if (!x?.record) return null;
      const detail = sessionDetail(x, repliesBy);
      return x.deletedAt && detail.notes.length === 0 ? null : detail;
    },
    async listWorkingSetsBefore(clientId, exerciseIds, before) {
      const finished = new Map(
        sessions
          .filter((x) => x.clientId === clientId && !x.deletedAt && x.id && x.completedAt)
          .map((x) => [x.id!, Date.parse(x.completedAt!)]),
      );
      const ids = new Set(exerciseIds);
      return [...loggedSets.values()]
        .filter(
          (set) =>
            !set.deletedAt &&
            set.setType === "working" &&
            set.durationSeconds == null &&
            (exercises.get(set.exerciseId)?.category ?? "strength") === "strength" &&
            ids.has(set.exerciseId) &&
            (finished.get(set.sessionId) ?? Infinity) < before.getTime(),
        )
        .map(({ exerciseId, setType, reps, loadKg }) => ({ exerciseId, setType, reps, loadKg }));
    },
    async listSessionsBetween(clientId, from, to) {
      return sessions
        .filter(
          (s) =>
            s.clientId === clientId && !s.deletedAt && s.localDate >= from && s.localDate <= to,
        )
        .map((s) => ({ localDate: s.localDate, completed: Boolean(s.completedAt) }));
    },
    async countFinishedSessions(clientId, from) {
      return sessions.filter(
        (s) =>
          s.clientId === clientId &&
          !s.deletedAt &&
          s.completedAt &&
          (from === undefined || s.localDate >= from),
      ).length;
    },
    async listFinishedSessionDates(clientId) {
      return sessions
        .filter((s) => s.clientId === clientId && !s.deletedAt && s.completedAt)
        .map((s) => s.localDate);
    },
    async listWeeklyTargetChanges(clientId, coachId) {
      if (coachId === null) return [];
      return [...(weeklyTargets.get(`${clientId}:${coachId}`) ?? [])].toSorted((a, b) =>
        a.effectiveFrom.localeCompare(b.effectiveFrom),
      );
    },
    async listProgressSessions(clientId) {
      return sessions
        .filter((x) => x.clientId === clientId && !x.deletedAt && x.completedAt)
        .toSorted(
          (a, b) =>
            Date.parse(a.completedAt!) - Date.parse(b.completedAt!) ||
            (a.id ?? "").localeCompare(b.id ?? ""),
        )
        .map((x) => ({
          id: x.id ?? `session-${x.localDate}`,
          localDate: x.localDate,
          sets: x.id
            ? [...loggedSets.values()]
                .filter((set) => set.sessionId === x.id && !set.deletedAt)
                .toSorted(
                  (a, b) => a.exercisePosition - b.exercisePosition || a.position - b.position,
                )
                .map(({ exerciseId, setType, reps, loadKg, durationSeconds }) => {
                  const ex = exercises.get(exerciseId);
                  return {
                    exerciseId,
                    exerciseName: nameOf(exerciseId),
                    primaryMuscles: ex?.primaryMuscles ?? [],
                    category: ex?.category ?? "strength",
                    setType,
                    reps,
                    loadKg,
                    durationSeconds: durationSeconds ?? null,
                  };
                })
            : [],
        }));
    },
    async coachCounts(coachId, from, to) {
      const activeIds = new Set(
        links.filter((l) => l.coachId === coachId && l.status === "active").map((l) => l.clientId),
      );
      return {
        activeClients: activeIds.size,
        plans: [...plans.values()].filter((p) => p.ownerId === coachId && !p.forClientId).length,
        clientWorkouts: sessions.filter(
          (s) =>
            activeIds.has(s.clientId) &&
            !s.deletedAt &&
            s.completedAt &&
            s.localDate >= from &&
            s.localDate <= to,
        ).length,
      };
    },
    async listActiveClients(coachId) {
      return links
        .filter((l) => l.coachId === coachId && l.status === "active")
        .map((l) => users.get(l.clientId))
        .filter((u): u is UserRecord => u !== undefined)
        .toSorted((a, b) => a.displayName.localeCompare(b.displayName))
        .map(({ id, displayName, unitPreference }) => ({
          id,
          displayName:
            displayName ||
            invites.findLast((i) => i.coachId === coachId && i.acceptedByUserId === id)
              ?.clientName ||
            "",
          unitPreference,
          hasPlan: assignments.some(
            (a) => a.clientId === id && isCurrent(a) && plans.get(a.planId)?.ownerId === coachId,
          ),
        }));
    },
    async getNutritionTargets(clientId, coachId, localDate) {
      const clientTargets = nutritionTargets.get(`${clientId}:${coachId}`) ?? [];
      const hasWorkout = sessions.some(
        (s) => s.clientId === clientId && s.localDate === localDate && !s.deletedAt,
      );
      const calendar =
        coachId === null
          ? undefined
          : assignments.find(
              (a) =>
                a.clientId === clientId &&
                isCurrent(a) &&
                coachOf(a) === coachId &&
                a.scheduleMode === "calendar",
            );
      const isScheduled =
        calendar !== undefined &&
        scheduledOf(clientId, calendar.id)
          .map(readScheduled)
          .some((row) => row.localDate === localDate && row.planDayId !== null);
      const resolved = resolveNutritionDay({
        localDate,
        sessionDates: hasWorkout ? [localDate] : [],
        scheduledDates: isScheduled ? [localDate] : [],
        targets: clientTargets,
      });
      return {
        date: localDate,
        hasWorkout,
        scheduled: isScheduled,
        dayType: resolved.dayType,
        training: resolved.trainingTarget,
        rest: resolved.restTarget,
        activeTarget: resolved.activeTarget,
        level:
          (coachId !== null && nutritionLevels.get(`${clientId}:${coachId}`)) ||
          DEFAULT_NUTRITION_LEVEL,
        picks: mealPicks
          .filter((pick) => pick.clientId === clientId && pick.coachId === coachId)
          .map(({ clientId: _c, coachId: _o, ...pick }) => pick),
      };
    },
    async setNutritionLevel(clientId, coachId, level) {
      nutritionLevels.set(`${clientId}:${coachId}`, level);
    },
    async addMealPick(clientId, coachId, input, max) {
      const mine = mealPicks.filter((p) => p.clientId === clientId && p.coachId === coachId);
      if (mine.length >= max) return null;
      const pick = {
        id: uuidv7(),
        name: input.name,
        kcal: input.kcal,
        proteinG: roundGrams(input.proteinG),
        carbsG: roundGrams(input.carbsG),
        fatG: roundGrams(input.fatG),
      };
      mealPicks.push({ ...pick, clientId, coachId });
      return pick;
    },
    async deleteMealPick(clientId, coachId, pickId) {
      const index = mealPicks.findIndex(
        (pick) => pick.id === pickId && pick.clientId === clientId && pick.coachId === coachId,
      );
      if (index < 0) return false;
      mealPicks.splice(index, 1);
      return true;
    },
    async listRecentFood(clientId, from, to, limit) {
      return [...foodEntries.values()]
        .filter(
          (e) =>
            e.clientId === clientId &&
            !e.deletedAt &&
            e.name !== null &&
            e.localDate >= from &&
            e.localDate <= to,
        )
        .toSorted((a, b) => b.localDate.localeCompare(a.localDate) || b.id.localeCompare(a.id))
        .slice(0, limit)
        .map((e) => ({
          name: e.name ?? "",
          localDate: e.localDate,
          loggedAt: new Date(uuidv7Time(e.id) ?? Date.parse(e.updatedAt)).toISOString(),
          kcal: e.kcal,
          proteinG: e.proteinG,
          carbsG: e.carbsG,
          fatG: e.fatG,
        }));
    },
    async listCheckIns(clientId, from, to) {
      return latestCheckInPerDate(
        [...checkIns.values()].filter(
          (c) => c.clientId === clientId && c.localDate >= from && c.localDate <= to,
        ),
      ).map(strip);
    },
    async syncCheckIn(clientId, record) {
      const existing = checkIns.get(record.id);
      if (existing && existing.clientId !== clientId) return "forbidden";
      if (!incomingWins(existing ?? null, record.updatedAt)) return "stale";
      checkIns.set(record.id, {
        ...record,
        updatedAt: new Date(record.updatedAt).toISOString(),
        clientId,
      });
      return "applied";
    },
    async setNutritionTargets(clientId, coachId, input) {
      const key = `${clientId}:${coachId}`;
      const list = [...(nutritionTargets.get(key) ?? [])];
      const entries: { dayType: DayType; macros: NutritionMacros }[] = [];
      if (input.training) entries.push({ dayType: "training", macros: input.training });
      if (input.rest) entries.push({ dayType: "rest", macros: input.rest });

      for (const { dayType, macros } of entries) {
        const idx = list.findIndex(
          (t) => t.dayType === dayType && t.effectiveFrom === input.effectiveFrom,
        );
        const record: NutritionTargetRecord = {
          id: idx >= 0 ? list[idx]!.id : uuidv7(),
          dayType,
          effectiveFrom: input.effectiveFrom,
          kcal: macros.kcal,
          proteinG: Math.round(macros.proteinG * 10) / 10,
          carbsG: Math.round(macros.carbsG * 10) / 10,
          fatG: Math.round(macros.fatG * 10) / 10,
        };
        if (idx >= 0) list[idx] = record;
        else list.push(record);
      }
      nutritionTargets.set(key, list);
      return store.getNutritionTargets(clientId, coachId, input.effectiveFrom);
    },
    async listFoodEntries(clientId, from, to) {
      return [...foodEntries.values()]
        .filter(
          (e) =>
            e.clientId === clientId && !e.deletedAt && e.localDate >= from && e.localDate <= to,
        )
        .toSorted((a, b) => a.localDate.localeCompare(b.localDate) || a.id.localeCompare(b.id))
        .map(strip);
    },
    async listFavoriteMeals(clientId) {
      return [...favoriteMeals.values()]
        .filter((f) => f.clientId === clientId && !f.deletedAt)
        .toSorted((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
        .map(strip);
    },
    async syncFoodEntry(clientId, record) {
      return lww(foodEntries, clientId, record);
    },
    async syncFavoriteMeal(clientId, record) {
      return lww(favoriteMeals, clientId, record);
    },
    async listExerciseAvailability(clientId) {
      const mineSessions = new Set(
        sessions.filter((x) => x.clientId === clientId && !x.deletedAt).map((x) => x.id),
      );
      const rows = [...availability.values()].filter((row) => row.clientId === clientId);
      const known = gymIdsOf(clientId);
      const ids = new Set([
        ...[...plans.entries()]
          .filter(
            ([id, plan]) =>
              plan.forClientId === clientId ||
              assignments.some((a) => a.planId === id && a.clientId === clientId),
          )
          .map(([, plan]) => plan)
          .flatMap((plan) => plan.detail.days.flatMap((d) => d.exercises.map((e) => e.exerciseId))),
        ...[...loggedSets.values()]
          .filter((set) => !set.deletedAt && mineSessions.has(set.sessionId))
          .map((set) => set.exerciseId),
        ...rows.map((row) => row.exerciseId),
      ]);
      const list = [...ids]
        .flatMap((id) => {
          const exercise = exercises.get(id);
          if (!exercise) return [];
          const row = availability.get(`${clientId}:${id}`);
          const sets = row ? cleanGymSets(row, known) : { gymIds: [], notGymIds: [] };
          return [
            {
              exerciseId: id,
              name: exercise.name,
              primaryMuscles: exercise.primaryMuscles,
              gymIds: sets.gymIds,
              notGymIds: sets.notGymIds,
              updatedAt: row ? row.updatedAt : null,
            },
          ];
        })
        .toSorted(
          (a, b) => a.name.localeCompare(b.name) || a.exerciseId.localeCompare(b.exerciseId),
        );
      return {
        gyms: gyms
          .filter((gym) => gym.userId === clientId)
          .map((gym) => ({ id: gym.id, name: gym.name })),
        exercises: list,
      };
    },
    async listGymIds(userId) {
      return gymIdsOf(userId);
    },
    async syncExerciseAvailability(clientId, record, knownGymIds) {
      const exercise = exercises.get(record.exerciseId);
      if (!exercise) return "forbidden";
      if (
        exercise.ownerCoachId !== null &&
        exercise.ownerCoachId !== clientId &&
        !links.some(
          (l) =>
            l.coachId === exercise.ownerCoachId &&
            l.clientId === clientId &&
            l.status !== "invited",
        )
      ) {
        return "forbidden";
      }
      const key = `${clientId}:${record.exerciseId}`;
      if (!incomingWins(availability.get(key) ?? null, record.updatedAt)) return "stale";
      availability.set(key, {
        exerciseId: record.exerciseId,
        ...cleanGymSets(record, knownGymIds),
        updatedAt: new Date(record.updatedAt).toISOString(),
        clientId,
      });
      return "applied";
    },
    async createGym(userId, name, max) {
      const mine = gyms.filter((gym) => gym.userId === userId);
      if (mine.length >= max) return "full";
      if (mine.some((gym) => sameGymName(gym.name, name))) return "duplicate";
      const gym = { id: uuidv7(), userId, name };
      gyms.push(gym);
      return { id: gym.id, name };
    },
    async renameGym(userId, gymId, name) {
      const gym = gyms.find((g) => g.id === gymId && g.userId === userId);
      if (!gym) return "notFound";
      if (gyms.some((g) => g.userId === userId && g.id !== gymId && sameGymName(g.name, name))) {
        return "duplicate";
      }
      gym.name = name;
      return { id: gym.id, name };
    },
    async deleteGym(userId, gymId) {
      const index = gyms.findIndex((g) => g.id === gymId && g.userId === userId);
      if (index < 0) return false;
      gyms.splice(index, 1);
      return true;
    },
    async getWorkoutDay(clientId, dayId) {
      // Any of the client's current plans (one per coach), as the Prisma store.
      const assignment = assignments.find(
        (a) =>
          a.clientId === clientId &&
          isCurrent(a) &&
          plans.get(a.planId)?.detail.days.some((d) => d.id === dayId),
      );
      const plan = assignment && plans.get(assignment.planId);
      const day = plan?.detail.days.find((d) => d.id === dayId);
      if (!assignment || !day) return null;
      const mine = new Set(
        sessions
          .filter((x) => x.clientId === clientId && !x.deletedAt && x.completedAt)
          .map((x) => x.id),
      );
      const previousSets = day.exercises.flatMap((pe) => {
        const sets = [...loggedSets.values()].filter(
          (set) => set.exerciseId === pe.exerciseId && !set.deletedAt && mine.has(set.sessionId),
        );
        const latest = sets.toSorted((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
        return sets
          .filter((set) => set.sessionId === latest?.sessionId)
          .map(
            ({
              exerciseId,
              sessionId,
              position,
              setType,
              reps,
              loadKg,
              durationSeconds,
              exercisePosition,
              prescribedLoadKg,
              prescribedRepMin,
              prescribedRepMax,
              swappedFromExerciseId,
              completedAt,
            }) => ({
              exerciseId,
              sessionId,
              position,
              setType,
              reps,
              loadKg,
              durationSeconds: durationSeconds ?? null,
              prescribedLoadKg,
              prescribedRepMin,
              prescribedRepMax,
              swappedFromExerciseId,
              pain: [...notes.values()].some(
                (note) =>
                  note.authorId === clientId &&
                  note.noteKind === "pain" &&
                  !note.deletedAt &&
                  note.subjectId === sessionId &&
                  (note.subjectPosition === null || note.subjectPosition === exercisePosition),
              ),
              completedAt,
            }),
          );
      });
      const pool = [...exercises.values()]
        .filter((e) => (e.ownerCoachId === null && !e.retiredAt) || e.ownerCoachId === clientId)
        .map(
          ({
            id,
            name,
            category,
            equipment,
            primaryMuscles,
            imagePath,
            videoUrl,
            animationClip,
            defaultCues,
          }) => ({
            id,
            name,
            category: category ?? "strength",
            equipment,
            primaryMuscles,
            imagePath,
            videoUrl,
            animationClip,
            defaultCues,
          }),
        );
      const alternatives = day.exercises.map((pe) =>
        swapSuggestions(
          {
            id: pe.exerciseId,
            primaryMuscles: pe.exercise.primaryMuscles,
            category: pe.exercise.category,
          },
          pool,
        ).map(({ category: _category, ...option }) => option),
      );
      const ids = new Set([
        ...day.exercises.map((pe) => pe.exerciseId),
        ...alternatives.flat().map((a) => a.id),
      ]);
      // Most reps at each load, and the most within 1 to 12 reps, like the Prisma store.
      const best = new Map<string, { exerciseId: string; loadKg: number; reps: number }>();
      for (const set of loggedSets.values()) {
        if (set.deletedAt || !mine.has(set.sessionId) || !ids.has(set.exerciseId)) continue;
        if (
          set.setType !== "working" ||
          set.reps < 1 ||
          set.durationSeconds != null ||
          (exercises.get(set.exerciseId)?.category ?? "strength") !== "strength"
        ) {
          continue;
        }
        for (const cap of [Infinity, E1RM_MAX_REPS]) {
          if (set.reps > cap) continue;
          const key = `${set.exerciseId}:${set.loadKg}:${cap}`;
          if ((best.get(key)?.reps ?? 0) < set.reps) {
            best.set(key, { exerciseId: set.exerciseId, loadKg: set.loadKg, reps: set.reps });
          }
        }
      }
      return {
        assignmentId: assignment.id,
        dayId: day.id,
        title: day.title,
        description: day.description,
        exercises: day.exercises.map((pe, index) => ({
          position: pe.position,
          exerciseId: pe.exerciseId,
          name: pe.exercise.name,
          category: pe.exercise.category,
          equipment: pe.exercise.equipment,
          trackingMode: pe.trackingMode ?? null,
          section: pe.section ?? null,
          activeRest: pe.activeRest ?? false,
          imagePath: pe.exercise.imagePath,
          videoUrl: pe.exercise.videoUrl,
          animationClip: pe.exercise.animationClip,
          primaryMuscles: pe.exercise.primaryMuscles,
          secondaryMuscles: pe.exercise.secondaryMuscles,
          cues: pe.cues.length > 0 ? pe.cues : pe.exercise.defaultCues,
          restSeconds: pe.restSeconds,
          supersetGroup: pe.supersetGroup,
          alternatives: alternatives[index]!,
          sets: pe.sets.map(({ id: _id, ...set }) => set),
        })),
        previousSets,
        recordSets: [
          ...new Map(
            [...best.values()].map((set) => [`${set.exerciseId}:${set.loadKg}:${set.reps}`, set]),
          ).values(),
        ],
      };
    },
    async listOpenWorkouts(clientId, since, known) {
      const mine = sessions.flatMap(({ clientId: owner, record }) =>
        owner === clientId && record ? [record] : [],
      );
      const open = mine
        .filter((x) => !x.completedAt && !x.deletedAt && new Date(x.startedAt) >= since)
        .toSorted((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
      const picked = new Set([mine.find((x) => x.id === known), open]);
      return [...picked].flatMap((session) =>
        session
          ? { session, sets: [...loggedSets.values()].filter((x) => x.sessionId === session.id) }
          : [],
      );
    },

    async syncWorkoutSession(clientId, record) {
      const existing = sessions.find((x) => x.id === record.id);
      if (existing && existing.clientId !== clientId) return "forbidden";
      if (existing?.record && !incomingWins(existing.record, record.updatedAt)) return "stale";
      if (existing?.completedAt && (!record.completedAt || record.deletedAt)) return "stale";
      if (existing?.deletedAt && !record.completedAt && !record.deletedAt) return "stale";
      const assignment = assignments.find(
        (a) => a.id === record.assignmentId && a.clientId === clientId,
      );
      const planDayOk =
        assignment &&
        plans.get(assignment.planId)?.detail.days.some((d) => d.id === record.planDayId);
      const scheduledOk =
        assignment &&
        scheduled.some(
          (r) => r.id === record.scheduledWorkoutId && r.assignmentId === assignment.id,
        );
      const stored = {
        ...record,
        assignmentId: assignment ? assignment.id : null,
        planDayId: planDayOk ? record.planDayId : null,
        // Undefined from older builds leaves the stored link as it is.
        scheduledWorkoutId:
          record.scheduledWorkoutId === undefined
            ? (existing?.scheduledWorkoutId ?? null)
            : scheduledOk
              ? record.scheduledWorkoutId
              : null,
        // A device on a build from before the pulse leaves the stored readiness as it is.
        readinessEnergy: record.readinessEnergy ?? existing?.record?.readinessEnergy ?? null,
        readinessSoreness: record.readinessSoreness ?? existing?.record?.readinessSoreness ?? null,
      };
      const row: MemorySession = {
        id: record.id,
        record: stored,
        clientId,
        localDate: record.localDate,
        deletedAt: record.deletedAt,
        assignmentId: stored.assignmentId,
        planDayId: stored.planDayId,
        scheduledWorkoutId: stored.scheduledWorkoutId,
        completedAt: record.completedAt,
        completedReceivedAt:
          record.completedAt === null
            ? null
            : (existing?.completedReceivedAt ?? new Date().toISOString()),
      };
      if (existing) Object.assign(existing, row);
      else sessions.push(row);
      if (stored.scheduledWorkoutId) {
        const target = scheduled.find((r) => r.id === stored.scheduledWorkoutId);
        if (target) {
          const earliest = sessions
            .filter((x) => x.scheduledWorkoutId === stored.scheduledWorkoutId && !x.deletedAt)
            .toSorted(
              (a, b) =>
                (a.record?.startedAt ?? a.localDate).localeCompare(
                  b.record?.startedAt ?? b.localDate,
                ) || (a.id ?? "").localeCompare(b.id ?? ""),
            )[0];
          if (earliest) {
            if (target.localDate !== earliest.localDate) {
              if ((target.originalLocalDate ?? null) === null) {
                target.originalLocalDate = target.localDate;
              }
              target.localDate = earliest.localDate;
            }
          } else if (target.originalLocalDate) {
            target.localDate = target.originalLocalDate;
            target.originalLocalDate = null;
          }
        }
      }
      return "applied";
    },
    async syncLoggedSet(clientId, record) {
      const session = sessions.find((x) => x.id === record.sessionId);
      if (!session) return "retry";
      const visible = (exerciseId: string) => {
        const exercise = exercises.get(exerciseId);
        if (!exercise) return false;
        if (exercise.ownerCoachId === null || exercise.ownerCoachId === clientId) return true;
        return assignments.some(
          (a) =>
            a.clientId === clientId &&
            plans
              .get(a.planId)
              ?.detail.days.some((d) => d.exercises.some((e) => e.exerciseId === exerciseId)),
        );
      };
      const ok =
        visible(record.exerciseId) &&
        (record.swappedFromExerciseId === null || visible(record.swappedFromExerciseId));
      if (session.clientId !== clientId || !ok) return "forbidden";
      const existing = loggedSets.get(record.id);
      if (existing && existing.sessionId !== record.sessionId) return "forbidden";
      if (existing && !incomingWins(existing, record.updatedAt)) return "stale";
      const twin = [...loggedSets.values()].some(
        (set) =>
          set.id !== record.id &&
          set.sessionId === record.sessionId &&
          set.exercisePosition === record.exercisePosition &&
          set.position === record.position &&
          set.deletedAt === null,
      );
      if (removedAfterFinish(record, session.completedAt) && !twin) return "stale";
      loggedSets.set(record.id, { ...record });
      return "applied";
    },
    async syncNote(clientId, record) {
      const session = sessions.find((x) => x.id === record.subjectId);
      if (!session) return "retry";
      if (session.clientId !== clientId) return "forbidden";
      const existing = notes.get(record.id);
      if (existing && (existing.authorId !== clientId || existing.subjectId !== record.subjectId)) {
        return "forbidden";
      }
      if (existing && !incomingWins(existing, record.updatedAt)) return "stale";
      notes.set(record.id, {
        ...record,
        subjectName: record.subjectName || null,
        authorId: clientId,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        acknowledgedAt: existing?.acknowledgedAt ?? null,
      });
      return "applied";
    },
    async acknowledgePainFlag(clientId, noteId, now) {
      const note = notes.get(noteId);
      if (!note || note.authorId !== clientId || note.noteKind !== "pain" || note.deletedAt) {
        return null;
      }
      note.acknowledgedAt ??= now.toISOString();
      return new Date(note.acknowledgedAt);
    },
    async replyToNote(coachId, clientId, noteId, body, now) {
      const note = notes.get(noteId);
      if (!note || note.authorId !== clientId || note.deletedAt) return null;
      const last = replies.find((r) => r.noteId === noteId && r.coachId === coachId) ?? null;
      const before = note.acknowledgedAt ? new Date(note.acknowledgedAt) : null;
      removeWhere(replies, (r) => r === last);
      const reply = { id: uuidv7(), coachId, coachName: userName(coachId), body, createdAt: now };
      replies.push({ ...reply, noteId, seenAt: null });
      if (note.noteKind === "pain" && (!before || isAcknowledgedBy(last, before))) {
        note.acknowledgedAt = now.toISOString();
      }
      return { reply, acknowledgedAt: note.acknowledgedAt ? new Date(note.acknowledgedAt) : null };
    },
    async removeReply(coachId, clientId, noteId) {
      const note = notes.get(noteId);
      if (!note || note.authorId !== clientId || note.deletedAt) return null;
      const at = note.acknowledgedAt ? new Date(note.acknowledgedAt) : null;
      const reply = replies.find((r) => r.noteId === noteId && r.coachId === coachId);
      if (!reply) return at;
      removeWhere(replies, (r) => r === reply);
      if (!isAcknowledgedBy(reply, at)) return at;
      note.acknowledgedAt = null;
      return null;
    },
    async listUnseenReplies(clientId, since) {
      return replies.toReversed().flatMap(({ noteId, seenAt, ...reply }) => {
        const note = notes.get(noteId);
        const session = sessions.find((x) => x.id === note?.subjectId);
        if (!note || note.authorId !== clientId || note.deletedAt || !session) return [];
        if (seenAt !== null || reply.createdAt < since) return [];
        return [
          {
            ...reply,
            note: {
              kind: note.noteKind,
              body: note.body,
              subjectName: note.subjectName,
              wholeWorkout: note.subject === "session",
            },
            session: {
              id: session.id!,
              localDate: session.localDate,
              title: session.record?.planDayTitle ?? null,
            },
          },
        ];
      });
    },
    async markReplySeen(clientId, replyId, now) {
      const reply = replies.find((r) => r.id === replyId);
      if (!reply || notes.get(reply.noteId)?.authorId !== clientId) return false;
      reply.seenAt ??= now;
      return true;
    },
    async listOpenPainFlags(clientId) {
      return openFlags(clientId).flatMap((n) => {
        const session = sessions.find((x) => x.id === n.subjectId && x.clientId === clientId);
        if (!session) return [];
        return [
          {
            id: n.id,
            body: n.body,
            createdAt: new Date(n.createdAt),
            wholeWorkout: n.subject === "session",
            subjectName: n.subjectName,
            localDate: session.localDate,
            sessionTitle: session.record?.planDayTitle ?? null,
          },
        ];
      });
    },
  };
  return {
    store,
    users,
    links,
    invites,
    /** Each coach's plan; free when not set. */
    coachPlans,
    exercises,
    plans,
    sessions,
    nutritionTargets,
    assignments,
    scheduled,
    foodEntries,
    favoriteMeals,
    nutritionLevels,
    mealPicks,
    checkIns,
    loggedSets,
    notes,
    availability,
    gyms,
  };
}

export const COACH_A = "0193a8f0-0000-7000-8000-00000000000a";
export const COACH_B = "0193a8f0-0000-7000-8000-00000000000b";
export const CLIENT_1 = "0193a8f0-0000-7000-8000-000000000001";
export const CLIENT_2 = "0193a8f0-0000-7000-8000-000000000002";
