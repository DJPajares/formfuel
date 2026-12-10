import { describe, expect, it } from "vitest";
import { canTrainWith, resolveTrainingWith } from "./coaches";

const me = "me";

describe("resolveTrainingWith", () => {
  it("keeps the client's pick while it holds", () => {
    expect(
      resolveTrainingWith({ clientId: me, chosen: "b", solo: true, coachIds: ["a", "b"] }),
    ).toBe("b");
    expect(resolveTrainingWith({ clientId: me, chosen: me, solo: true, coachIds: ["a"] })).toBe(me);
  });

  it("falls back to the oldest coach when the pick ended", () => {
    expect(
      resolveTrainingWith({ clientId: me, chosen: "x", solo: true, coachIds: ["a", "b"] }),
    ).toBe("a");
  });

  it("falls back from solo when solo was turned off", () => {
    expect(resolveTrainingWith({ clientId: me, chosen: me, solo: false, coachIds: ["a"] })).toBe(
      "a",
    );
    expect(resolveTrainingWith({ clientId: me, chosen: me, solo: false, coachIds: [] })).toBeNull();
  });

  it("with no pick: the oldest coach, else solo, else nobody", () => {
    expect(resolveTrainingWith({ clientId: me, chosen: null, solo: true, coachIds: ["a"] })).toBe(
      "a",
    );
    expect(resolveTrainingWith({ clientId: me, chosen: null, solo: true, coachIds: [] })).toBe(me);
    expect(
      resolveTrainingWith({ clientId: me, chosen: null, solo: false, coachIds: [] }),
    ).toBeNull();
  });
});

describe("canTrainWith", () => {
  it("allows an active coach, or yourself only in solo mode", () => {
    expect(canTrainWith({ clientId: me, coachId: "a", solo: false, coachIds: ["a"] })).toBe(true);
    expect(canTrainWith({ clientId: me, coachId: "z", solo: true, coachIds: ["a"] })).toBe(false);
    expect(canTrainWith({ clientId: me, coachId: me, solo: true, coachIds: [] })).toBe(true);
    expect(canTrainWith({ clientId: me, coachId: me, solo: false, coachIds: ["a"] })).toBe(false);
  });
});
