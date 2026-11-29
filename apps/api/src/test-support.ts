// Test helpers: a local signing key standing in for Supabase's, and an in-memory store.
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { createTokenVerifier } from "./auth/verify-token";
import { definedFields, type Store, type UserRecord } from "./store";

export interface StoredInvite {
  id: string;
  tokenHash: string;
  coachId: string;
  clientName: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedByUserId: string | null;
}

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
  createdAt?: Date;
  endedAt?: Date | null;
}

/** In-memory stand-in for the Prisma store. */
export function memoryStore(links: Link[] = []) {
  const users = new Map<string, UserRecord>();
  const invites: StoredInvite[] = [];
  const active = (coachId: string | undefined, clientId: string) =>
    links.find(
      (l) =>
        (coachId === undefined || l.coachId === coachId) &&
        l.clientId === clientId &&
        l.status === "active",
    );
  const store: Store = {
    async ensureUser(id, { displayName }) {
      const user = users.get(id) ?? {
        id,
        displayName,
        unitPreference: "kg",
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
    async createInvite(input) {
      const invite = {
        ...input,
        id: `0193a8f0-0000-7000-8000-${String(invites.length + 1).padStart(12, "0")}`,
        acceptedAt: null,
        acceptedByUserId: null,
      };
      invites.push(invite);
      return { id: invite.id, clientName: invite.clientName, expiresAt: invite.expiresAt };
    },
    async findInvite(tokenHash) {
      const invite = invites.find((i) => i.tokenHash === tokenHash);
      if (!invite) return null;
      const { id, coachId, clientName, expiresAt, acceptedAt } = invite;
      const coachName = users.get(coachId)?.displayName ?? "";
      return { id, coachId, coachName, clientName, expiresAt, acceptedAt };
    },
    async acceptInvite(inviteId, clientId, now) {
      if (active(undefined, clientId)) return "hasCoach";
      const invite = invites.find((i) => i.id === inviteId);
      if (!invite || invite.acceptedAt || invite.expiresAt <= now) return "unavailable";
      invite.acceptedAt = now;
      invite.acceptedByUserId = clientId;
      links.push({ coachId: invite.coachId, clientId, status: "active", createdAt: now });
      return "accepted";
    },
    async listClients(coachId) {
      return links
        .filter((l) => l.coachId === coachId && l.status === "active")
        .map((l) => ({
          clientId: l.clientId,
          since: l.createdAt ?? new Date(0),
          name:
            users.get(l.clientId)?.displayName ||
            invites.findLast((i) => i.coachId === coachId && i.acceptedByUserId === l.clientId)
              ?.clientName ||
            null,
        }));
    },
    async findCoach(clientId) {
      const link = active(undefined, clientId);
      if (!link) return null;
      const name = users.get(link.coachId)?.displayName ?? "";
      return { coachId: link.coachId, name, since: link.createdAt ?? new Date(0) };
    },
    async endRelationship(coachId, clientId, now) {
      const link = active(coachId, clientId);
      if (!link) return false;
      link.status = "ended";
      link.endedAt = now;
      return true;
    },
  };
  return { store, users, links, invites };
}

export const COACH_A = "0193a8f0-0000-7000-8000-00000000000a";
export const COACH_B = "0193a8f0-0000-7000-8000-00000000000b";
export const CLIENT_1 = "0193a8f0-0000-7000-8000-000000000001";
export const CLIENT_2 = "0193a8f0-0000-7000-8000-000000000002";
