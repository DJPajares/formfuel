import { describe, expect, it } from "vitest";
import {
  blockCalendar,
  blockDayCounts,
  blockEndDate,
  blockFits,
  blockWeekNumber,
  isBlockOver,
  lengthKeepsEnd,
  nextBlockStart,
  programTimeline,
  remainingLength,
  planTrainingWeekdays,
  suggestedWeekdays,
  weeklyPace,
  weeksToEndThisWeek,
} from "./program";

describe("block settings (PRD §6.1, §8.5)", () => {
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

  it("lists the day counts a block allows", () => {
    const strict = { frequency: "strict" as const, weeklyTarget: 4, weeklyTargetMax: null };
    const flexible = { frequency: "flexible" as const, weeklyTarget: 3, weeklyTargetMax: 5 };
    expect(blockDayCounts(strict)).toEqual([4]);
    expect(blockDayCounts(flexible)).toEqual([3, 4, 5]);
    expect(blockDayCounts({ ...strict, weeklyTarget: null })).toEqual([]);
  });

  it("checks the fit against the client's training days", () => {
    const strict5 = { frequency: "strict" as const, weeklyTarget: 5, weeklyTargetMax: null };
    const flex35 = { frequency: "flexible" as const, weeklyTarget: 3, weeklyTargetMax: 5 };
    expect(blockFits(strict5, 4)).toBe(false);
    expect(blockFits(strict5, 5)).toBe(true);
    expect(blockFits(flex35, 4)).toBe(true);
    expect(blockFits(flex35, 2)).toBe(false);
    expect(blockFits(strict5, null)).toBe(true);
  });
});

const weeksBlock = (lengthWeeks: number) => ({
  startsOn: "2026-11-16",
  lengthWeeks,
  lengthSessions: null,
});

describe("block length (PRD §8.6)", () => {
  it("ends a 6-week block started Mon 16 Nov on Sun 27 Dec", () => {
    expect(blockEndDate("2026-11-16", 6)).toBe("2026-12-27");
    const block = { startsOn: "2026-11-16", lengthWeeks: 6, lengthSessions: null };
    expect(isBlockOver(block, "2026-12-27", 0)).toBe(false);
    expect(isBlockOver(block, "2026-12-28", 0)).toBe(true);
    expect(nextBlockStart(block, "2026-12-30")).toBe("2026-12-28");
  });

  it("counts a mid-week start as the block's first week", () => {
    expect(blockEndDate("2026-12-02", 1)).toBe("2026-12-06");
  });

  it("ends a sessions block when the last session is completed", () => {
    const block = { startsOn: "2026-11-16", lengthWeeks: null, lengthSessions: 12 };
    expect(isBlockOver(block, "2027-03-01", 11)).toBe(false);
    expect(isBlockOver(block, "2026-12-10", 12)).toBe(true);
    expect(nextBlockStart(block, "2026-12-10")).toBe("2026-12-10");
  });

  it("keeps a block's end when the plan is switched mid-block", () => {
    const weeks = { startsOn: "2026-11-16", lengthWeeks: 6, lengthSessions: null };
    // Ends Sun 27 Dec: from Wed 2 Dec that is this week and 3 more.
    expect(remainingLength(weeks, "2026-12-02", 0)).toEqual({
      lengthWeeks: 4,
      lengthSessions: null,
    });
    const sessions = { startsOn: "2026-11-16", lengthWeeks: null, lengthSessions: 12 };
    expect(remainingLength(sessions, "2026-12-02", 5)).toEqual({
      lengthWeeks: null,
      lengthSessions: 7,
    });
    expect(
      remainingLength({ startsOn: null, lengthWeeks: null, lengthSessions: null }, "2026-12-02", 0),
    ).toEqual({
      lengthWeeks: null,
      lengthSessions: null,
    });
  });

  it("never shortens a block to end before yesterday", () => {
    // Wed 2 Dec is in week 3: 2 weeks ended Sun 29 Nov.
    expect(lengthKeepsEnd(weeksBlock(2), "2026-12-02", 0)).toBe(false);
    expect(lengthKeepsEnd(weeksBlock(3), "2026-12-02", 0)).toBe(true);
    expect(lengthKeepsEnd(weeksBlock(2), "2026-11-30", 0)).toBe(true);
    const sessions = { startsOn: "2026-11-16", lengthWeeks: null, lengthSessions: 4 };
    expect(lengthKeepsEnd(sessions, "2026-12-02", 5)).toBe(false);
  });

  it("runs on without a length", () => {
    expect(
      isBlockOver({ startsOn: null, lengthWeeks: null, lengthSessions: null }, "2030-01-01", 99),
    ).toBe(false);
  });

  it("numbers a block's weeks from its start, Monday to Sunday", () => {
    expect(blockWeekNumber("2026-12-02", "2026-12-06")).toBe(1);
    expect(blockWeekNumber("2026-12-02", "2026-12-07")).toBe(2);
    expect(blockWeekNumber("2026-11-16", "2027-01-11")).toBe(9);
  });

  it("finds the weeks that end a block this Sunday", () => {
    expect(weeksToEndThisWeek("2026-11-16", "2026-12-02")).toBe(3);
    expect(weeksToEndThisWeek("2026-12-02", "2026-12-02")).toBe(1);
  });
});

