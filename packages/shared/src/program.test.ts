import { describe, expect, it } from "vitest";
import { planTrainingWeekdays, suggestedWeekdays } from "./program";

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
