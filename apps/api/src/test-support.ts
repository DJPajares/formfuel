// Test helpers: a local signing key standing in for Supabase's, and an in-memory store.
import {
  E1RM_MAX_REPS,
  incomingWins,
  type LoggedSetRecord,
  resolveTrainingWith,
  swapSuggestions,
  CLIENT_NOTE_SUBJECTS,
  targetForWeek,
  uuidv7,
  type WeeklyTargetChangeRecord,
  type WorkoutNoteRecord,
  type WorkoutSessionRecord,
} from "@formfuel/shared";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import type { Services } from "./services";
import {
  type CalendarService,
  type ScheduledWorkoutRecord,
  toScheduledRecord,
} from "./services/calendar";
import type { DayInput, PlanDayRecord } from "./services/plan-days";
import { createTokenVerifier } from "./auth/verify-token";
import {
  definedFields,
  type ExerciseRecord,
  isAcknowledgedBy,
  removedAfterFinish,
  type Store,
  type UserRecord,
  type NoteReplyRecord,
  type SessionDetailRecord,
} from "./store";

/** For tests on the in-memory store: an area that has moved to a service needs a real database. */
export const noServices = new Proxy({} as Services, {
  get: (_services, area) =>
    new Proxy(
      {},
      {
        get() {
          throw new Error(`The ${String(area)} service needs a database: use test-database.ts.`);
        },
      },
    ),
});

/** As noServices, but with these ones, or only the parts of them a test reaches. */
export const onlyServices = (some: { [Area in keyof Services]?: Partial<Services[Area]> }) =>
  new Proxy(noServices, {
    get: (services, area) => Reflect.get(area in some ? some : services, area),
  });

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
  /** A client's calendar, kept out of the library. */
  forClientId: string;
  days: PlanDayRecord[];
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
  startedAt: Date;
  endedAt: Date | null;
  startsOn?: string | null;
  endedOn?: string | null;
}

