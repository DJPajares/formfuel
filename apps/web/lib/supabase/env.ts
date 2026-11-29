/** Supabase project URL and publishable key. Both are public; auth is the only use (AGENTS.md). */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const isAuthConfigured = SUPABASE_URL !== "" && SUPABASE_PUBLISHABLE_KEY !== "";
