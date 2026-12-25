import {
  createClient,
  isAuthError,
  isAuthRetryableFetchError,
  type Session,
} from "@supabase/supabase-js";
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
      // Google sends back a one-time code that only this phone can use.
      flowType: "pkce",
    },
  },
);

// Tokens are only renewed while the app is on screen; a phone suspends the timer otherwise.
AppState.addEventListener("change", (state) => {
  if (state === "active") void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});

/** What can go wrong with any of these. "failed" covers the rest. */
export type AuthProblem = "offline" | "rateLimited" | "failed";

export function authProblem(error: unknown): AuthProblem {
  if (isAuthRetryableFetchError(error)) return "offline";
  return isAuthError(error) && error.status === 429 ? "rateLimited" : "failed";
}
const codeOf = (error: unknown) => (isAuthError(error) ? error.code : undefined);

/** Runs a request to Supabase Auth, and gives its error back whether it returned or threw it. */
async function attempt<T extends { error: unknown }>(request: () => Promise<T>) {
  try {
    return await request();
  } catch (error) {
    return { error: error ?? new Error("auth_failed"), data: null };
  }
}

export type SignInResult = "signedIn" | "invalidCredentials" | "emailNotConfirmed" | AuthProblem;

export async function signIn(email: string, password: string): Promise<SignInResult> {
  const { error } = await attempt(() => supabase.auth.signInWithPassword({ email, password }));
  if (!error) return "signedIn";
  if (codeOf(error) === "invalid_credentials") return "invalidCredentials";
  return codeOf(error) === "email_not_confirmed" ? "emailNotConfirmed" : authProblem(error);
}

export type SignUpResult = "signedIn" | "codeSent" | "weakPassword" | AuthProblem;

export async function signUp(name: string, email: string, password: string): Promise<SignUpResult> {
  const { data, error } = await attempt(() =>
    supabase.auth.signUp({
      email,
      password,
      // The API takes this as the starting display name, as it does Google's.
      options: { data: { full_name: name } },
    }),
  );
  if (!error) return data?.session ? "signedIn" : "codeSent";
  return codeOf(error) === "weak_password" ? "weakPassword" : authProblem(error);
}

/** Why a one-time code is emailed: to confirm a new account, or to reset a password. */
export type CodeFor = "signup" | "recovery";

/** Emails a one-time code. Null when it is on its way. */
export async function sendCode(reason: CodeFor, email: string): Promise<AuthProblem | null> {
  const { error } = await attempt<{ error: unknown }>(() =>
    reason === "signup"
      ? supabase.auth.resend({ type: "signup", email })
      : supabase.auth.resetPasswordForEmail(email),
  );
  return error ? authProblem(error) : null;
}

/** Checks an emailed code. For a new account that signs in; for a password, `setNewPassword` does. */
export async function verifyCode(
  reason: CodeFor,
  email: string,
  token: string,
): Promise<AuthProblem | null> {
  const { error } = await attempt(() => supabase.auth.verifyOtp({ email, token, type: reason }));
  return error ? authProblem(error) : null;
}

export type PasswordProblem = "weakPassword" | "samePassword" | AuthProblem;

/** Sets a new password after `verifyCode`, and signs in. */
export async function setNewPassword(password: string): Promise<PasswordProblem | null> {
  const { error } = await attempt(() => supabase.auth.updateUser({ password }));
  if (!error) return null;
  if (codeOf(error) === "weak_password") return "weakPassword";
  return codeOf(error) === "same_password" ? "samePassword" : authProblem(error);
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
    // A reset code was right, but the new password comes first. Saving it calls again.
    if (event === "PASSWORD_RECOVERY") return;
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

let deleting = false;

/**
 * Holds back every call to the API while an account is being deleted: one that arrives late would
 * start the account again.
 */
export function holdCalls(hold: boolean): void {
  deleting = hold;
}

/** The session to call the API with, or null when offline too long, signed out or held back. */
export async function currentSession(): Promise<Session | null> {
  if (deleting) return null;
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

/**
 * Ends every session of a deleted account. False when only this phone could be signed out. Throws
 * when not even that worked.
 */
export async function signOutEverywhere(): Promise<boolean> {
  for (let tries = 0; tries < 2; tries += 1) {
    if (!(await supabase.auth.signOut({ scope: "global" })).error) return true;
  }
  const { error } = await supabase.auth.signOut({ scope: "local" });
  // Offline this can report an error after the session here has already ended.
  if (error && localStorage.getItem(AUTH_KEY) !== null) throw error;
  return false;
}

/** How the person signs in, such as "email" or "google". Null when the phone can't tell. */
export async function signInMethod(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ? (data.session.user.app_metadata.provider ?? "email") : null;
}
