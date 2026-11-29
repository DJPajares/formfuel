import { createHash, randomBytes } from "node:crypto";

/**
 * Invite tokens: 32 random bytes (256 bits), base64url, so they can't be guessed. Only the
 * SHA-256 hash is stored, and the token itself is returned once, when the coach creates it.
 */
export function newInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
