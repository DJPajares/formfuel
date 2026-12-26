import {
  cleanGymSets,
  type GymFinding,
  type GymRecord,
  type GymSets,
  moveGymFinding,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { api } from "@/lib/api";
import { db, enqueue, type LocalAvailability, outboxKey } from "./db";
import { requestSync, syncUser } from "./sync";

// Exercise availability by gym (2026-12-12). Each exercise's gyms are saved on the device first
// and synced in the background, so they change mid-workout with no signal (PRD §20.1). The gym
// list itself is edited online (Settings › Where you train) and kept on the device for offline
// reads. The gym picked for a workout is kept with that workout.

const rowKey = (clientId: string, exerciseId: string) => `${clientId}:${exerciseId}`;
const gymsKey = (clientId: string) => `${clientId}:gyms`;

export interface AvailabilityState {
  /** The person's gyms, oldest first. */
  gyms: GymRecord[];
  /** What is recorded per exercise id (gyms that still exist only). */
  byExercise: Map<string, GymSets>;
}

export interface AvailabilityExercise {
  id: string;
  name: string;
  primaryMuscles?: readonly string[];
}

/** Saves where the client can do an exercise. */
export async function saveExerciseGyms(
  clientId: string,
  exercise: AvailabilityExercise,
  sets: GymSets,
): Promise<void> {
  await db.transaction("rw", db.availability, db.outbox, () => putInTx(clientId, exercise, sets));
  requestSync();
}

async function putInTx(
  clientId: string,
  exercise: AvailabilityExercise,
  sets: GymSets,
): Promise<void> {
  const key = rowKey(clientId, exercise.id);
  const clean = cleanGymSets(sets);
  const existing = await db.availability.get(key);
  await db.availability.put({
    key,
    clientId,
    exerciseId: exercise.id,
    name: exercise.name,
    primaryMuscles: [...(exercise.primaryMuscles ?? existing?.primaryMuscles ?? [])],
    gymIds: clean.gymIds,
    notGymIds: clean.notGymIds,
    updatedAt: new Date().toISOString(),
  });
  await enqueue("exerciseAvailability", key, clientId);
}

/**
 * Picks the gym of a workout, null for somewhere else, and corrects what the workout found out if
 * it was said of another gym: all of it or nothing. The pick itself stays on this device.
 */
export async function pickSessionGym(
  clientId: string,
  sessionId: string,
  gymId: string | null,
  nameOf: (exerciseId: string) => string | undefined,
): Promise<void> {
  await db.transaction("rw", db.workoutSessions, db.availability, db.outbox, async () => {
    const session = await db.workoutSessions.get(sessionId);
    if (!session) return;
    const gymFindings: GymFinding[] = [];
    for (const found of session.gymFindings ?? []) {
      const { exerciseId: id } = found;
      const row = await db.availability.get(rowKey(clientId, id));
      const known = { gymIds: row?.gymIds ?? [], notGymIds: row?.notGymIds ?? [] };
      const { sets, finding } = moveGymFinding(known, found, gymId);
      gymFindings.push(finding);
      // Without a name the next read from the server fills it in.
      if (sets) await putInTx(clientId, { id, name: row?.name ?? nameOf(id) ?? "" }, sets);
    }
    await db.workoutSessions.update(sessionId, { gymId, gymFindings });
  });
  requestSync();
}

/** When each client's list was last read from the server, so screens don't refetch it each time. */
const lastRefresh = new Map<string, number>();
const REFRESH_EVERY_MS = 60_000;

/** Forgets when lists were read, so the next screen reads again (at sign-out). */
export function clearAvailabilityRefresh(): void {
  lastRefresh.clear();
}

/**
 * Refreshes the device's copy from the server when it's more than a minute old, and again when
 * the device comes back online after a failed read.
 */
function useRefresh(clientId: string | null) {
  useEffect(() => {
    if (!clientId) return;
    const refresh = () => {
      const last = lastRefresh.get(clientId) ?? 0;
      if (Date.now() - last < REFRESH_EVERY_MS) return;
      lastRefresh.set(clientId, Date.now());
      void refreshAvailability(clientId).then((ok) => {
        if (!ok) lastRefresh.delete(clientId);
      });
    };
    refresh();
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [clientId]);
}

async function readGyms(clientId: string): Promise<GymRecord[]> {
  const row = await db.cache.get(gymsKey(clientId));
  return Array.isArray(row?.value) ? (row.value as GymRecord[]) : [];
}

async function writeGyms(clientId: string, gyms: GymRecord[]): Promise<void> {
  await db.cache.put({ key: gymsKey(clientId), clientId, value: gyms, savedAt: Date.now() });
}

/** The person's gyms and what is recorded per exercise. Undefined while loading. */
export function useAvailability(clientId: string | null): AvailabilityState | undefined {
  useRefresh(clientId);
  return useLiveQuery(async () => {
    if (!clientId) return { gyms: [], byExercise: new Map() };
    const gyms = await readGyms(clientId);
    const known = new Set(gyms.map((gym) => gym.id));
    const rows = await db.availability.where({ clientId }).toArray();
    const byExercise = new Map<string, GymSets>();
    for (const row of rows) {
      // Rows from before gyms (free text) have no lists until the next read from the server.
      if (!row.gymIds || !row.notGymIds) continue;
      byExercise.set(row.exerciseId, cleanGymSets(row as GymSets, known));
    }
    return { gyms, byExercise };
  }, [clientId]);
}

/** Every row the device has for the client (set or not), for the Settings list. */
export function useAvailabilityRows(clientId: string | null): LocalAvailability[] | undefined {
  useRefresh(clientId);
  return useLiveQuery(
    async () => (clientId ? db.availability.where({ clientId }).toArray() : []),
    [clientId],
  );
}

/**
 * Fills the device's copy from the server. A row changed on this device and not synced yet stays;
 * otherwise the newer of the two wins. A row the server doesn't have (refused, or its exercise
 * deleted) is dropped unless it still waits to sync. Resolves false when offline or the read failed.
 */
export async function refreshAvailability(clientId: string): Promise<boolean> {
  try {
    const res = await api.clients[":clientId"]["exercise-availability"].$get({
      param: { clientId },
    });
    if (!res.ok) return false;
    const { gyms, exercises } = await res.json();
    if (syncUser() !== clientId) return false;
    await db.transaction("rw", db.availability, db.outbox, db.cache, async () => {
      await writeGyms(clientId, gyms);
      const local = new Map(
        (await db.availability.where({ clientId }).toArray()).map((row) => [row.key, row]),
      );
      const rows: LocalAvailability[] = [];
      for (const item of exercises) {
        const key = rowKey(clientId, item.exerciseId);
        const mine = local.get(key);
        const pending = await db.outbox.get(outboxKey("exerciseAvailability", key));
        const keepMine =
          mine?.gymIds !== undefined &&
          (pending !== undefined ||
            (mine.updatedAt != null &&
              (item.updatedAt === null || mine.updatedAt > item.updatedAt)));
        rows.push({
          key,
          clientId,
          exerciseId: item.exerciseId,
          name: item.name,
          primaryMuscles: item.primaryMuscles,
          gymIds: keepMine && mine ? (mine.gymIds ?? []) : item.gymIds,
          notGymIds: keepMine && mine ? (mine.notGymIds ?? []) : item.notGymIds,
          updatedAt: keepMine && mine ? mine.updatedAt : item.updatedAt,
        });
      }
      await db.availability.bulkPut(rows);
      const listed = new Set(rows.map((row) => row.key));
      const gone: string[] = [];
      for (const key of local.keys()) {
        if (listed.has(key)) continue;
        if (!(await db.outbox.get(outboxKey("exerciseAvailability", key)))) gone.push(key);
      }
      await db.availability.bulkDelete(gone);
    });
    return true;
  } catch {
    return false;
  }
}

export type GymEditResult = "ok" | "offline" | "full" | "duplicate" | "failed";

async function gymResult(res: Response): Promise<GymEditResult> {
  if (res.ok) return "ok";
  if (res.status === 409) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    return body?.error?.code === "too_many_gyms" ? "full" : "duplicate";
  }
  return "failed";
}

/** Runs a gym change against the server, then reads the list again so every screen updates. */
async function editGyms(clientId: string, call: () => Promise<Response>): Promise<GymEditResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "offline";
  try {
    const result = await gymResult(await call());
    if (result === "ok") {
      lastRefresh.set(clientId, Date.now());
      await refreshAvailability(clientId);
    }
    return result;
  } catch {
    return "offline";
  }
}

export function addGym(clientId: string, name: string): Promise<GymEditResult> {
  return editGyms(clientId, () => api.me.gyms.$post({ json: { name } }));
}

export function renameGym(clientId: string, gymId: string, name: string): Promise<GymEditResult> {
  return editGyms(clientId, () =>
    api.me.gyms[":gymId"].$patch({ param: { gymId }, json: { name } }),
  );
}

export function removeGym(clientId: string, gymId: string): Promise<GymEditResult> {
  return editGyms(clientId, () => api.me.gyms[":gymId"].$delete({ param: { gymId } }));
}
