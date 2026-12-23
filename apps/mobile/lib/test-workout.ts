import { type LoggedSetRecord, uuidv7, type WorkoutSessionRecord } from "@formfuel/shared";
import { api, as } from "./api";
import { outbox } from "./db";
import { currentSession } from "./supabase";

// The sync trial's workout, saved to the person's real account. Its sets are warm-ups, which
// never count toward PRs or volume (PRD §11), and it can be removed afterwards.

const EXERCISE_KEY = "formfuel:trial-exercise";

/** The API takes positions 0 to 99. */
export const MAX_SETS = 100;

type Workout = { session: WorkoutSessionRecord; sets: LoggedSetRecord[] };

/** Finds a library exercise to log. Needs a signal once; the phone keeps it after that. */
export async function loadExercise(): Promise<string | null> {
  const saved = localStorage.getItem(EXERCISE_KEY);
  if (saved) return saved;
  const session = await currentSession();
  if (!session) return null;
  const res = await api.exercises.$get({ query: {} }, as(session));
  if (!res.ok) return null;
  const exercise = (await res.json()).exercises.find((item) => !item.isCustom);
  if (exercise) localStorage.setItem(EXERCISE_KEY, exercise.id);
  return exercise?.id ?? null;
}

/** The test workout on this phone, if there is one. */
export function currentWorkout(clientId: string): Workout | null {
  const records = outbox.list(clientId).filter((record) => record.deletedAt === null);
  const session = records.findLast((record) => record.kind === "workoutSession");
  if (!session) return null;
  const sets = records
    .filter((record) => record.kind === "loggedSet")
    .filter((set) => set.sessionId === session.id);
  return { session, sets };
}

const pad = (value: number) => String(value).padStart(2, "0");

/** The device's calendar date; the server never works it out from a timestamp. */
function localDate(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A change's time: always after the record's last one, so the server never drops it as stale. */
const after = (updatedAt: string) =>
  new Date(Math.max(Date.now(), Date.parse(updatedAt) + 1)).toISOString();

/** The record, soft-deleted. */
function deleted<T extends { updatedAt: string }>(record: T) {
  const updatedAt = after(record.updatedAt);
  return { ...record, updatedAt, deletedAt: updatedAt };
}

export function logTestSet(clientId: string, exerciseId: string, title: string): void {
  const now = new Date();
  const at = now.toISOString();
  const workout = currentWorkout(clientId);
  const session = workout?.session ?? {
    id: uuidv7(now.getTime()),
    localDate: localDate(now),
    assignmentId: null,
    planDayId: null,
    planDayTitle: title,
    scheduledWorkoutId: null,
    startedAt: at,
    completedAt: null,
    readinessEnergy: null,
    readinessSoreness: null,
    updatedAt: at,
    deletedAt: null,
  };
  const set: LoggedSetRecord = {
    id: uuidv7(now.getTime()),
    sessionId: session.id,
    exerciseId,
    exercisePosition: 0,
    position: workout?.sets.length ?? 0,
    setType: "warmup",
    reps: 8,
    loadKg: 20,
    durationSeconds: null,
    prescribedRepMin: null,
    prescribedRepMax: null,
    prescribedLoadKg: null,
    prescribedRir: null,
    prescribedDurationSeconds: null,
    swappedFromExerciseId: null,
    completedAt: at,
    updatedAt: at,
    deletedAt: null,
  };
  outbox.save(clientId, [
    ...(workout ? [] : [{ kind: "workoutSession" as const, ...session }]),
    { kind: "loggedSet", ...set },
  ]);
}

/** Finishes the workout, so the account's history lists it. */
export function finishTestWorkout(clientId: string): void {
  const workout = currentWorkout(clientId);
  if (!workout || workout.session.completedAt !== null) return;
  const updatedAt = after(workout.session.updatedAt);
  outbox.save(clientId, [
    { kind: "workoutSession", ...workout.session, completedAt: updatedAt, updatedAt },
  ]);
}

/** Deletes the workout and its sets here, and on the account at the next sync. */
export function removeTestWorkout(clientId: string): void {
  const workout = currentWorkout(clientId);
  if (!workout) return;
  outbox.save(clientId, [
    { kind: "workoutSession", ...deleted(workout.session) },
    ...workout.sets.map((set) => ({ kind: "loggedSet" as const, ...deleted(set) })),
  ]);
}

/** How many of the workout's sets the account has. Throws when it can't be read. */
export async function setsOnAccount(clientId: string, workoutId: string): Promise<number> {
  const session = await currentSession();
  if (session?.user.id !== clientId) throw new Error("no_session");
  const res = await api.clients[":clientId"].sessions.$get(
    { param: { clientId }, query: {} },
    as(session),
  );
  if (!res.ok) throw new Error("history_failed");
  const { sessions } = await res.json();
  return sessions.find(({ id }) => id === workoutId)?.sets.length ?? 0;
}
