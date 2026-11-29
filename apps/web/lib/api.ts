import { createApiClient } from "@formfuel/api/client";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";

/** Base URL of the FormFuel API (docs/environment.md). */
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

/** Browser API client. Sends the current Supabase access token on every request. */
export const api = createApiClient(API_URL, {
  headers: async (): Promise<Record<string, string>> => {
    if (!isAuthConfigured) return {};
    const { data } = await getSupabase().auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  },
});
