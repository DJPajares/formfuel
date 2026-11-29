/** Invite links work once and expire 14 days after they're created (PRD §14.2). */
export const INVITE_TTL_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** When an invite created at `createdAt` stops working. A UTC instant, not a calendar date. */
export function inviteExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + INVITE_TTL_DAYS * DAY_MS);
}

/** An invite can be accepted only while it's unused and before it expires. */
export function isInviteOpen(
  invite: { acceptedAt: Date | null; expiresAt: Date },
  now: Date,
): boolean {
  return invite.acceptedAt === null && now.getTime() < invite.expiresAt.getTime();
}
