// Test helpers: a local signing key standing in for Supabase's, and an in-memory store.
import { resolveTrainingWith } from "@formfuel/shared";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { createTokenVerifier } from "./auth/verify-token";
import type { Services } from "./services";
import { definedFields, type ExerciseRecord, type Store, type UserRecord } from "./store";

/** For tests on the in-memory store: an area that has moved to a service needs a real database. */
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

export interface Link {
  coachId: string;
  clientId: string;
  status: "invited" | "active" | "ended";
  createdAt?: Date;
  endedAt?: Date | null;
}

export interface MemoryExercise extends Omit<ExerciseRecord, "category"> {
  category?: string;
  ownerCoachId: string | null;
  /** Kept only for other people's history, out of every library (account deletion). */
  retiredAt?: Date | null;
}

export interface MemorySession {
  id?: string;
  clientId: string;
}

const removeWhere = <T>(list: T[], gone: (row: T) => boolean) => {
  for (let i = list.length - 1; i >= 0; i--) if (gone(list[i]!)) list.splice(i, 1);
};
const removeRows = <T>(table: Map<string, T>, gone: (row: T) => boolean) => {
  for (const [key, row] of table) if (gone(row)) table.delete(key);
};

export function memoryStore(
  links: Link[] = [],
  initialExercises: MemoryExercise[] = [],
  initialSessions: MemorySession[] = [],
) {
  // Tests may leave out selfCoached; reads fill in the default like the database does.
  const users = new Map<
    string,
    Omit<UserRecord, "selfCoached" | "trainingDaysPerWeek"> & {
      selfCoached?: boolean;
      trainingDaysPerWeek?: number | null;
    }
  >();
  const readUser = (id: string): UserRecord | undefined => {
    const user = users.get(id);
    return user && { selfCoached: false, trainingDaysPerWeek: null, ...user };
  };
  /** Each client's pick of whose plan they train with (User.trainingWithId). */
  const trainingWithIds = new Map<string, string>();
  const exercises = new Map<string, MemoryExercise>(initialExercises.map((e) => [e.id, e]));
  const sessions: MemorySession[] = [...initialSessions];
  const loggedSets = new Map<string, { sessionId: string; exerciseId: string }>();
  const store: Store = {
    async ensureUser(id, { displayName }) {
      const user = readUser(id) ?? {
        id,
        displayName,
        unitPreference: "kg",
        isCoach: false,
        selfCoached: false,
        trainingDaysPerWeek: null,
      };
      users.set(id, user);
      return user;
    },
    async updateUser(id, update) {
      const user = { ...readUser(id)!, ...definedFields(update) };
      users.set(id, user);
      return user;
    },
    async deleteUser(id, now) {
      for (const [exerciseId, exercise] of exercises) {
        if (exercise.ownerCoachId !== id) continue;
        const keep = [...loggedSets.values()].some(
          (set) =>
            set.exerciseId === exerciseId &&
            sessions.some((x) => x.id === set.sessionId && x.clientId !== id),
        );
        if (!keep) exercises.delete(exerciseId);
        else {
          exercises.set(exerciseId, {
            ...exercise,
            ownerCoachId: null,
            retiredAt: now,
            defaultCues: [],
            videoUrl: null,
            imagePath: null,
          });
        }
      }
      const mine = (row: { clientId: string }) => row.clientId === id;
      removeRows(loggedSets, (set) => sessions.some((x) => x.id === set.sessionId && mine(x)));
      removeWhere(sessions, mine);
      removeWhere(links, (link) => mine(link) || link.coachId === id);
      trainingWithIds.delete(id);
      for (const [clientId, coachId] of trainingWithIds) {
        if (coachId === id) trainingWithIds.delete(clientId);
      }
      users.delete(id);
    },
    async isActiveCoachOf(coachId, clientId) {
      return links.some(
        (l) => l.coachId === coachId && l.clientId === clientId && l.status === "active",
      );
    },
    async hasActiveCoach(clientId) {
      return links.some((l) => l.clientId === clientId && l.status === "active");
    },
    async trainingWith(clientId) {
      const user = readUser(clientId);
      if (!user) return null;
      return resolveTrainingWith({
        clientId,
        chosen: trainingWithIds.get(clientId) ?? null,
        solo: user.isCoach && user.selfCoached,
        coachIds: links
          .filter((l) => l.clientId === clientId && l.status === "active")
          .map((l) => l.coachId),
      });
    },
  };
  return {
    store,
    users,
    links,
    /** Whose plan each client chose to train with. */
    trainingWithIds,
    exercises,
    sessions,
    loggedSets,
  };
}

export const COACH_A = "0193a8f0-0000-7000-8000-00000000000a";
export const COACH_B = "0193a8f0-0000-7000-8000-00000000000b";
export const CLIENT_1 = "0193a8f0-0000-7000-8000-000000000001";
export const CLIENT_2 = "0193a8f0-0000-7000-8000-000000000002";
