// An invite opened before signing in waits on this device, so sign-in (which returns to `/`)
// can send the person back to accept it. The token lives in the URL fragment (`/invite#<token>`),
// which browsers never send to a server, so it stays out of request logs.

const KEY = "formfuel:pending-invite";

export const inviteUrl = (token: string) => `${window.location.origin}/invite#${token}`;

/** The token from `/invite#<token>`, if the fragment holds one. */
export function tokenFromHash(hash: string): string | undefined {
  const token = hash.replace(/^#/, "");
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

export function savePendingInvite(token: string): void {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // Without storage the person opens the link again after signing in.
  }
}

export function readPendingInvite(): string | undefined {
  try {
    return tokenFromHash(localStorage.getItem(KEY) ?? "");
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
