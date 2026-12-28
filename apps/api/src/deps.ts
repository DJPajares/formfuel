import { getOrm } from "@formfuel/db/orm";
import { createTokenVerifier, type TokenVerifier } from "./auth/verify-token";
import { createServices } from "./services";

// Production dependencies from the environment, resolved on first use: /health works even when a
// variable is missing, and signed-in routes fail with a 500 instead.

/** Checks access tokens against the Supabase project at SUPABASE_URL. */
export function tokenVerifierFromEnv(): TokenVerifier {
  let verifier: TokenVerifier | undefined;
  return (token) => {
    if (!verifier) {
      const supabaseUrl = process.env.SUPABASE_URL;
      if (!supabaseUrl) throw new Error("SUPABASE_URL is not set");
      verifier = createTokenVerifier({ supabaseUrl });
    }
    return verifier(token);
  };
}

/** The services on the database at DATABASE_URL. */
export const servicesFromEnv = () => createServices(getOrm);
