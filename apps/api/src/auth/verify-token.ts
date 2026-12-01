import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { PROFILE_LIMITS } from "@formfuel/shared";

/** What the API takes from a verified Supabase access token. Identity comes only from here. */
export interface VerifiedToken {
  userId: string;
  /** The name the identity provider gave (Google), used once as the default display name. */
  name?: string | undefined;
}

export type TokenVerifier = (token: string) => Promise<VerifiedToken>;

/** Thrown for a token that is missing claims, expired, or not signed by the project. */
export class InvalidTokenError extends Error {
  override name = "InvalidTokenError";
}

const INVALID_TOKEN_CODES = new Set([
  "ERR_JWT_EXPIRED",
  "ERR_JWT_CLAIM_VALIDATION_FAILED",
  "ERR_JWT_INVALID",
  "ERR_JWS_INVALID",
  "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
  "ERR_JWKS_NO_MATCHING_KEY",
  "ERR_JOSE_ALG_NOT_ALLOWED",
  "ERR_JOSE_NOT_SUPPORTED",
]);

/**
 * Verifies Supabase access tokens against the project's JWKS (asymmetric signing keys). jose
 * caches the key set, so a request costs no Auth call. Network failures while fetching the key
 * set are rethrown as-is (a 500), not reported as a bad token.
 */
export function createTokenVerifier(options: {
  supabaseUrl: string;
  /** Tests pass a local key set; production fetches `/auth/v1/.well-known/jwks.json`. */
  keys?: JWTVerifyGetKey;
}): TokenVerifier {
  const issuer = `${options.supabaseUrl.replace(/\/+$/, "")}/auth/v1`;
  const keys = options.keys ?? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));

  return async (token) => {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, keys, {
        issuer,
        audience: "authenticated",
        algorithms: ["ES256", "RS256", "EdDSA"],
        requiredClaims: ["sub", "exp"],
      }));
    } catch (err) {
      if (err instanceof errors.JOSEError && INVALID_TOKEN_CODES.has(err.code)) {
        throw new InvalidTokenError(err.code);
      }
      throw err;
    }

    if (payload.role !== "authenticated" || payload.is_anonymous === true || !payload.sub) {
      throw new InvalidTokenError("not an authenticated user");
    }

    const metadata = (payload.user_metadata ?? {}) as Record<string, unknown>;
    const name = [metadata.full_name, metadata.name].find(
      (value): value is string => typeof value === "string" && value.trim() !== "",
    );
    return { userId: payload.sub, name: name?.trim().slice(0, PROFILE_LIMITS.displayNameMax) };
  };
}