/** The client's current calendar: not ended. */
const isCurrent = (a: MemoryAssignment) => a.endedAt === null;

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
  const assignments: MemoryAssignment[] = [];
  const scheduled: MemoryScheduled[] = [];
  const readScheduled = (row: MemoryScheduled): ScheduledWorkoutRecord => {
    const assignment = assignments.find((a) => a.id === row.assignmentId);
    const day = plans.get(assignment?.planId ?? "")?.days.find((d) => d.id === row.planDayId);
    return toScheduledRecord({
      id: row.id,
      assignmentId: row.assignmentId,
      planDayId: day?.id ?? null,
      dayTitle: row.dayTitle,
      localDate: row.localDate,
      originalLocalDate: row.originalLocalDate ?? null,
      clientMovedFrom: row.clientMovedFrom ?? null,
      planDay: day ?? null,
      sessions: sessions
        .filter((x) => x.scheduledWorkoutId === row.id && !x.deletedAt)
        .toSorted((a, b) =>
          (a.record?.startedAt ?? a.localDate).localeCompare(b.record?.startedAt ?? b.localDate),
        )
        .map((x) => ({
          localDate: x.localDate,
          completedAt: x.completedAt ? new Date(x.completedAt) : null,
        })),
    });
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
  const loggedSets = new Map<string, LoggedSetRecord>();
  /** Where a client can do an exercise, by `${clientId}:${exerciseId}`. */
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

  /** Whose plan an assignment follows, as the database's Assignment.coachId. */
  const coachOf = (a: MemoryAssignment) => plans.get(a.planId)?.ownerId;
  /** The client's current assignment from `coachId`: one per coach (as the unique index). */
  const currentOf = (clientId: string, coachId: string | null) =>
    assignments.find((a) => a.clientId === clientId && isCurrent(a) && coachOf(a) === coachId);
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
  const store: Store = {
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
    async updateUser(id, update) {
      const user = { ...readUser(id)!, ...definedFields(update) };
      users.set(id, user);
      return user;
    },
    async deleteUser(id, now) {
      const planUses = (planId: string, exerciseId: string) =>
        plans.get(planId)?.days.some((d) => d.exercises.some((e) => e.exerciseId === exerciseId));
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
      removeRows(weeklyTargets, (_, key) => key.split(":").includes(id));
      removeRows(notes, (note) => note.authorId === id);
      removeWhere(links, (link) => mine(link) || link.coachId === id);
      trainingWithIds.delete(id);
      for (const [clientId, coachId] of trainingWithIds) {
        if (coachId === id) trainingWithIds.delete(clientId);
      }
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
    async clientActivity(coachId, from, to) {
      return links
        .filter((l) => l.coachId === coachId && l.status === "active")
        .map(({ clientId }) => {
          const mine = sessions.filter((x) => x.clientId === clientId && !x.deletedAt);
          const assignment = currentOf(clientId, coachId);
          const finished = mine.filter((x) => x.completedAt).map((x) => x.localDate);
          return {
            clientId,
            hasPlan: Boolean(assignment),
            lastScheduledDate:
              scheduled
                .filter((row) => row.assignmentId === assignment?.id)
                .map((row) => row.localDate)
                .toSorted()
                .at(-1) ?? null,
            scheduled: assignment
              ? scheduledOf(clientId, assignment.id)
                  .filter((row) => row.localDate >= from && row.localDate <= to)
                  .map(readScheduled)
              : [],
            sessions: mine
              .filter((x) => x.localDate >= from && x.localDate <= to)
              .map((x) => ({ localDate: x.localDate, completed: Boolean(x.completedAt) })),
            lastSessionDate: finished.toSorted().at(-1) ?? null,
            // Food is in the nutrition service; food.test.ts tests this count.
            foodLogDays: 0,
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
          displayName,
          unitPreference,
          hasPlan: assignments.some(
            (a) => a.clientId === id && isCurrent(a) && plans.get(a.planId)?.ownerId === coachId,
          ),
        }));
    },
    async getWorkoutDay(clientId, dayId) {
      // Any of the client's current plans (one per coach), as the Prisma store.
      const assignment = assignments.find(
        (a) =>
          a.clientId === clientId &&
          isCurrent(a) &&
          plans.get(a.planId)?.days.some((d) => d.id === dayId),
      );
      const plan = assignment && plans.get(assignment.planId);
      const day = plan?.days.find((d) => d.id === dayId);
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
        assignment && plans.get(assignment.planId)?.days.some((d) => d.id === record.planDayId);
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
              ?.days.some((d) => d.exercises.some((e) => e.exerciseId === exerciseId)),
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
  /** Starts the client's calendar from this coach with these days on it, on no dates yet. */
  const follow = (clientId: string, coachId: string, days: DayInput[], startedAt = new Date()) => {
    const planId = uuidv7();
    const stored = days.map((day, position) => ({
      ...day,
      id: uuidv7(),
      position,
      exercises: day.exercises.map((ex, exPosition) => ({
        id: uuidv7(),
        position: exPosition,
        exerciseId: ex.exerciseId,
        supersetGroup: ex.supersetGroup ?? null,
        restSeconds: ex.restSeconds,
        trackingMode: ex.trackingMode ?? null,
        section: ex.section ?? null,
        activeRest: ex.activeRest ?? false,
        cues: ex.cues,
        exercise: toPublicExercise(exercises.get(ex.exerciseId)!),
        sets: ex.sets.map((set, setPosition) => ({
          ...set,
          id: uuidv7(),
          position: setPosition,
          targetDurationSeconds: set.targetDurationSeconds ?? null,
        })),
      })),
    }));
    plans.set(planId, { ownerId: coachId, forClientId: clientId, days: stored });
    const id = uuidv7();
    assignments.push({ id, planId, clientId, startedAt, endedAt: null });
    return { id, days: stored };
  };
  /** The calendar service's reads that handlers of areas not moved yet need. */
  const inRange = (rows: MemoryScheduled[], from: string, to: string) =>
    rows.filter((row) => row.localDate >= from && row.localDate <= to).map(readScheduled);
  const calendar: Pick<CalendarService, "idOf" | "list" | "listPast"> = {
    idOf: async (clientId, plannerId) => currentOf(clientId, plannerId)?.id ?? null,
    list: async (calendarId, { from, to } = { from: "", to: "~" }) =>
      inRange(
        scheduled.filter((row) => row.assignmentId === calendarId),
        from,
        to,
      ),
    listPast: async (clientId, plannerId, from, to) =>
      inRange(
        scheduledOf(clientId, null).filter(
          (row) => coachOf(assignments.find((a) => a.id === row.assignmentId)!) === plannerId,
        ),
        from,
        to,
      ),
  };
  return {
    store,
    users,
    links,
    /** Whose plan each client chose to train with. */
    trainingWithIds,
    follow,
    calendar,
    /** Adds to the weekly target history that plans kept before the calendar. */
    recordTarget,
    exercises,
    plans,
    sessions,
    assignments,
    scheduled,
    loggedSets,
    notes,
  };
}

export const COACH_A = "0193a8f0-0000-7000-8000-00000000000a";
export const COACH_B = "0193a8f0-0000-7000-8000-00000000000b";
export const CLIENT_1 = "0193a8f0-0000-7000-8000-000000000001";
export const CLIENT_2 = "0193a8f0-0000-7000-8000-000000000002";
