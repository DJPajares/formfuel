import { normalizeAvailability } from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { api } from "@/lib/api";
import { db, enqueue, type LocalAvailability, outboxKey } from "./db";
import { requestSync, syncUser } from "./sync";

// "Available at" (2026-12-08): where the client can do each exercise. Saved on the device first
// and synced in the background, so it can be changed mid-workout with no signal (PRD §20.1).

const rowKey = (clientId: string, exerciseId: string) => `${clientId}:${exerciseId}`;

/** Saves the client's "Available at" for an exercise; blank text clears it. */
export async function saveAvailability(
  clientId: string,
  exercise: { id: string; name: string; primaryMuscles?: readonly string[] },
  text: string,
): Promise<void> {
  const key = rowKey(clientId, exercise.id);
  await db.transaction("rw", db.availability, db.outbox, async () => {
    const existing = await db.availability.get(key);
    await db.availability.put({
      key,
      clientId,
      exerciseId: exercise.id,
      name: exercise.name,
      primaryMuscles: [...(exercise.primaryMuscles ?? existing?.primaryMuscles ?? [])],
      text: normalizeAvailability(text),
      updatedAt: new Date().toISOString(),
    });
    await enqueue("exerciseAvailability", key, clientId);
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

/** The client's "Available at" texts that are set, by exercise id. Undefined while loading. */
export function useAvailabilityMap(clientId: string | null): Map<string, string> | undefined {
  useRefresh(clientId);
  return useLiveQuery(async () => {
    if (!clientId) return new Map<string, string>();
    const rows = await db.availability.where({ clientId }).toArray();
    return new Map(rows.filter((row) => row.text !== "").map((row) => [row.exerciseId, row.text]));
  }, [clientId]);
}

/** Every row the device has for the client (set or not), for the Profile list. */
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
    const { exercises } = await res.json();
    if (syncUser() !== clientId) return false;
    await db.transaction("rw", db.availability, db.outbox, async () => {
      const local = new Map(
        (await db.availability.where({ clientId }).toArray()).map((row) => [row.key, row]),
      );
      const rows: LocalAvailability[] = [];
      for (const item of exercises) {
        const key = rowKey(clientId, item.exerciseId);
        const mine = local.get(key);
        const pending = await db.outbox.get(outboxKey("exerciseAvailability", key));
        const keepText =
          pending !== undefined ||
          (mine?.updatedAt != null && (item.updatedAt === null || mine.updatedAt > item.updatedAt));
        rows.push({
          key,
          clientId,
          exerciseId: item.exerciseId,
          name: item.name,
          primaryMuscles: item.primaryMuscles,
          text: keepText && mine ? mine.text : (item.text ?? ""),
          updatedAt: keepText && mine ? mine.updatedAt : item.updatedAt,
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
