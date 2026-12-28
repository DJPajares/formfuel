import { forbidden } from "../errors";
import type { UserRecord, UserService } from "../services/users";

// Authorization helpers (PRD §3.6). `user` always comes from the verified token (the auth
// middleware), never from the request body or path.

/** The caller has the coach capability. */
export function requireCoach(user: UserRecord): void {
  if (!user.isCoach) throw forbidden();
}

/** The caller is the client themselves. */
export function requireSelf(user: UserRecord, clientId: string): void {
  if (user.id !== clientId) throw forbidden();
}

/** The caller is the client's coach and the relationship is active (not invited or ended). */
export async function requireActiveCoachOf(
  users: UserService,
  user: UserRecord,
  clientId: string,
): Promise<void> {
  if (!(await users.isActiveCoachOf(user.id, clientId))) throw forbidden();
}

/** The caller is the client or their active coach. Returns which, for routes that differ. */
export async function requireClientAccess(
  users: UserService,
  user: UserRecord,
  clientId: string,
): Promise<"self" | "coach"> {
  if (user.id === clientId) return "self";
  await requireActiveCoachOf(users, user, clientId);
  return "coach";
}

/**
 * The caller may set the client's plan and nutrition targets: any of their active coaches (each
 * plans their own calendar for the client), or the client themselves while they train with their
 * own plan in solo mode (PRD §19). Coaches aren't told which plan the client trains with.
 */
export async function requirePlanAuthority(
  users: UserService,
  user: UserRecord,
  clientId: string,
): Promise<void> {
  if (user.id !== clientId) return requireActiveCoachOf(users, user, clientId);
  if (!(await plansOwnTraining(users, user))) throw forbidden();
}

/** The user trains with their own plan, in solo mode, so nobody else plans for them. */
export async function plansOwnTraining(users: UserService, user: UserRecord): Promise<boolean> {
  return user.isCoach && user.selfCoached && (await users.trainingWith(user.id)) === user.id;
}

/**
 * Whose plan a request about `clientId`'s plan reads: a coach reads their own calendar and targets
 * for the client; the client reads the plan they train with (one coach's at a time, or solo).
 */
export async function planOwner(
  users: UserService,
  user: UserRecord,
  clientId: string,
): Promise<string | null> {
  return user.id === clientId ? users.trainingWith(clientId) : user.id;
}
