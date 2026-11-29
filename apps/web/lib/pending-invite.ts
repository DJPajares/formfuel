// An invite opened before signing in waits on this device, so sign-in (which returns to `/`)
// can send the person back to accept it. The token lives in the URL fragment (`/invite#<token>`),
// which browsers never send to a server, so it stays out of request logs.

import { INVITE_TOKEN_PATTERN } from "@formfuel/shared";

const KEY = "formfuel:pending-invite";
/** Long enough to sign in, short enough not to greet the next person on a shared device. */
const PENDING_MS = 60 * 60 * 1000;

export const inviteUrl = (token: string) => `${window.location.origin}/invite#${token}`;

/** The token from `/invite#<token>`, if the fragment holds one. */
export function tokenFromHash(hash: string): string | undefined {
  const token = hash.replace(/^#/, "");
  return INVITE_TOKEN_PATTERN.test(token) ? token : undefined;
}

export function savePendingInvite(token: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ token, savedAt: Date.now() }));
  } catch {
    // Without storage the person opens the link again after signing in.
  }
}

export function readPendingInvite(): string | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
      token?: unknown;
      savedAt?: unknown;
    } | null;
    if (typeof saved?.token !== "string" || typeof saved.savedAt !== "number") return undefined;
    if (Date.now() - saved.savedAt > PENDING_MS) return undefined;
    return tokenFromHash(saved.token);
  } catch {
    return undefined;
  }
}

export function clearPendingInvite(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
