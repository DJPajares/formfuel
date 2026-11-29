import {
  isAuthError,
  isAuthRetryableFetchError,
  isAuthWeakPasswordError,
} from "@supabase/supabase-js";

/** Offline in a gym basement is common, so say so instead of blaming the user's input. */
export function isConnectionError(error: unknown): boolean {
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return offline || isAuthRetryableFetchError(error);
}

export function isRateLimited(error: unknown): boolean {
  if (!isAuthError(error)) return false;
  return (
    error.status === 429 ||
    error.code === "over_request_rate_limit" ||
    error.code === "over_email_send_rate_limit"
  );
}

export function isEmailNotConfirmed(error: unknown): boolean {
  return isAuthError(error) && error.code === "email_not_confirmed";
}

export function isWeakPassword(error: unknown): boolean {
  return isAuthWeakPasswordError(error) || (isAuthError(error) && error.code === "weak_password");
}

export function isSamePassword(error: unknown): boolean {
  return isAuthError(error) && error.code === "same_password";
}

/** Moves focus to a heading that replaces the control the user just pressed. */
export const focusOnMount = (element: HTMLElement | null) => element?.focus();
