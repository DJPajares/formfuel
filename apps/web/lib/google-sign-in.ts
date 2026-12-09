import { isConnectionError } from "@/lib/auth-errors";
import { getSupabase } from "@/lib/supabase/client";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

/** What happened when the person tapped "Continue with Google" (on success the page leaves). */
export type GoogleStart = "started" | "unavailable" | "offline" | "failed";

const CHECK_TIMEOUT_MS = 3_000;

/**
 * Whether Google is turned on for the auth project. When it isn't, Supabase answers the
 * redirect with a bare JSON error page, so check first and say so in the app instead. If the
 * check itself fails, assume it's on and let the redirect decide.
 */
async function googleEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
      // A stalled check must not hold the form busy: give up and let the redirect decide.
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (!res.ok) return true;
    const settings = (await res.json()) as { external?: { google?: boolean } };
    return settings.external?.google !== false;
  } catch {
    return true;
  }
}

/** Sends the browser to Google; it comes back to /auth/callback. Signs in or creates the account. */
export async function startGoogleSignIn(): Promise<GoogleStart> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "offline";
  if (!(await googleEnabled())) return "unavailable";
  try {
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (!error) return "started";
    return isConnectionError(error) ? "offline" : "failed";
  } catch (error) {
    return isConnectionError(error) ? "offline" : "failed";
  }
}
