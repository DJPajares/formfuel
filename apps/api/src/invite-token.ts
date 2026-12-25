import { createHash, randomBytes } from "node:crypto";
import { INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH } from "@formfuel/shared";

/**
 * An invite's code, which its link holds too, so one invite works on the web and in the app. Only
 * its SHA-256 hash is stored, and the code itself is returned once, when the coach creates it.
 */
export function newInviteToken(): string {
  // 256 is a multiple of the alphabet's 32 characters, so each is as likely as the others.
  return Array.from(
    randomBytes(INVITE_CODE_LENGTH),
    (byte) => INVITE_CODE_ALPHABET[byte % INVITE_CODE_ALPHABET.length],
  ).join("");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
