import { describe, expect, it } from "vitest";
import { canInvite, CLIENT_LIMITS, COACH_PLANS } from "./coach-plans";

describe("canInvite", () => {
  it("stops at each plan's limit, and past it", () => {
    for (const plan of COACH_PLANS) {
      const limit = CLIENT_LIMITS[plan];
      expect(canInvite(plan, limit - 1)).toBe(true);
      expect(canInvite(plan, limit)).toBe(false);
      expect(canInvite(plan, limit + 1)).toBe(false);
    }
  });

  it("never lets a client account invite", () => {
    expect(canInvite("free", 0)).toBe(false);
  });

  it("gives each bigger plan more room", () => {
    const limits = COACH_PLANS.map((plan) => CLIENT_LIMITS[plan]);
    expect(limits).toEqual(limits.toSorted((a, b) => a - b));
  });
});
