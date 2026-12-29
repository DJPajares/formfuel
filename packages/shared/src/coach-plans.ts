/**
 * The account plans, smallest first (PRD §14.3). Free is a client account; Pro and Plus can coach,
 * with every feature, and differ only in the client limit.
 */
export const COACH_PLANS = ["free", "pro", "plus"] as const;
export type CoachPlan = (typeof COACH_PLANS)[number];

/** The most connected clients each plan can invite up to. */
export const CLIENT_LIMITS: Record<CoachPlan, number> = { free: 0, pro: 15, plus: 50 };

/**
 * Whether a coach can make another invite. It counts connected clients, also those training with
 * someone else's plan: a count that dropped would tell the coach about a private switch. Being over
 * the limit, say after moving to a smaller plan, changes nothing for the clients they have.
 */
export const canInvite = (plan: CoachPlan, clients: number): boolean =>
  clients < CLIENT_LIMITS[plan];
