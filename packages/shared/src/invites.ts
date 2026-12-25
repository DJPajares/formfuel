/** Invites work once and expire 14 days after they're created (PRD §14.2). */
export const INVITE_TTL_DAYS = 14;

/** What an invite code is made of (Crockford's Base32): no I, L, O or U, which are easily misread. */
export const INVITE_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 50 bits: short enough to type, long enough that open invites can't be found by guessing. */
export const INVITE_CODE_LENGTH = 10;

const CODE = "[0-9A-HJKMNP-TV-Z]{10}";
// Links made before invites had codes: 32 random bytes in base64url.
const OLD_TOKEN = "[A-Za-z0-9_-]{43}";

/** What the API accepts as an invite: its code, or the token of an older link. */
export const INVITE_TOKEN_PATTERN = new RegExp(`^(?:${CODE}|${OLD_TOKEN})$`);

/** "K7M4Q2XPDH" as "K7M4Q-2XPDH", to read out and to type. */
export const formatInviteCode = (code: string): string => `${code.slice(0, 5)}-${code.slice(5)}`;

/** A typed code as the API knows it, or null when it isn't one. */
function codeFrom(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return new RegExp(`^${CODE}$`).test(code) ? code : null;
}

/**
 * The invite in what a person typed or pasted: a code, a link (`/invite#…`), or the coach's whole
 * message. Null when there is none, or when the link was cut off.
 */
export function inviteTokenFrom(text: string): string | null {
  const link = /#([\w-]+)/.exec(text)?.[1];
  if (link) return new RegExp(`^${OLD_TOKEN}$`).test(link) ? link : codeFrom(link);
  const typed = text.trim();
  if (new RegExp(`^${OLD_TOKEN}$`).test(typed)) return typed;
  return codeFrom(typed) ?? codeFrom(/\b[a-z0-9]{5}-[a-z0-9]{5}\b/i.exec(typed)?.[0] ?? "");
}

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
