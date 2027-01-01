import { clearLastTimeCache } from "@/components/plan-builder/last-time";
import { clearAvailabilityRefresh } from "@/lib/offline/availability";
import { db } from "@/lib/offline/db";
import { flushSync, pauseSync } from "@/lib/offline/sync";
import { api } from "@/lib/api";
import { clearPendingInvite } from "@/lib/pending-invite";
import { clearDraftsOf } from "@/lib/plan-types";
import { cancelRestNotification } from "@/lib/rest-notify";
import { getSupabase } from "@/lib/supabase/client";

/** Prefix of the client's last plan overview kept on this device (components/client-plan.tsx). */
export const OVERVIEW_CACHE_PREFIX = "formfuel:overview:";

export function clearCachedOverviews(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(OVERVIEW_CACHE_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Nothing to clear.
  }
}

/** Prefix of the client's own training or rest day choices, by client id and date. */
export const DAY_TYPE_OVERRIDE_PREFIX = "formfuel:day-type-override:";

const FLUSH_TIMEOUT_MS = 3_000;

/**
 * Empties the device's offline store, except changes that still wait to sync: those stay, under
 * their owner's id, so going offline before signing out never loses a logged entry. Nobody else
 * can see or send them; they sync when that person signs in again.
 */
export async function clearOfflineStore(): Promise<void> {
  try {
    await db.transaction("rw", db.tables, async () => {
      const pending = new Set((await db.outbox.toArray()).map((item) => item.id));
      await db.cache.clear();
      for (const table of [
        db.foodEntries,
        db.favoriteMeals,
        db.fuelMenuItems,
        db.workoutSessions,
        db.loggedSets,
        db.notes,
        db.availability,
        db.checkIns,
      ]) {
        const ids = (await table.toCollection().primaryKeys()).filter((id) => !pending.has(id));
        await table.bulkDelete(ids);
      }
      // A kept session's rest timer is device-only: dropping it means no rest notification shows
      // the last person's next set after sign-out (lib/rest-notify.ts checks it when due).
      await db.workoutSessions.toCollection().modify({ rest: null });
    });
    cancelRestNotification();
  } catch {
    // IndexedDB may be unavailable; then nothing was stored.
  }
}

/** Removes everything this device stored for one person, including changes waiting to sync. */
async function forgetOffline(userId: string): Promise<void> {
  try {
    await db.transaction("rw", db.tables, async () => {
      for (const table of db.tables) {
        await table.filter((row: { clientId?: string }) => row.clientId === userId).delete();
      }
    });
  } catch {
    // IndexedDB may be unavailable; then nothing was stored.
  }
}

/** Personal keys outside the offline store: training-day choices and unsaved plan drafts. */
function forgetLocalKeys(userId: string): void {
  clearDraftsOf(userId);
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(`${DAY_TYPE_OVERRIDE_PREFIX}${userId}:`)) localStorage.removeItem(key);
    }
  } catch {
    // Nothing to clear.
  }
}

let resumeSync: (() => void) | null = null;

/** Syncing starts again after a deletion that was refused or given up on. */
export function stopDeleting(): void {
  resumeSync?.();
  resumeSync = null;
}

/**
 * Deletes the signed-in person's FormFuel account and what this device kept for them. Follow
 * "deleted" with `signOutDeleted`.
 *
 * "refused": nothing changed. "unknown": no clear answer, so it may be gone. Syncing then stays
 * paused, because a late upload would bring the account back, until another try or `stopDeleting`.
 */
export async function deleteAccount(userId: string): Promise<"deleted" | "refused" | "unknown"> {
  resumeSync ??= await pauseSync();
  // Another tab may have switched accounts: only ever delete the one this page shows.
  const { data } = await getSupabase().auth.getSession();
  if (data.session?.user.id !== userId) {
    stopDeleting();
    return "refused";
  }
  // Safe to repeat, so one lost answer gets a second try.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await api.me.$delete();
      if (res.ok) {
        resumeSync = null;
        forgetLocalKeys(userId);
        await forgetOffline(userId);
        return "deleted";
      }
      // Only a first answer proves nothing happened; after a lost one, it may have.
      if ((res.status as number) < 500 && attempt === 0) {
        stopDeleting();
        return "refused";
      }
    } catch {
      // No answer: it may or may not have happened.
    }
  }
  return "unknown";
}

/**
 * Ends every session of a deleted account. Resolves false when only this device could be signed
 * out, and throws when not even that worked.
 */
export async function signOutDeleted(): Promise<boolean> {
  const { auth } = getSupabase();
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!(await auth.signOut({ scope: "global" })).error) return true;
    }
    // This can report an error (offline) after the session here has already ended.
    const { error } = await auth.signOut({ scope: "local" });
    if (error && (await auth.getSession()).data.session) throw error;
    return false;
  } finally {
    await clearDevice();
  }
}

/**
 * Signs out and clears what this device kept for the user: the session, and every service
 * worker runtime cache (pages and data), the saved plan overview, and any invite waiting for sign-in. The precache holds only the app shell and stays.
 * The caches are cleared even if the sign-out call throws. Changes still waiting to sync get
 * a few seconds to send first; then the offline store is cleared too.
 */
export async function signOut(): Promise<void> {
  await Promise.race([
    flushSync().catch(() => false),
    new Promise((resolve) => setTimeout(resolve, FLUSH_TIMEOUT_MS)),
  ]);
  try {
    await getSupabase().auth.signOut({ scope: "local" });
  } finally {
    await clearDevice();
  }
}

async function clearDevice(): Promise<void> {
  clearPendingInvite();
  clearCachedOverviews();
  clearLastTimeCache();
  clearAvailabilityRefresh();
  await clearOfflineStore();
  if ("caches" in globalThis) {
    const names = await caches.keys();
    await Promise.all(
      names.filter((name) => !name.includes("precache")).map((name) => caches.delete(name)),
    );
  }
}
