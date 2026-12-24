import { lastExerciseOf, mergeWorkout, type WorkoutCopy } from "@formfuel/shared";
import { api } from "@/lib/api";
import { db, enqueue, type LocalWorkoutSession } from "./db";
import { requestSync, sessionIs } from "./sync";
import { activeSession, discardSession, monotonicIso } from "./workout";

// Takes over a workout in progress from the person's other devices (PRD §9.1, §20.1). The screens
// read only the local store, so it is saved there; a failed read changes nothing.

/** How often a workout on screen asks what another device did, next to coming back to it. */
const PULL_EVERY_MS = 60_000;
/** How long closing an empty workout waits to hear of sets logged on another device. */
const LEAVE_WAIT_MS = 1_000;

let inFlight: { clientId: string; run: Promise<boolean> } | null = null;

async function pull(clientId: string): Promise<boolean> {
  const known = (await activeSession(clientId))?.id;
  const res = await api.clients[":clientId"]["open-workouts"].$get({
    param: { clientId },
    query: known ? { known } : {},
  });
  if (!res.ok) return false;
  const { workouts } = await res.json();
  for (const workout of workouts) {
    // Signed out meanwhile: nothing of theirs is saved here.
    if (!(await sessionIs(clientId))) return false;
    await take(clientId, workout);
  }
  return true;
}

async function take(clientId: string, remote: WorkoutCopy): Promise<void> {
  const { id } = remote.session;
  const deleted = await db.transaction(
    "rw",
    [db.workoutSessions, db.loggedSets, db.outbox],
    async () => {
      const session = await db.workoutSessions.get(id);
      if (session && session.clientId !== clientId) return false;
      const sets = await db.loggedSets.where({ sessionId: id }).toArray();
      const merged = mergeWorkout(session ? { session, sets } : null, remote);
      if (merged.session) {
        await db.workoutSessions.put({
          // This device's own place in it stays.
          ...(session ?? { focus: lastExerciseOf(remote.sets), takenOver: true }),
          ...merged.session,
          clientId,
        });
      }
      await db.loggedSets.bulkPut(merged.sets.map((set) => ({ ...set, clientId })));
      for (const set of merged.duplicates) {
        const at = monotonicIso(Date.now(), set.updatedAt);
        await db.loggedSets.put({ ...set, clientId, updatedAt: at, deletedAt: at });
        await enqueue("loggedSet", set.id, clientId);
      }
      return merged.duplicates.length > 0;
    },
  );
  if (deleted) requestSync();
}

/**
 * Brings the workout in progress up to date. False when it couldn't, such as offline: then this
 * device's copy stands.
 */
export function pullWorkout(clientId: string): Promise<boolean> {
  if (inFlight?.clientId === clientId) return inFlight.run;
  const run = pull(clientId)
    .catch(() => false)
    .finally(() => {
      if (inFlight?.run === run) inFlight = null;
    });
  inFlight = { clientId, run };
  return run;
}

/** Keeps it up to date: now, back online, and back on this tab. Returns a cleanup. */
export function startPull(clientId: string): () => void {
  const again = () => void (document.visibilityState === "visible" && pullWorkout(clientId));
  window.addEventListener("online", again);
  window.addEventListener("focus", again);
  document.addEventListener("visibilitychange", again);
  again();
  return () => {
    window.removeEventListener("online", again);
    window.removeEventListener("focus", again);
    document.removeEventListener("visibilitychange", again);
  };
}

/**
 * Keeps an open workout screen up to date: its screen stays on, so it never comes back to the tab.
 * Calls `asked` after the first answer, or after `waitMs`. Returns a cleanup.
 */
export function watchWorkout(clientId: string, asked: () => void, waitMs: number): () => void {
  void pullWorkout(clientId).then(asked);
  const wait = setTimeout(asked, waitMs);
  const every = setInterval(() => {
    if (document.visibilityState === "visible") void pullWorkout(clientId);
  }, PULL_EVERY_MS);
  return () => {
    clearTimeout(wait);
    clearInterval(every);
  };
}

/**
 * Removes a workout closed with nothing logged, unless another device is logging in it. When that
 * can't be asked, one started on another device stays open.
 */
export async function discardEmpty({ id, clientId }: LocalWorkoutSession): Promise<void> {
  const asked = await Promise.race([
    pullWorkout(clientId),
    new Promise<false>((resolve) => setTimeout(() => resolve(false), LEAVE_WAIT_MS)),
  ]);
  const session = await db.workoutSessions.get(id);
  if (!session || (!asked && session.takenOver)) return;
  const sets = await db.loggedSets.where({ sessionId: id }).toArray();
  if (sets.some((set) => set.deletedAt === null)) return;
  // Any warm-up pain flags stay, for the coach.
  await discardSession(session, { deleteNotes: false });
}