describe("weekly pace (PRD §8.6)", () => {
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

describe("program timeline", () => {
  it("lays queued blocks after the current one", () => {
    const timeline = programTimeline(
      [
        {
          id: "a",
          status: "ended",
          startsOn: "2026-10-12",
          endedOn: "2026-11-15",
          lengthWeeks: 5,
          lengthSessions: null,
          weeklyTarget: 3,
        },
        {
          id: "b",
          status: "current",
          startsOn: "2026-11-16",
          endedOn: null,
          lengthWeeks: 6,
          lengthSessions: null,
          weeklyTarget: 3,
        },
        {
          id: "c",
          status: "queued",
          startsOn: null,
          endedOn: null,
          lengthWeeks: null,
          lengthSessions: 12,
          weeklyTarget: 4,
        },
        {
          id: "d",
          status: "queued",
          startsOn: null,
          endedOn: null,
          lengthWeeks: 1,
          lengthSessions: null,
          weeklyTarget: 4,
        },
      ],
      "2026-12-02",
    );
    expect(timeline.map((e) => [e.start, e.end, e.estimated])).toEqual([
      ["2026-10-12", "2026-11-15", false],
      ["2026-11-16", "2026-12-27", false],
      ["2026-12-28", "2027-01-17", true],
      ["2027-01-18", "2027-01-24", true],
    ]);
  });

  it("can't date blocks after one with no length", () => {
    const timeline = programTimeline(
      [
        {
          id: "b",
          status: "current",
          startsOn: null,
          endedOn: null,
          lengthWeeks: null,
          lengthSessions: null,
          weeklyTarget: 3,
        },
        {
          id: "c",
          status: "queued",
          startsOn: null,
          endedOn: null,
          lengthWeeks: 4,
          lengthSessions: null,
          weeklyTarget: 4,
        },
      ],
      "2026-12-02",
    );
    expect(timeline[1]).toEqual({ id: "c", start: null, end: null, estimated: false });
  });
});

describe("block calendar (PRD §8.5)", () => {
  it("fills a 2-week block from a Wednesday up to its last Sunday", () => {
    const entries = blockCalendar({
      startsOn: "2026-12-02",
      weekdays: [2, 4, 6],
      lengthWeeks: 2,
      lengthSessions: null,
      days: ["A", "B"],
    });
    expect(entries.map((e) => `${e.localDate} ${e.day}`)).toEqual([
      "2026-12-03 A",
      "2026-12-05 B",
      "2026-12-08 A",
      "2026-12-10 B",
      "2026-12-12 A",
    ]);
  });

  it("stops a sessions block at its count", () => {
    const entries = blockCalendar({
      startsOn: "2026-12-07",
      weekdays: [1, 3, 5],
      lengthWeeks: null,
      lengthSessions: 4,
      days: ["A"],
    });
    expect(entries.map((e) => e.localDate)).toEqual([
      "2026-12-07",
      "2026-12-09",
      "2026-12-11",
      "2026-12-14",
    ]);
  });

  it("schedules every session of a long sessions block", () => {
    const entries = blockCalendar({
      startsOn: "2026-12-07",
      weekdays: [1, 3, 5],
      lengthWeeks: null,
      lengthSessions: 120,
      days: ["A"],
    });
    expect(entries).toHaveLength(120);
  });

  it("is empty without weekdays", () => {
    expect(
      blockCalendar({
        startsOn: "2026-12-07",
        weekdays: [],
        lengthWeeks: 2,
        lengthSessions: null,
        days: ["A"],
      }),
    ).toEqual([]);
  });
});
