// Test helpers: a local signing key standing in for Supabase's, and an in-memory store.
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { createTokenVerifier } from "./auth/verify-token";
import { definedFields, type Store, type UserRecord } from "./store";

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

export interface Link {
  coachId: string;
  clientId: string;
  status: "invited" | "active" | "ended";
}

export function memoryStore(links: Link[] = []) {
  const users = new Map<string, UserRecord>();
  const store: Store = {
    async ensureUser(id, { displayName }) {
      const user = users.get(id) ?? {
        id,
        displayName,
        unitPreference: "kg",
        timezone: "UTC",
        isCoach: false,
      };
      users.set(id, user);
      return user;
    },
    async updateUser(id, update) {
      const user = { ...users.get(id)!, ...definedFields(update) };
      users.set(id, user);
      return user;
    },
    async isActiveCoachOf(coachId, clientId) {
      return links.some(
        (l) => l.coachId === coachId && l.clientId === clientId && l.status === "active",
      );
    },
    async hasActiveCoach(clientId) {
      return links.some((l) => l.clientId === clientId && l.status === "active");
    },
  };
  return { store, users, links };
}

export const COACH_A = "0193a8f0-0000-7000-8000-00000000000a";
export const COACH_B = "0193a8f0-0000-7000-8000-00000000000b";
export const CLIENT_1 = "0193a8f0-0000-7000-8000-000000000001";
export const CLIENT_2 = "0193a8f0-0000-7000-8000-000000000002";
