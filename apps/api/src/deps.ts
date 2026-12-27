import { getDb } from "@formfuel/db";
import { getOrm } from "@formfuel/db/orm";
import type { AuthDeps } from "./auth/middleware";
import { createTokenVerifier, type TokenVerifier } from "./auth/verify-token";
import { createServices } from "./services";
import { prismaStore } from "./store";

/**
 * Production dependencies from the environment: SUPABASE_URL for token verification and
 * DATABASE_URL (read by getDb) for data. Both are resolved on first use, so /health works even
 * when they're missing, and signed-in routes fail with a 500 instead.
 */
export function authFromEnv(): AuthDeps {
  let verifier: TokenVerifier | undefined;
  return {
    verifyToken: (token) => {
      if (!verifier) {
        const supabaseUrl = process.env.SUPABASE_URL;
        if (!supabaseUrl) throw new Error("SUPABASE_URL is not set");
        verifier = createTokenVerifier({ supabaseUrl });
      }
      return verifier(token);
    },
    store: prismaStore(getDb),
  };
}

/** The areas on Prisma 8. Like the store, they connect with DATABASE_URL on first use. */
export const servicesFromEnv = () => createServices(getOrm);
