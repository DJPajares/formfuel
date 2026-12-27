import {
  categoriesOf,
  type FinishedHere,
  type GymFinding,
  lastExerciseOf,
  type LoggedSetRecord,
  mergeWorkout,
  newPersonalRecords,
  type PersonalRecord,
  type PreviousSet,
  REST_EXTEND_SECONDS,
  type SetValues,
  type SwapOption,
  uuidv7,
  withCategories,
  type WorkoutCopy,
  type WorkoutDayRecord,
  type WorkoutNoteKind,
  type WorkoutNoteRecord,
  type WorkoutSessionRecord,
} from "@formfuel/shared";
import { after, type LocalDb, type Outbox, type OutboxRecord } from "./outbox";

// Workouts on the phone (PRD §9, §20.1). Every tap is saved here at once and queued to sync; the
// screen only reads this copy. Storage is passed in, so tests can run it on Node's SQLite.

/** The rest timer: worked out from its end time (epoch ms), so a locked phone never drifts it. */
export type RestTimer = {
  endsAt: number;
  /** The full rest, for the progress ring. */
  seconds: number;
  /** The exercise after this rest, as an index; looking at another one meanwhile keeps it. */
  next: number;
  /** Kept moving at an easy pace, as in intervals. */
  active: boolean;
};

/** Where the person is in a workout. Stays on this phone. */
export type Place = {
  /** The exercise shown, as an index. */
  focus: number;
  rest: RestTimer | null;
  /** What was swapped in here, by the position of the planned exercise; null: swapped back. */
  swaps: Record<number, SwapOption | null>;
  /** The PRs it set, worked out once at finish; null when they couldn't be. */
  prs: PersonalRecord[] | null;
  /** The round number of workouts it reached, such as the 10th, worked out once at finish. */
  milestone?: number | null;
  /** It was started on another device. */
  takenOver?: boolean;
  /** The gym picked for this workout, null for somewhere else. Not there: not picked. */
  gymId?: string | null;
  /** What this workout found out about its gym, to correct if the gym picked was wrong. */
  gymFindings?: readonly GymFinding[];
};

/** What can be answered before a workout starts; all of it is optional. */
export type BeforeStart = Pick<Place, "gymId"> & {
  readinessEnergy: number | null;
  readinessSoreness: number | null;
};

export type Workout = {
  session: WorkoutSessionRecord;
  /** The sets done, in workout order. */
  sets: LoggedSetRecord[];
  /** The notes and pain flags written on this phone (PRD §15), oldest first. */
  notes: WorkoutNoteRecord[];
  place: Place;
  /** The server didn't take some of it, so it isn't all in the account. */
  refused: boolean;
};

type PlannedSet = WorkoutDayRecord["exercises"][number]["sets"][number];

const NOWHERE: Place = { focus: 0, rest: null, swaps: {}, prs: null };

const sessionRecord = (session: WorkoutSessionRecord) =>
  ({ kind: "workoutSession", ...session }) as const;
const setRecord = (set: LoggedSetRecord) => ({ kind: "loggedSet", ...set }) as const;
const noteRecord = (note: WorkoutNoteRecord) => ({ kind: "note", ...note }) as const;

const deletedNote = (note: WorkoutNoteRecord): WorkoutNoteRecord => {
  const at = after(note.updatedAt);
  return { ...note, updatedAt: at, deletedAt: at };
};

