import type {
  GymFinding,
  PersonalRecord,
  PreviousSet,
  RecordSet,
  SetType,
  SetValues,
  SwapOption,
  WorkoutDayRecord,
} from "@formfuel/shared";
import {
  addGymFinding,
  categoriesOf,
  newPersonalRecords,
  REST_EXTEND_SECONDS,
  uuidv7,
  withCategories,
  workoutMilestone,
} from "@formfuel/shared";
import { db, enqueue, type LocalLoggedSet, type LocalWorkoutSession, type RestTimer } from "./db";
import { readCache } from "./food";
import { requestSync } from "./sync";

// Live workout logging on the device (PRD §9, §20.1). Every tap writes to IndexedDB and queues
// the record in one transaction; the screen reads only the local store and never waits on the
// network. Sessions and sets sync in the background through `POST /sync`.

/** What live mode needs to start a session from a plan day. */
export interface SessionStart {
  assignmentId: string;
  dayId: string;
  title: string;
  /** The calendar workout it was started from, if any (PRD §8.3). */
  scheduledWorkoutId?: string | null;
}

/** What the client answered on the overview before starting, all of it optional (PRD §16). */
export interface BeforeStart {
  /** The gym picked, null for somewhere else. Not there: not picked. */
  gymId?: string | null;
  readinessEnergy: number | null;
  readinessSoreness: number | null;
}

/** The planned set a logged set copies its prescription from (PRD §5). */
export interface PlannedSet {
  position: number;
  setType: SetType;
  repMin: number;
  repMax: number;
  targetLoadKg: number | null;
  targetRir: number | null;
  targetDurationSeconds?: number | null;
}

async function writeSession(session: LocalWorkoutSession) {
  await db.transaction("rw", db.workoutSessions, db.outbox, async () => {
    await db.workoutSessions.put(session);
    await enqueue("workoutSession", session.id, session.clientId);
  });
  requestSync();
}

async function writeSet(set: LocalLoggedSet) {
  await db.transaction("rw", db.loggedSets, db.outbox, async () => {
    await db.loggedSets.put(set);
    await enqueue("loggedSet", set.id, set.clientId);
  });
  requestSync();
}

