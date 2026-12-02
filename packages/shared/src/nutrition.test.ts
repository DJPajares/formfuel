import { describe, expect, it } from "vitest";
import {
  resolveDayType,
  resolveNutritionDay,
  selectEffectiveTarget,
  toLocalDateString,
  type NutritionTargetRuleInput,
} from "./nutrition";

const TRAINING_TARGET: NutritionTargetRuleInput = {
  dayType: "training",
  effectiveFrom: "2026-11-01",
  kcal: 2600,
  proteinG: 180,
  carbsG: 310,
  fatG: 70,
};

const REST_TARGET: NutritionTargetRuleInput = {
  dayType: "rest",
  effectiveFrom: "2026-11-01",
  kcal: 2150,
  proteinG: 180,
  carbsG: 200,
  fatG: 70,
};

describe("toLocalDateString", () => {
  it("formats local calendar date with zero-padded month and day", () => {
    expect(toLocalDateString(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(toLocalDateString(new Date(2026, 10, 30, 0, 5))).toBe("2026-11-30");
  });
});

describe("resolveDayType", () => {
  it("makes a scheduled date a training day in calendar mode (PRD §8.3)", () => {
    expect(
      resolveDayType({ localDate: "2026-11-30", sessionDates: [], scheduledDates: ["2026-11-30"] }),
    ).toEqual({ dayType: "training", source: "scheduled" });
    expect(
      resolveDayType({
        localDate: "2026-11-30",
        sessionDates: [],
        scheduledDates: ["2026-11-30"],
        override: "rest",
      }),
    ).toEqual({ dayType: "rest", source: "override" });
  });

  it("defaults to rest when there is no workout on the local date", () => {
    expect(resolveDayType({ localDate: "2026-11-30", sessionDates: ["2026-11-29"] })).toEqual({
      dayType: "rest",
      source: "default",
    });
  });

  it("switches to training when a workout exists on the local date", () => {
    expect(
      resolveDayType({ localDate: "2026-11-30", sessionDates: ["2026-11-28", "2026-11-30"] }),
    ).toEqual({
      dayType: "training",
      source: "workout",
    });
  });

  it("respects client override in both directions", () => {
    expect(
      resolveDayType({
        localDate: "2026-11-30",
        sessionDates: ["2026-11-30"],
        override: "rest",
      }),
    ).toEqual({ dayType: "rest", source: "override" });

    expect(
      resolveDayType({
        localDate: "2026-11-30",
        sessionDates: [],
        override: "training",
      }),
    ).toEqual({ dayType: "training", source: "override" });
  });
});

describe("selectEffectiveTarget", () => {
  it("picks the latest target on or before localDate and ignores future targets", () => {
    const targets: NutritionTargetRuleInput[] = [
      TRAINING_TARGET,
      { ...TRAINING_TARGET, effectiveFrom: "2026-11-20", kcal: 2750 },
      { ...TRAINING_TARGET, effectiveFrom: "2026-12-05", kcal: 2900 },
    ];
    expect(selectEffectiveTarget(targets, "training", "2026-11-30")?.kcal).toBe(2750);
    expect(selectEffectiveTarget(targets, "training", "2026-11-15")?.kcal).toBe(2600);
    expect(selectEffectiveTarget(targets, "training", "2026-10-31")).toBeNull();
  });
});

describe("resolveNutritionDay", () => {
  it("switches today from the rest target to the training target once a workout is recorded", () => {
    const before = resolveNutritionDay({
      localDate: "2026-11-30",
      sessionDates: [],
      targets: [TRAINING_TARGET, REST_TARGET],
    });
    expect(before.dayType).toBe("rest");
    expect(before.activeTarget).toEqual(REST_TARGET);

    const after = resolveNutritionDay({
      localDate: "2026-11-30",
      sessionDates: ["2026-11-30"],
      targets: [TRAINING_TARGET, REST_TARGET],
    });
    expect(after.dayType).toBe("training");
    expect(after.activeTarget).toEqual(TRAINING_TARGET);
  });

  it("preserves user-entered kcal and macros even when they do not sum exactly", () => {
    const custom: NutritionTargetRuleInput = {
      dayType: "rest",
      effectiveFrom: "2026-11-01",
      kcal: 2000,
      proteinG: 180,
      carbsG: 200,
      fatG: 70, // 4*180 + 4*200 + 9*70 = 2150 != 2000
    };
    const resolved = resolveNutritionDay({
      localDate: "2026-11-30",
      sessionDates: [],
      targets: [custom],
    });
    expect(resolved.activeTarget?.kcal).toBe(2000);
  });
});
