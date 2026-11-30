import { forbidden } from "../errors";
import type { Store, UserRecord } from "../store";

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
  store: Store,
  user: UserRecord,
  clientId: string,
): Promise<void> {
  if (!(await store.isActiveCoachOf(user.id, clientId))) throw forbidden();
}

/** The caller is the client or their active coach. Returns which, for routes that differ. */
export async function requireClientAccess(
  store: Store,
  user: UserRecord,
  clientId: string,
): Promise<"self" | "coach"> {
  if (user.id === clientId) return "self";
  await requireActiveCoachOf(store, user, clientId);
  return "coach";
}

/**
 * The caller may set the client's plan and nutrition targets: their active coach, or the client
 * themselves in solo mode (PRD §19). Solo mode pauses while the client has an active coach, so
 * only the coach assigns plans and sets targets then. A self-assigned plan stays active until the
 * coach assigns another. The coach check isn't in the write's transaction: an invite accepted at
 * the same instant can let one last solo write through, which exposes nothing to anyone.
 */
export async function requirePlanAuthority(
  store: Store,
  user: UserRecord,
  clientId: string,
): Promise<void> {
  if (user.id !== clientId) return requireActiveCoachOf(store, user, clientId);
  if (!user.isCoach || !user.selfCoached || (await store.hasActiveCoach(user.id))) {
    throw forbidden();
  }
}
