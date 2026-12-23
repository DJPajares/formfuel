import { createApiClient } from "@formfuel/api/client";
import type { Session } from "@supabase/supabase-js";
import { fetchWithTimeout } from "./fetch";

export const api = createApiClient(process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000", {
  fetch: fetchWithTimeout,
});

/**
 * Request options that act as `session`. Passed on each call, not looked up by the client, so
 * records are never sent with another person's token when the account changes mid-request.
 */
export const as = (session: Session) => ({
  headers: { Authorization: `Bearer ${session.access_token}` },
});
