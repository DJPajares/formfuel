import { createApiClient } from "@formfuel/api/client";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";

/** Base URL of the FormFuel API (docs/environment.md). */
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

// Monotonic counter bumped after every successful mutating API request (POST/PUT/PATCH/DELETE),
// so screens restored from Next.js cache or browser Back/Forward know to silently revalidate.
let mutationVersion = 0;

export function getMutationVersion(): number {
  return mutationVersion;
}

/** Never serve browser HTTP cache for product API reads, and track successful mutations. */
const apiFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, { cache: "no-store", ...init });
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (res.ok && method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    mutationVersion += 1;
  }
  return res;
};

/** Browser API client. Sends the current Supabase access token on every request. */
export const api = createApiClient(API_URL, {
  fetch: apiFetch,
  headers: async (): Promise<Record<string, string>> => {
    if (!isAuthConfigured) return {};
    const { data } = await getSupabase().auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  },
});
