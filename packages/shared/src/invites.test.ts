import { describe, expect, it } from "vitest";
import {
  formatInviteCode,
  INVITE_TOKEN_PATTERN,
  INVITE_TTL_DAYS,
  inviteExpiresAt,
  inviteTokenFrom,
  isInviteOpen,
} from "./invites";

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

describe("an invite typed or pasted", () => {
  const CODE = "K7M4Q2XP0H";
  const OLD = "Ab3_-".repeat(8) + "xyz";

  it("is found in a code, however it was typed", () => {
    expect(formatInviteCode(CODE)).toBe("K7M4Q-2XP0H");
    for (const typed of [CODE, "K7M4Q-2XP0H", " k7m4q 2xp0h ", "k7m4q-2xpoh"]) {
      expect(inviteTokenFrom(typed)).toBe(CODE);
    }
    expect(inviteTokenFrom("I1L00-00000")).toBe("1110000000");
  });

  it("is found in a link and in the message around it", () => {
    expect(inviteTokenFrom(`https://example.com/invite#${CODE}`)).toBe(CODE);
    expect(
      inviteTokenFrom(`Join me: https://example.com/invite#${CODE}\nOr enter code K7M4Q-2XP0H.`),
    ).toBe(CODE);
    expect(inviteTokenFrom("Enter code K7M4Q-2XP0H in the app.")).toBe(CODE);
  });

  it("still works for links made before codes", () => {
    expect(inviteTokenFrom(`Join me: https://example.com/invite#${OLD}\nSee you!`)).toBe(OLD);
    expect(inviteTokenFrom(` ${OLD} `)).toBe(OLD);
    expect(INVITE_TOKEN_PATTERN.test(OLD)).toBe(true);
  });

  it("is refused when it is cut off, too long or not there", () => {
    for (const text of [
      `https://example.com/invite#${OLD.slice(1)}`,
      `https://example.com/invite#${OLD}x`,
      "https://example.com/invite",
      CODE.slice(1),
      `${CODE}7`,
      "",
    ]) {
      expect(inviteTokenFrom(text)).toBeNull();
    }
  });
});
