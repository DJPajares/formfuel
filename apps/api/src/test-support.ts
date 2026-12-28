// Test helpers that need no database: a local signing key standing in for Supabase's.
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { createTokenVerifier } from "./auth/verify-token";
import type { Services } from "./services";

/** For tests that reach no data. One that does needs a real database. */
export const noServices = new Proxy({} as Services, {
  get: (_services, area) =>
    new Proxy(
      {},
      {
        get() {
          throw new Error(`The ${String(area)} service needs a database: use test-database.ts.`);
        },
      },
    ),
});

export const SUPABASE_URL = "https://project.supabase.test";
const ISSUER = `${SUPABASE_URL}/auth/v1`;

export async function testKeys() {
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "ES256" };
  const verifyToken = createTokenVerifier({
    supabaseUrl: SUPABASE_URL,
    keys: createLocalJWKSet({ keys: [jwk] }),
  });

  /** Signs an access token shaped like Supabase's. Override claims to make bad ones. */
  function sign(sub: string, claims: Record<string, unknown> = {}, expiresIn = "1h") {
    return new SignJWT({ role: "authenticated", aal: "aal1", ...claims })
      .setProtectedHeader({ alg: "ES256", kid: "test-key" })
      .setSubject(sub)
      .setIssuer(ISSUER)
      .setAudience("authenticated")
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(privateKey);
  }

  return { verifyToken, sign, privateKey };
}
