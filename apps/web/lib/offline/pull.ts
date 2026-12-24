import { lastExerciseOf, mergeWorkout, type WorkoutCopy } from "@formfuel/shared";
import { api } from "@/lib/api";
import { db, enqueue } from "./db";
import { requestSync, syncUser } from "./sync";
import { activeSession, monotonicIso } from "./workout";

// Takes over a workout in progress from the person's other devices (PRD §9.1, §20.1). The screens
// read only the local store, so it is saved there; a failed read changes nothing.

let inFlight: { clientId: string; run: Promise<void> } | null = null;

async function pull(clientId: string): Promise<void> {
  const known = (await activeSession(clientId))?.id;
  const res = await api.clients[":clientId"]["open-workouts"].$get({
    param: { clientId },
    query: known ? { known } : {},
  });
  // Signed out meanwhile: nothing of theirs is saved here.
  if (!res.ok || syncUser() !== clientId) return;
  const { workouts } = await res.json();
  if (syncUser() !== clientId) return;
  for (const workout of workouts) await take(clientId, workout);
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
          ...(session ?? { focus: lastExerciseOf(remote.sets) }),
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

/** Brings the workout in progress up to date. Never throws: offline, this device's copy stands. */
export function pullWorkout(clientId: string): Promise<void> {
  if (inFlight?.clientId === clientId) return inFlight.run;
  const run = pull(clientId)
    .catch(() => undefined)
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
  document.addEventListener("visibilitychange", again);
  again();
  return () => {
    window.removeEventListener("online", again);
    document.removeEventListener("visibilitychange", again);
  };
}
