import { clearLastTimeCache } from "@/components/plan-builder/last-time";
import { clearAvailabilityRefresh } from "@/lib/offline/availability";
import { db } from "@/lib/offline/db";
import { flushSync, pauseSync } from "@/lib/offline/sync";
import { api } from "@/lib/api";
import { clearPendingInvite } from "@/lib/pending-invite";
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

/**
 * Deletes the signed-in person's FormFuel account, then signs them out on every device. Resolves
 * false when the account couldn't be deleted: nothing changed and syncing goes on.
 * Throws when the account is gone but signing out failed; `signOutDeleted` tries that again.
 */
export async function deleteAccount(userId: string): Promise<boolean> {
  const resume = await pauseSync();
  try {
    const res = await api.me.$delete();
    if (!res.ok) {
      resume();
      return false;
    }
  } catch {
    resume();
    return false;
  }
  await forgetOffline(userId);
  await signOutDeleted();
  return true;
}

/** Ends every session of a deleted account, or at least this device's when that fails. */
export async function signOutDeleted(): Promise<void> {
  const { auth } = getSupabase();
  const everywhere = await auth.signOut({ scope: "global" });
  if (everywhere.error) {
    const here = await auth.signOut({ scope: "local" });
    if (here.error) throw here.error;
  }
  await clearDevice();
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