export function createWorkouts(db: LocalDb, outbox: Outbox) {
  db.run(`CREATE TABLE IF NOT EXISTS places (
    sessionId TEXT PRIMARY KEY NOT NULL,
    body TEXT NOT NULL
  )`);

  const read = <T>(sql: string, ...params: string[]) =>
    db.all<{ body: string }>(sql, ...params).map((row) => JSON.parse(row.body) as T);

  const sessionById = (clientId: string, id: string) =>
    read<WorkoutSessionRecord>(
      `SELECT body FROM records WHERE clientId = ? AND id = ?
       AND json_extract(body, '$.kind') = 'workoutSession'`,
      clientId,
      id,
    )[0];

  /** Every set of a session, those undone too. */
  const allSets = (clientId: string, sessionId: string) =>
    read<LoggedSetRecord>(
      `SELECT body FROM records WHERE clientId = ? AND json_extract(body, '$.kind') = 'loggedSet'
       AND json_extract(body, '$.sessionId') = ?`,
      clientId,
      sessionId,
    );

  const doneSets = (clientId: string, sessionId: string) =>
    allSets(clientId, sessionId)
      .filter((set) => set.deletedAt === null)
      .toSorted((a, b) => a.exercisePosition - b.exercisePosition || a.position - b.position);

  const notesOn = (clientId: string, sessionId: string) =>
    read<WorkoutNoteRecord>(
      `SELECT body FROM records WHERE clientId = ? AND json_extract(body, '$.kind') = 'note'
       AND json_extract(body, '$.subjectId') = ? AND json_extract(body, '$.deletedAt') IS NULL
       ORDER BY id`,
      clientId,
      sessionId,
    );

  const placeOf = (sessionId: string): Place =>
    read<Place>("SELECT body FROM places WHERE sessionId = ?", sessionId)[0] ?? NOWHERE;

  const setPlace = (sessionId: string, change: Partial<Place>) =>
    db.run(
      `INSERT INTO places (sessionId, body) VALUES (?, ?)
       ON CONFLICT (sessionId) DO UPDATE SET body = excluded.body`,
      sessionId,
      JSON.stringify({ ...placeOf(sessionId), ...change }),
    );

  const openSession = (clientId: string) =>
    read<WorkoutSessionRecord>(
      `SELECT body FROM records WHERE clientId = ?
       AND json_extract(body, '$.kind') = 'workoutSession'
       AND json_extract(body, '$.completedAt') IS NULL
       AND json_extract(body, '$.deletedAt') IS NULL ORDER BY id DESC LIMIT 1`,
      clientId,
    )[0];

  const withSets = (clientId: string, session: WorkoutSessionRecord | undefined): Workout | null =>
    session
      ? {
          session,
          sets: doneSets(clientId, session.id),
          notes: notesOn(clientId, session.id),
          place: placeOf(session.id),
          refused: outbox.refused(clientId, session.id),
        }
      : null;

  /** The unfinished session, unless it was finished or removed meanwhile. */
  const unfinished = (clientId: string, sessionId: string) => {
    const session = sessionById(clientId, sessionId);
    return session?.completedAt === null && session.deletedAt === null ? session : undefined;
  };

  /** Sets logged on this phone in finished sessions, which the server may not have yet. */
  const previousSets = (clientId: string, exerciseIds: readonly string[]): PreviousSet[] => {
    const sets = read<LoggedSetRecord>(
      `SELECT s.body FROM records s JOIN records w ON w.id = json_extract(s.body, '$.sessionId')
       WHERE s.clientId = ? AND w.clientId = s.clientId
       AND json_extract(s.body, '$.kind') = 'loggedSet'
       AND json_extract(s.body, '$.deletedAt') IS NULL
       AND json_extract(w.body, '$.deletedAt') IS NULL
       AND json_extract(w.body, '$.completedAt') IS NOT NULL`,
      clientId,
    ).filter((set) => exerciseIds.includes(set.exerciseId));
    // Where pain was flagged: on the exercise, or on the whole workout (no position).
    const pain = read<WorkoutNoteRecord>(
      `SELECT body FROM records WHERE clientId = ? AND json_extract(body, '$.kind') = 'note'
       AND json_extract(body, '$.noteKind') = 'pain' AND json_extract(body, '$.deletedAt') IS NULL`,
      clientId,
    );
    return sets.map((set) => ({
      ...set,
      pain: pain.some(
        (note) =>
          note.subjectId === set.sessionId &&
          (note.subjectPosition === null || note.subjectPosition === set.exercisePosition),
      ),
    }));
  };

  /**
   * The records that delete a session and its sets. Its notes go too, unless it is only removed for
   * being empty: a pain flag from the warm-up still reaches the coach.
   */
  const deleted = (
    clientId: string,
    session: WorkoutSessionRecord,
    keepNotes = false,
  ): OutboxRecord[] => {
    const at = after(session.updatedAt);
    return [
      sessionRecord({ ...session, updatedAt: at, deletedAt: at }),
      ...doneSets(clientId, session.id).map((set) => {
        const setAt = after(set.updatedAt);
        return setRecord({ ...set, updatedAt: setAt, deletedAt: setAt });
      }),
      ...(keepNotes ? [] : notesOn(clientId, session.id)).map((note) =>
        noteRecord(deletedNote(note)),
      ),
    ];
  };

  const discard = (clientId: string, sessionId: string, { keepNotes = false } = {}) => {
    const session = unfinished(clientId, sessionId);
    if (!session) return;
    outbox.save(clientId, deleted(clientId, session, keepNotes));
    db.run("DELETE FROM places WHERE sessionId = ?", sessionId);
  };

  return {
    /** The unfinished workout, if there is one: the last one started. */
    open: (clientId: string) => withSets(clientId, openSession(clientId)),

    /** One workout, finished or not. */
    get: (clientId: string, sessionId: string) =>
      withSets(clientId, sessionById(clientId, sessionId)),

    previousSets,
    setPlace,
    discard,

    /** Takes in the server's copy of a workout, which another device may have changed. */
    take(clientId: string, remote: WorkoutCopy): void {
      const { id } = remote.session;
      const session = sessionById(clientId, id);
      const { duplicates, ...merged } = mergeWorkout(
        session ? { session, sets: allSets(clientId, id) } : null,
        remote,
      );
      if (!session && merged.session) {
        setPlace(id, { focus: lastExerciseOf(remote.sets), takenOver: true });
      }
      outbox.receive(clientId, [
        ...(merged.session ? [sessionRecord(merged.session)] : []),
        ...merged.sets.map(setRecord),
      ]);
      outbox.save(
        clientId,
        duplicates.map((set) => {
          const at = after(set.updatedAt);
          return setRecord({ ...set, updatedAt: at, deletedAt: at });
        }),
      );
    },

    /** Whether a workout was started on a date, finished or not: it makes a training day (PRD §12). */
    trainedOn: (clientId: string, localDate: string): boolean =>
      read<WorkoutSessionRecord>(
        `SELECT body FROM records WHERE clientId = ?
         AND json_extract(body, '$.kind') = 'workoutSession'
         AND json_extract(body, '$.localDate') = ?
         AND json_extract(body, '$.deletedAt') IS NULL LIMIT 1`,
        clientId,
        localDate,
      ).length > 0,

    /** Workouts finished here that the server hasn't counted yet. */
    finishedHere: (clientId: string): FinishedHere[] =>
      read<WorkoutSessionRecord>(
        `SELECT body FROM records WHERE clientId = ? AND pending = 1
         AND json_extract(body, '$.kind') = 'workoutSession'
         AND json_extract(body, '$.completedAt') IS NOT NULL
         AND json_extract(body, '$.deletedAt') IS NULL`,
        clientId,
      ).map(({ localDate, scheduledWorkoutId }) => ({
        localDate,
        scheduledWorkoutId: scheduledWorkoutId ?? null,
      })),

    /** Starts a workout, unless one is already open (a second tap). */
    start(
      clientId: string,
      day: Pick<WorkoutDayRecord, "assignmentId" | "dayId" | "title">,
      {
        localDate,
        scheduledId,
        focus,
        before: { gymId, ...readiness } = { readinessEnergy: null, readinessSoreness: null },
      }: {
        localDate: string;
        /** The calendar workout it was started from, if any (PRD §8.3). */
        scheduledId: string | null;
        focus: number;
        before?: BeforeStart;
      },
    ): void {
      if (openSession(clientId)) return;
      const now = new Date();
      const id = uuidv7(now.getTime());
      setPlace(id, { focus, gymId });
      outbox.save(clientId, [
        sessionRecord({
          id,
          localDate,
          assignmentId: day.assignmentId,
          planDayId: day.dayId,
          planDayTitle: day.title,
          // Only a calendar start carries the link, so other syncs never touch it on the server.
          ...(scheduledId ? { scheduledWorkoutId: scheduledId } : {}),
          startedAt: now.toISOString(),
          ...readiness,
          completedAt: null,
          updatedAt: now.toISOString(),
          deletedAt: null,
        }),
      ]);
    },

    /** Logs a planned set. False when it was already logged, so two taps never make two sets. */
    completeSet(
      clientId: string,
      sessionId: string,
      exercise: { exerciseId: string; position: number; swappedFromExerciseId: string | null },
      planned: PlannedSet,
      values: SetValues,
    ): boolean {
      if (!unfinished(clientId, sessionId)) return false;
      const here = allSets(clientId, sessionId).filter(
        (set) => set.exercisePosition === exercise.position && set.position === planned.position,
      );
      // Two devices may each have a record for this place, one of them deleted.
      const existing = here.find((set) => set.deletedAt === null) ?? here[0];
      if (existing?.deletedAt === null) return false;
      const now = existing ? after(existing.updatedAt) : new Date().toISOString();
      outbox.save(clientId, [
        setRecord({
          // A set undone earlier comes back as the same record.
          id: existing?.id ?? uuidv7(),
          sessionId,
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
          prescribedDurationSeconds: planned.targetDurationSeconds,
          swappedFromExerciseId: exercise.swappedFromExerciseId,
          completedAt: now,
          updatedAt: now,
          deletedAt: null,
        }),
      ]);
      return true;
    },

    /** Changes the values of a set already logged. */
    updateSet(clientId: string, set: LoggedSetRecord, values: SetValues): void {
      outbox.save(clientId, [setRecord({ ...set, ...values, updatedAt: after(set.updatedAt) })]);
    },

    undoSet(clientId: string, set: LoggedSetRecord): void {
      const at = after(set.updatedAt);
      outbox.save(clientId, [setRecord({ ...set, updatedAt: at, deletedAt: at })]);
    },

    /** One tap of the readiness check (PRD §16). Sent with the workout. */
    setReadiness(
      clientId: string,
      sessionId: string,
      field: "readinessEnergy" | "readinessSoreness",
      value: number,
    ): void {
      const session = unfinished(clientId, sessionId);
      if (!session) return;
      outbox.save(clientId, [
        sessionRecord({ ...session, [field]: value, updatedAt: after(session.updatedAt) }),
      ]);
    },

    /** Adds a note or pain flag to a workout, finished or not (PRD §15). */
    addNote(
      clientId: string,
      sessionId: string,
      {
        position,
        name,
        kind,
        body,
      }: {
        /** The exercise's position in the day, or null for the whole workout. */
        position: number | null;
        /** The exercise's name, or the workout's title, as shown. */
        name: string;
        kind: WorkoutNoteKind;
        /** Trimmed, and not empty. */
        body: string;
      },
    ): void {
      const now = new Date();
      outbox.save(clientId, [
        noteRecord({
          id: uuidv7(now.getTime()),
          subject: position === null ? "session" : "loggedExercise",
          subjectId: sessionId,
          subjectPosition: position,
          subjectName: name,
          noteKind: kind,
          body,
          updatedAt: now.toISOString(),
          deletedAt: null,
        }),
      ]);
    },

    /** Removes a note. Returns it as removed, for `restoreNote`. */
    removeNote(clientId: string, note: WorkoutNoteRecord): WorkoutNoteRecord {
      const removed = deletedNote(note);
      outbox.save(clientId, [noteRecord(removed)]);
      return removed;
    },

    restoreNote(clientId: string, removed: WorkoutNoteRecord): void {
      outbox.save(clientId, [
        noteRecord({ ...removed, updatedAt: after(removed.updatedAt), deletedAt: null }),
      ]);
    },

    /** +15 s, from now when the rest is already over. */
    extendRest(sessionId: string): void {
      const { rest } = placeOf(sessionId);
      if (!rest) return;
      const left = Math.max(0, rest.endsAt - Date.now());
      setPlace(sessionId, {
        rest: {
          ...rest,
          endsAt: Date.now() + left + REST_EXTEND_SECONDS * 1000,
          seconds: Math.max(rest.seconds, Math.ceil(left / 1000) + REST_EXTEND_SECONDS),
        },
      });
    },

    /** Swaps an exercise for this workout (PRD §9.1), or undoes the swap with null. */
    swap(sessionId: string, position: number, option: SwapOption | null): void {
      setPlace(sessionId, { swaps: { ...placeOf(sessionId).swaps, [position]: option } });
    },

    /**
     * Finishes a workout and works out its PRs (PRD §11) against the day's best sets and this
     * phone's other workouts. One with nothing logged is removed instead, so an opened-and-left
     * day never counts. Returns whether it was kept.
     */
    finish(clientId: string, sessionId: string, day?: WorkoutDayRecord): boolean {
      const session = unfinished(clientId, sessionId);
      if (!session) return false;
      const sets = doneSets(clientId, sessionId);
      if (sets.length === 0) {
        discard(clientId, sessionId, { keepNotes: true });
        return false;
      }
      const exerciseIds = [...new Set(sets.map((set) => set.exerciseId))];
      const prs =
        day &&
        newPersonalRecords(withCategories(sets, categoriesOf(day.exercises, sets)), [
          ...day.recordSets.map((set) => ({ ...set, setType: "working" as const })),
          ...previousSets(clientId, exerciseIds),
        ]);
      setPlace(sessionId, { rest: null, prs: prs ?? null });
      const at = after(session.updatedAt);
      outbox.save(clientId, [sessionRecord({ ...session, completedAt: at, updatedAt: at })]);
      return true;
    },

    /** Removes an unfinished workout and starts the same day again at the same gym, in one step. */
    restart(clientId: string, sessionId: string, localDate: string): void {
      const session = unfinished(clientId, sessionId);
      if (!session) return;
      const removed = deleted(clientId, session);
      const at = after(removed[0]!.updatedAt);
      const id = uuidv7(Date.parse(at));
      const { gymId, gymFindings } = placeOf(sessionId);
      setPlace(id, { gymId, gymFindings });
      outbox.save(clientId, [
        ...removed,
        sessionRecord({
          ...session,
          id,
          localDate,
          startedAt: at,
          readinessEnergy: null,
          readinessSoreness: null,
          updatedAt: at,
        }),
      ]);
      db.run("DELETE FROM places WHERE sessionId = ?", sessionId);
    },
  };
}
