import { createClient, isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
// oxlint-disable-next-line import/no-unassigned-import -- adds the localStorage used below
import "expo-sqlite/localStorage/install";
import { AppState } from "react-native";
import { fetchWithTimeout } from "./fetch";
import { clearSaved } from "./saved";

const AUTH_KEY = "formfuel:auth";
const ACCOUNT_KEY = "formfuel:account";

/** Supabase, for sign-in only. Product data goes through the API (AGENTS.md). */
export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  {
    global: { fetch: fetchWithTimeout },
    auth: {
      storage: localStorage,
      storageKey: AUTH_KEY,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

// Tokens are only renewed while the app is on screen; a phone suspends the timer otherwise.
AppState.addEventListener("change", (state) => {
  if (state === "active") void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});

export type SignInResult = "signedIn" | "offline" | "rateLimited" | "invalidCredentials" | "failed";

export async function signIn(email: string, password: string): Promise<SignInResult> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return "signedIn";
  if (isAuthRetryableFetchError(error)) return "offline";
  if (error.status === 429) return "rateLimited";
  return error.code === "invalid_credentials" ? "invalidCredentials" : "failed";
}

/** Who the phone is signed in as. */
export type Account = { id: string; email: string };

/**
 * The signed-in person, kept apart from Supabase's session: offline, once the token has expired,
 * Supabase reports no session, and logging sets in a gym basement must still work.
 */
export function savedAccount(): Account | null {
  const saved = localStorage.getItem(ACCOUNT_KEY);
  return saved ? (JSON.parse(saved) as Account) : null;
}

/** Calls back when the person signs in, signs out, or the server ends their session. */
export function onAccountChange(callback: (account: Account | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (session) {
      const account = { id: session.user.id, email: session.user.email ?? "" };
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
      callback(account);
    } else if (event === "SIGNED_OUT" || localStorage.getItem(AUTH_KEY) === null) {
      // Offline with an expired token there is no session either, but it is still stored.
      const account = savedAccount();
      if (account) clearSaved(account.id);
      localStorage.removeItem(ACCOUNT_KEY);
      callback(null);
    }
  });
  return () => data.subscription.unsubscribe();
}

/** The session to call the API with, or null when offline too long or signed out. */
export async function currentSession(): Promise<Session | null> {
  return (await supabase.auth.getSession()).data.session;
}

/** Calls back each time the login token is renewed. */
export function onTokenRenewed(callback: () => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((event) => {
    // Later, not here: Supabase holds its lock while listeners run.
    if (event === "TOKEN_REFRESHED") setTimeout(callback, 0);
  });
  return () => data.subscription.unsubscribe();
}

/** Signs this phone out, also offline. `onAccountChange` hears about it. */
export async function signOut(): Promise<void> {
  await supabase.auth.signOut({ scope: "local" });
}
