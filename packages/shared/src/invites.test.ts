import { describe, expect, it } from "vitest";
import { INVITE_TTL_DAYS, inviteExpiresAt, isInviteOpen } from "./invites";

const created = new Date("2026-11-29T10:00:00.000Z");

describe("invites", () => {
  it("expire 14 days after creation", () => {
    expect(INVITE_TTL_DAYS).toBe(14);
    expect(inviteExpiresAt(created).toISOString()).toBe("2026-12-13T10:00:00.000Z");
  });

  it("are open until they expire", () => {
    const expiresAt = inviteExpiresAt(created);
    const justBefore = new Date(expiresAt.getTime() - 1);
    expect(isInviteOpen({ acceptedAt: null, expiresAt }, created)).toBe(true);
    expect(isInviteOpen({ acceptedAt: null, expiresAt }, justBefore)).toBe(true);
    expect(isInviteOpen({ acceptedAt: null, expiresAt }, expiresAt)).toBe(false);
  });

  it("work only once", () => {
    const expiresAt = inviteExpiresAt(created);
    expect(isInviteOpen({ acceptedAt: created, expiresAt }, created)).toBe(false);
  });
});
