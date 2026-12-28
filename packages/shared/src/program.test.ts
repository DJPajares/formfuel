import { describe, expect, it } from "vitest";
import { planTrainingWeekdays, suggestedWeekdays, weeklyPace } from "./program";

describe("suggested training days (PRD §6.1)", () => {
  it("suggests weekdays for each day count", () => {
    expect(suggestedWeekdays(3)).toEqual([2, 4, 6]);
    expect(suggestedWeekdays(4)).toEqual([1, 2, 4, 5]);
    expect(suggestedWeekdays(7)).toHaveLength(7);
    expect(suggestedWeekdays(0)).toEqual([3]);
  });

  it("preselects a plan's training days from its sessions a week", () => {
    // A 6-workout plan at 3 a week trains Tue, Thu, Sat, not 6 days in a row.
    expect(planTrainingWeekdays({ suggestedWeekdays: [], weeklyTarget: 3, dayCount: 6 })).toEqual([
      2, 4, 6,
    ]);
    expect(
      planTrainingWeekdays({ suggestedWeekdays: [5, 1], weeklyTarget: 3, dayCount: 6 }),
    ).toEqual([1, 5]);
    expect(
      planTrainingWeekdays({ suggestedWeekdays: [], weeklyTarget: null, dayCount: 4 }),
    ).toEqual([1, 2, 4, 5]);
    expect(
      planTrainingWeekdays({ suggestedWeekdays: [], weeklyTarget: null, dayCount: 0 }),
    ).toEqual([3]);
  });
});

describe("weekly pace", () => {
  it("flags a strict 4-day week with 1 done and 2 days left", () => {
    expect(weeklyPace({ today: "2026-12-05", target: 4, completed: 1 })).toEqual({
      left: 3,
      daysLeft: 2,
      behind: true,
    });
  });

  it("is on track while the days left cover the sessions left", () => {
    expect(weeklyPace({ today: "2026-12-02", target: 4, completed: 1 })?.behind).toBe(false);
    expect(weeklyPace({ today: "2026-12-06", target: 2, completed: 2 })).toEqual({
      left: 0,
      daysLeft: 1,
      behind: false,
    });
    expect(weeklyPace({ today: "2026-12-06", target: null, completed: 0 })).toBeNull();
  });
});
