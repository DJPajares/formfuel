import { clearPendingInvite } from "@/lib/pending-invite";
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

/**
 * Signs out and clears what this device kept for the user: the session, and every service
 * worker runtime cache (pages and data), the saved plan overview, and any invite waiting for sign-in. The precache holds only the app shell and stays.
 * The caches are cleared even if the sign-out call throws. The offline store (#18) must be
 * wiped here too.
 */
export async function signOut(): Promise<void> {
  try {
    await getSupabase().auth.signOut({ scope: "local" });
  } finally {
    clearPendingInvite();
    clearCachedOverviews();
    if ("caches" in globalThis) {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => !name.includes("precache")).map((name) => caches.delete(name)),
      );
    }
  }
}
