import { createMiddleware } from "hono/factory";
import { unauthorized } from "../errors";
import type { Store, UserRecord } from "../store";
import { InvalidTokenError, type TokenVerifier } from "./verify-token";

export interface AuthDeps {
  verifyToken: TokenVerifier;
  store: Store;
}

export interface AuthEnv {
  Variables: { user: UserRecord };
}

/**
 * Requires a valid Supabase access token in `Authorization: Bearer`, then loads the caller's
 * user row (creating it on first use). Never logs the token or anything from it.
 */
export function requireAuth({ verifyToken, store }: AuthDeps) {
  return createMiddleware<AuthEnv>(async (c, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(c.req.header("Authorization") ?? "")?.[1];
    if (!token) throw unauthorized();

    let identity;
    try {
      identity = await verifyToken(token);
    } catch (err) {
      if (err instanceof InvalidTokenError) throw unauthorized();
      throw err;
    }

    c.set("user", await store.ensureUser(identity.userId, { displayName: identity.name ?? "" }));
    await next();
  });
}