/** The user's unfinished session, if any: the most recently started one. */
export async function activeSession(clientId: string): Promise<LocalWorkoutSession | undefined> {
  const rows = await db.workoutSessions.where({ clientId }).toArray();
  return rows
    .filter((row) => row.completedAt === null && row.deletedAt === null)
    .toSorted((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
}

/** Starts a session for a plan day on today's local date. Returns its id. */
export async function startSession(
  clientId: string,
  day: SessionStart,
  localDate: string,
  initialFocus = 0,
  { gymId, readinessEnergy, readinessSoreness }: BeforeStart = {
    readinessEnergy: null,
    readinessSoreness: null,
  },
): Promise<string> {
  const now = new Date();
  const iso = now.toISOString();
  const id = uuidv7(now.getTime());
  await writeSession({
    id,
    clientId,
    localDate,
    assignmentId: day.assignmentId,
    planDayId: day.dayId,
    planDayTitle: day.title,
    // Only a calendar start carries the link, so other syncs never touch it on the server.
    ...(day.scheduledWorkoutId ? { scheduledWorkoutId: day.scheduledWorkoutId } : {}),
    startedAt: iso,
    completedAt: null,
    readinessEnergy,
    readinessSoreness,
    updatedAt: iso,
    deletedAt: null,
    focus: initialFocus,
    ...(gymId !== undefined && { gymId }),
  });
  return id;
}

/** One tap of the readiness pulse (PRD §16): energy or soreness, 1 to 5. Syncs with the session. */
export async function setReadiness(
  session: LocalWorkoutSession,
  field: "readinessEnergy" | "readinessSoreness",
  value: number,
): Promise<void> {
  // Read the latest copy in the same transaction, so two quick taps (energy, then soreness) both
  // land.
  await db.transaction("rw", db.workoutSessions, db.outbox, async () => {
    const current = await db.workoutSessions.get(session.id);
    if (!current || current.completedAt !== null || current.deletedAt !== null) return;
    await db.workoutSessions.put({
      ...current,
      [field]: value,
      updatedAt: monotonicIso(Date.now(), current.updatedAt),
    });
    await enqueue("workoutSession", current.id, current.clientId);
  });
  requestSync();
}

/** Keeps what a session found out about its gym, in case another gym is picked later. */
export async function keepGymFinding(sessionId: string, finding: GymFinding): Promise<void> {
  await db.transaction("rw", db.workoutSessions, async () => {
    const row = await db.workoutSessions.get(sessionId);
    if (!row) return;
    await db.workoutSessions.update(sessionId, {
      gymFindings: addGymFinding(row.gymFindings ?? [], finding),
    });
  });
}

/** Remembers which exercise is showing, so a reload opens on it. Stays on this device. */
export async function setFocus(sessionId: string, focus: number): Promise<void> {
  await db.workoutSessions.update(sessionId, { focus });
}

/**
 * Starts the rest timer (and optionally advances focus in the same write). Its end time is stored,
 * so a reload or a locked screen keeps it right.
 */
export async function startRest(
  sessionId: string,
  seconds: number,
  upNext: RestTimer["upNext"] = null,
  focus?: number,
  active = false,
): Promise<void> {
  const rest: RestTimer | null =
    seconds > 0
      ? { endsAt: Date.now() + seconds * 1000, seconds, upNext, ...(active && { active }) }
      : null;
  await db.workoutSessions.update(sessionId, focus === undefined ? { rest } : { focus, rest });
}

/** +15 s: from now when the rest is already over. */
export async function extendRest(sessionId: string, rest: RestTimer): Promise<void> {
  const now = Date.now();
  const left = Math.max(0, rest.endsAt - now);
  await db.workoutSessions.update(sessionId, {
    rest: {
      ...rest,
      endsAt: now + left + REST_EXTEND_SECONDS * 1000,
      seconds: Math.max(rest.seconds, Math.ceil(left / 1000) + REST_EXTEND_SECONDS),
    },
  });
}

/** Skips the rest, or closes the timer once it's over. */
export async function clearRest(sessionId: string): Promise<void> {
  await db.workoutSessions.update(sessionId, { rest: null });
}

/**
 * Swaps an exercise for this session (PRD §9.1), or undoes the swap with `null`. Sets logged after
 * it are of the new exercise and keep the plan's as their original.
 */
export async function swapExercise(
  sessionId: string,
  exercisePosition: number,
  option: SwapOption | null,
): Promise<void> {
  await db.transaction("rw", db.workoutSessions, async () => {
    const row = await db.workoutSessions.get(sessionId);
    if (!row) return;
    await db.workoutSessions.update(sessionId, {
      swaps: { ...row.swaps, [exercisePosition]: option },
    });
  });
}

/**
 * Finishes a session. One with nothing logged is dropped instead, so an opened-and-left day never
 * counts as a workout or moves Next up along. Returns whether the session was kept.
 */
export async function finishSession(
  shown: LocalWorkoutSession,
  recordSets?: WorkoutDayRecord["recordSets"],
  exercises: WorkoutDayRecord["exercises"] = [],
): Promise<boolean> {
  // Another device may have closed it since the screen last read it.
  const session = (await db.workoutSessions.get(shown.id)) ?? shown;
  if (session.deletedAt !== null) return false;
  if (session.completedAt !== null) return true;
  const logged = (await db.loggedSets.where({ sessionId: session.id }).toArray()).filter(
    (row) => row.clientId === session.clientId && row.deletedAt === null,
  );
  if (logged.length === 0) {
    await discardSession(session, { deleteNotes: false });
    return false;
  }
  const prs = recordSets ? await sessionRecords(session, logged, recordSets, exercises) : null;
  const milestone = await snapshotMilestone(session.clientId, session.id);
  const now = monotonicIso(Date.now(), session.updatedAt);
  await writeSession({ ...session, completedAt: now, updatedAt: now, prs, milestone });
  return true;
}

async function snapshotMilestone(clientId: string, sessionId: string): Promise<number | null> {
  const cached = await readCache<{
    client?: { workouts: number } | null;
    fetchedAt?: string;
  }>(clientId, "me-stats").catch(() => undefined);
  if (!cached?.client || !cached.fetchedAt) return null;
  const rows = await db.workoutSessions.where({ clientId }).toArray();
  const completedAfterCache = rows.filter(
    (row) =>
      row.id !== sessionId &&
      row.deletedAt === null &&
      row.completedAt !== null &&
      row.completedAt > cached.fetchedAt!,
  ).length;
  return workoutMilestone(cached.client.workouts + completedAfterCache + 1);
}

/**
 * The PRs a session sets (PRD §11), against the server's best sets and this device's other
 * finished sessions (which the server may not have yet). The best sets are as of the day's last
 * load, so a session finished offline on another device since then isn't counted.
 */
async function sessionRecords(
  session: LocalWorkoutSession,
  logged: readonly LocalLoggedSet[],
  recordSets: WorkoutDayRecord["recordSets"],
  exercises: WorkoutDayRecord["exercises"] = [],
): Promise<PersonalRecord[]> {
  // In workout order, so the summary lists exercises as they were done.
  const sets = withCategories(
    logged.toSorted((a, b) => a.exercisePosition - b.exercisePosition || a.position - b.position),
    categoriesOf(exercises, logged),
  );
  const exerciseIds = [...new Set(sets.map((set) => set.exerciseId))];
  const local = await localRecordSets(session.clientId, exerciseIds, session.id);
  const server = recordSets.map((set) => ({ ...set, setType: "working" as const }));
  return newPersonalRecords(sets, [...server, ...local]);
}

/**
 * Returns an ISO timestamp strictly greater than `previousIso` (if valid) so server LWW upserts
 * (`stored.updatedAt < incoming.updatedAt`) never drop a soft-delete as stale.
 */
export function monotonicIso(nowMs: number, previousIso?: string | null): string {
  const prevMs = previousIso ? Date.parse(previousIso) : Number.NaN;
  const ms = Number.isFinite(prevMs) ? Math.max(nowMs, prevMs + 1) : nowMs;
  return new Date(ms).toISOString();
}

/**
 * Soft-deletes an unfinished session along with its live sets (and optionally notes) in the
 * current tx. Returns the session's delete timestamp, or null if it was already completed/deleted.
 */
async function softDeleteSessionInTx(
  session: LocalWorkoutSession,
  nowMs: number,
  deleteNotes: boolean,
): Promise<string | null> {
  const current = (await db.workoutSessions.get(session.id)) ?? session;
  // Never discard a session that was already finished (e.g. in another tab) or already deleted.
  if (current.completedAt !== null || current.deletedAt !== null) return null;

  const sessionIso = monotonicIso(nowMs, current.updatedAt);
  await db.workoutSessions.put({
    ...current,
    rest: null,
    updatedAt: sessionIso,
    deletedAt: sessionIso,
  });
  await enqueue("workoutSession", session.id, session.clientId);

  const sets = (await db.loggedSets.where({ sessionId: session.id }).toArray()).filter(
    (row) => row.clientId === session.clientId && row.deletedAt === null,
  );
  for (const set of sets) {
    const setIso = monotonicIso(nowMs, set.updatedAt);
    await db.loggedSets.put({ ...set, updatedAt: setIso, deletedAt: setIso });
    await enqueue("loggedSet", set.id, set.clientId);
  }

  if (deleteNotes) {
    const notes = (await db.notes.where({ subjectId: session.id }).toArray()).filter(
      (row) => row.clientId === session.clientId && row.deletedAt === null,
    );
    for (const note of notes) {
      const noteIso = monotonicIso(nowMs, note.updatedAt);
      await db.notes.put({ ...note, updatedAt: noteIso, deletedAt: noteIso });
      await enqueue("note", note.id, note.clientId);
    }
  }

  return sessionIso;
}

/**
 * Discards an unfinished session. Soft-deletes the session, its live sets, and (when `deleteNotes`
 * is true, the default) its notes in one transaction so they sync cleanly and never count in
 * history or lock a scheduled workout. Pass `deleteNotes: false` when silently dropping an empty
 * session so warm-up pain flags still reach the coach.
 */
export async function discardSession(
  session: LocalWorkoutSession,
  options: { deleteNotes?: boolean } = {},
): Promise<void> {
  const { deleteNotes = true } = options;
  const nowMs = Date.now();
  let changed = false;
  await db.transaction("rw", [db.workoutSessions, db.loggedSets, db.notes, db.outbox], async () => {
    changed = (await softDeleteSessionInTx(session, nowMs, deleteNotes)) !== null;
  });
  if (changed) requestSync();
}

/**
 * Restarts an unfinished session from scratch: atomically soft-deletes the current session (with
 * its logged sets and notes) and starts a fresh session for the same plan day and calendar link.
 * Returns the new session's id, or null if the session was already finished or deleted.
 */
export async function restartSession(
  session: LocalWorkoutSession,
  localDate: string,
): Promise<string | null> {
  const nowMs = Date.now();
  let newId: string | null = null;
  await db.transaction("rw", [db.workoutSessions, db.loggedSets, db.notes, db.outbox], async () => {
    const deletedIso = await softDeleteSessionInTx(session, nowMs, true);
    if (deletedIso === null) return;
    const startMs = Math.max(nowMs, Date.parse(deletedIso)) + 1;
    const startIso = new Date(startMs).toISOString();
    const id = uuidv7(startMs);
    await db.workoutSessions.put({
      id,
      clientId: session.clientId,
      localDate,
      assignmentId: session.assignmentId,
      planDayId: session.planDayId,
      planDayTitle: session.planDayTitle,
      ...(session.scheduledWorkoutId ? { scheduledWorkoutId: session.scheduledWorkoutId } : {}),
      startedAt: startIso,
      completedAt: null,
      readinessEnergy: null,
      readinessSoreness: null,
      updatedAt: startIso,
      deletedAt: null,
      focus: 0,
      // Still at the same gym.
      gymId: session.gymId,
      gymFindings: session.gymFindings,
    });
    await enqueue("workoutSession", id, session.clientId);
    newId = id;
  });
  if (newId !== null) requestSync();
  return newId;
}

/**
 * One tap: logs a planned set with the shown values (PRD §9.1). Returns false when the set was
 * already logged (a second tap before the screen caught up), so it never becomes two records.
 */
export async function completeSet(
  session: LocalWorkoutSession,
  exercise: { exerciseId: string; position: number; swappedFromExerciseId: string | null },
  planned: PlannedSet,
  values: SetValues,
): Promise<boolean> {
  const now = new Date();
  const iso = now.toISOString();
  // The lookup and the write share one transaction, so two quick taps can't both miss the row.
  const wrote = await db.transaction("rw", db.loggedSets, db.outbox, async () => {
    const rows = (await db.loggedSets.where({ sessionId: session.id }).toArray()).filter(
      (row) =>
        row.clientId === session.clientId &&
        row.exercisePosition === exercise.position &&
        row.position === planned.position,
    );
    // Two devices may each have a record for this place, one of them deleted.
    const existing = rows.find((row) => row.deletedAt === null) ?? rows[0];
    if (existing && existing.deletedAt === null) return false;
    // A set undone earlier comes back as the same record, so the server keeps one row per set.
    const set: LocalLoggedSet = {
      id: existing?.id ?? uuidv7(now.getTime()),
      clientId: session.clientId,
      sessionId: session.id,
      exerciseId: exercise.exerciseId,
      exercisePosition: exercise.position,
      position: planned.position,
      setType: planned.setType,
      reps: values.reps,
      loadKg: values.loadKg,
      durationSeconds: values.durationSeconds ?? null,
      prescribedRepMin: planned.repMin,
      prescribedRepMax: planned.repMax,
      prescribedLoadKg: planned.targetLoadKg,
      prescribedRir: planned.targetRir,
      prescribedDurationSeconds: planned.targetDurationSeconds ?? null,
      swappedFromExerciseId: exercise.swappedFromExerciseId,
      completedAt: iso,
      updatedAt: monotonicIso(now.getTime(), existing?.updatedAt),
      deletedAt: null,
    };
    await db.loggedSets.put(set);
    await enqueue("loggedSet", set.id, set.clientId);
    return true;
  });
  if (wrote) requestSync();
  return wrote;
}

/** Changes the reps or load of a set already logged. */
export function updateSet(set: LocalLoggedSet, values: SetValues): Promise<void> {
  return writeSet({ ...set, ...values, updatedAt: monotonicIso(Date.now(), set.updatedAt) });
}

/** Undoes a completed set: a soft delete that syncs like any change. */
export function undoSet(set: LocalLoggedSet): Promise<void> {
  const now = monotonicIso(Date.now(), set.updatedAt);
  return writeSet({ ...set, updatedAt: now, deletedAt: now });
}

/**
 * Sets logged on this device in finished sessions, for pre-fill alongside the server's (which
 * may not have them yet when they were logged offline).
 */
export async function localPreviousSets(
  clientId: string,
  exerciseIds: readonly string[],
): Promise<PreviousSet[]> {
  const live = new Set(
    (await db.workoutSessions.where({ clientId }).toArray())
      .filter((row) => row.deletedAt === null && row.completedAt !== null)
      .map((row) => row.id),
  );
  const rows = await db.loggedSets
    .where("[clientId+exerciseId]")
    .anyOf(exerciseIds.map((exerciseId) => [clientId, exerciseId]))
    .toArray();
  const mine = rows.filter((row) => row.deletedAt === null && live.has(row.sessionId));
  // Where pain was flagged: "session:position", or "session:null" for the whole workout.
  const pain = new Set(
    (
      await db.notes
        .where("subjectId")
        .anyOf([...new Set(mine.map((row) => row.sessionId))])
        .toArray()
    )
      .filter(
        (row) => row.clientId === clientId && row.deletedAt === null && row.noteKind === "pain",
      )
      .map((row) => `${row.subjectId}:${row.subjectPosition}`),
  );
  return mine.map(
    ({
      exerciseId,
      sessionId,
      exercisePosition,
      position,
      setType,
      reps,
      loadKg,
      durationSeconds,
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
      pain: pain.has(`${sessionId}:${exercisePosition}`) || pain.has(`${sessionId}:null`),
      completedAt,
    }),
  );
}

/**
 * Sets of these exercises logged on this device in other finished sessions, for PRs alongside the
 * server's best sets (which may not have them yet when they were logged offline).
 */
async function localRecordSets(
  clientId: string,
  exerciseIds: readonly string[],
  exceptSessionId: string,
): Promise<RecordSet[]> {
  const finished = new Set(
    (await db.workoutSessions.where({ clientId }).toArray())
      .filter((row) => row.deletedAt === null && row.completedAt !== null)
      .map((row) => row.id),
  );
  finished.delete(exceptSessionId);
  const rows = await db.loggedSets
    .where("[clientId+exerciseId]")
    .anyOf(exerciseIds.map((exerciseId) => [clientId, exerciseId]))
    .toArray();
  return rows
    .filter(
      (row) => row.deletedAt === null && row.durationSeconds == null && finished.has(row.sessionId),
    )
    .map(({ exerciseId, setType, reps, loadKg }) => ({ exerciseId, setType, reps, loadKg }));
}
