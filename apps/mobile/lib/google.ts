import * as WebBrowser from "expo-web-browser";
import { authProblem, supabase } from "./supabase";

/** Where Google sign-in comes back to. Supabase must list it as an allowed redirect URL. */
const RETURN_URL = "formfuel://google-auth";
const CHECK_TIMEOUT_MS = 3_000;

/** Whether a link that opened the app is the end of a Google sign-in, which is no screen. */
export const isGoogleReturn = (path: string) => /^(\w+:\/\/)?\/*google-auth\b/.test(path);

/**
 * Whether Google is turned on for the auth project. When it isn't, Supabase answers with a bare
 * error page, so check first. If the check itself fails, let the sign-in decide.
 */
async function googleEnabled(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "" },
      signal: controller.signal,
    });
    if (!res.ok) return true;
    const settings = (await res.json()) as { external?: { google?: boolean } };
    return settings.external?.google !== false;
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}

export type GoogleResult = "signedIn" | "cancelled" | "unavailable" | "offline" | "failed";

/** Signs in with Google in a browser sheet, or creates the account. */
export async function signInWithGoogle(): Promise<GoogleResult> {
  if (!(await googleEnabled())) return "unavailable";
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: RETURN_URL, skipBrowserRedirect: true },
    });
    if (error) return "failed";
    const result = await WebBrowser.openAuthSessionAsync(data.url, RETURN_URL);
    if (result.type !== "success") return "cancelled";
    // Read by hand: the phone's own URL type doesn't read the query of an app link.
    const code = /[?&]code=([^&#]+)/.exec(result.url)?.[1];
    if (!code) return "failed";
    const exchanged = await supabase.auth.exchangeCodeForSession(decodeURIComponent(code));
    if (!exchanged.error) return "signedIn";
    return authProblem(exchanged.error) === "offline" ? "offline" : "failed";
  } catch {
    return "failed";
  }
}
