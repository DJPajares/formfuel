import { describe, expect, it } from "vitest";
import {
  addDays,
  dayMuscleTags,
  type DurationExercise,
  estimateDayMinutes,
  estimateDaySeconds,
  nextUpIndex,
  typicalSessionMinutes,
  weekOf,
  weeklyProgress,
} from "./rotation";

const DAYS = [{ id: "d1" }, { id: "d2" }, { id: "d3" }, { id: "d4" }];
const done = (planDayId: string | null, completedAt: string) => ({ planDayId, completedAt });

describe("nextUpIndex (PRD §8 rotation)", () => {
  it("starts at the first day when nothing is completed", () => {
    expect(nextUpIndex(DAYS, [])).toBe(0);
  });

  it("follows the most recently completed day", () => {
    const completed = [done("d1", "2026-11-23T08:00:00Z"), done("d2", "2026-11-25T08:00:00Z")];
    expect(nextUpIndex(DAYS, completed)).toBe(2);
  });

  it("wraps to the first day after the last day", () => {
    expect(nextUpIndex(DAYS, [done("d4", "2026-11-28T08:00:00Z")])).toBe(0);
  });

  it("follows an out-of-order completion: day 4 after day 1 makes Next up day 1", () => {
    const completed = [done("d1", "2026-11-23T08:00:00Z"), done("d4", "2026-11-24T08:00:00Z")];
    expect(nextUpIndex(DAYS, completed)).toBe(0);
  });

  it("orders by completion time, not by the order sessions arrive", () => {
    // A session synced late (listed last) but completed earlier doesn't win.
    const completed = [done("d3", "2026-11-26T08:00:00Z"), done("d1", "2026-11-24T08:00:00Z")];
    expect(nextUpIndex(DAYS, completed)).toBe(3);
  });

  it("skips ad-hoc sessions and days no longer in the plan", () => {
    const completed = [
      done("d2", "2026-11-23T08:00:00Z"),
      done(null, "2026-11-24T08:00:00Z"),
      done("deleted-day", "2026-11-25T08:00:00Z"),
    ];
    expect(nextUpIndex(DAYS, completed)).toBe(2);
  });

  it("accepts Date timestamps", () => {
    const completed = [
      { planDayId: "d3", completedAt: new Date("2026-11-24T08:00:00Z") },
      { planDayId: "d1", completedAt: new Date("2026-11-25T08:00:00Z") },
    ];
    expect(nextUpIndex(DAYS, completed)).toBe(1);
  });

  it("returns null for a plan with no days", () => {
    expect(nextUpIndex([], [done("d1", "2026-11-23T08:00:00Z")])).toBeNull();
  });
});

describe("weekOf", () => {
  it("runs Monday to Sunday", () => {
    // 2026-11-23 is a Monday, 2026-11-29 a Sunday.
    expect(weekOf("2026-11-23")).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect(weekOf("2026-11-26")).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect(weekOf("2026-11-29")).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect(weekOf("2026-11-30")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
  });

  it("crosses month and year boundaries", () => {
    // 2027-01-01 is a Friday.
    expect(weekOf("2027-01-01")).toEqual({ start: "2026-12-28", end: "2027-01-03" });
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("rejects strings that aren't calendar dates", () => {
    expect(() => weekOf("2026-02-30")).toThrow(RangeError);
    expect(() => weekOf("29/11/2026")).toThrow(RangeError);
  });
});

describe("weeklyProgress", () => {
  it("counts completed sessions by localDate, Sunday to Monday is a new week", () => {
    const sessions = [
      { localDate: "2026-11-23", completed: true }, // Monday
      { localDate: "2026-11-29", completed: true }, // Sunday
      { localDate: "2026-11-30", completed: true }, // next Monday
      { localDate: "2026-11-22", completed: true }, // previous Sunday
    ];
    expect(weeklyProgress({ today: "2026-11-29", weeklyTarget: 4, sessions })).toEqual({
      weekStart: "2026-11-23",
      weekEnd: "2026-11-29",
      completed: 2,
      target: 4,
    });
    expect(weeklyProgress({ today: "2026-11-30", weeklyTarget: 4, sessions }).completed).toBe(1);
  });

  it("counts a session that crosses midnight on its start date", () => {
    // Started Sunday 23:30 on the device, completed after midnight: localDate stays Sunday.
    const sessions = [{ localDate: "2026-11-29", completed: true }];
    expect(weeklyProgress({ today: "2026-11-29", weeklyTarget: 3, sessions }).completed).toBe(1);
    expect(weeklyProgress({ today: "2026-11-30", weeklyTarget: 3, sessions }).completed).toBe(0);
  });

  it("doesn't count unfinished sessions", () => {
    const sessions = [{ localDate: "2026-11-24", completed: false }];
    expect(weeklyProgress({ today: "2026-11-24", weeklyTarget: null, sessions })).toMatchObject({
      completed: 0,
      target: null,
    });
  });
});

const sets = (...types: ("warmup" | "working" | "drop")[]) => types.map((setType) => ({ setType }));

describe("estimateDaySeconds and estimateDayMinutes (PRD §8 formula)", () => {
  it("adds set time, rest per set and setup per exercise, with warm-ups at 30 s", () => {
    const day: DurationExercise[] = [
      {
        restSeconds: 90,
        supersetGroup: null,
        sets: sets("warmup", "working", "working", "working"),
      },
    ];
    // 60 setup + 30 + 3 × 40 + 4 × 90 rest
    expect(estimateDaySeconds(day)).toBe(570);
    expect(estimateDayMinutes(day)).toBe(10);
  });

  it("rests once per superset round, using the last exercise's rest", () => {
    const day: DurationExercise[] = [
      {
        restSeconds: 90,
        supersetGroup: null,
        sets: sets("warmup", "working", "working", "working"),
      },
      { restSeconds: 0, supersetGroup: 1, sets: sets("working", "working", "working") },
      { restSeconds: 120, supersetGroup: 1, sets: sets("working", "working", "working", "drop") },
    ];
    // 570 + superset: setup 2 × 60, sets 3 × 40 + 4 × 40, rest 4 rounds × 120 = 880
    expect(estimateDaySeconds(day)).toBe(1450);
    // 24.2 min rounds to 25
    expect(estimateDayMinutes(day)).toBe(25);
  });

  it("keeps separate superset groups apart", () => {
    const day: DurationExercise[] = [
      { restSeconds: 60, supersetGroup: 1, sets: sets("working", "working") },
      { restSeconds: 60, supersetGroup: 1, sets: sets("working", "working") },
      { restSeconds: 30, supersetGroup: 2, sets: sets("working") },
      { restSeconds: 45, supersetGroup: 2, sets: sets("working") },
    ];
    // group 1: 120 + 160 + 2 × 60 = 400; group 2: 120 + 80 + 1 × 45 = 245
    expect(estimateDaySeconds(day)).toBe(645);
  });

  it("rounds to the nearest 5 minutes and is 0 for an empty day", () => {
    expect(estimateDayMinutes([])).toBe(0);
    // 60 + 40 + 90 = 190 s ≈ 3.2 min → 5
    expect(
      estimateDayMinutes([{ restSeconds: 90, supersetGroup: null, sets: sets("working") }]),
    ).toBe(5);
    // 60 + 40 + 30 = 130 s ≈ 2.2 min → 0
    expect(
      estimateDayMinutes([{ restSeconds: 30, supersetGroup: null, sets: sets("working") }]),
    ).toBe(0);
  });

  it("uses targetDurationSeconds directly for timed sets", () => {
    const cardio: DurationExercise[] = [
      {
        restSeconds: 0,
        supersetGroup: null,
        sets: [{ setType: "working", targetDurationSeconds: 900 }],
      },
    ];
    // 60 setup + 900 timed set + 0 rest = 960 s → 15 min
    expect(estimateDaySeconds(cardio)).toBe(960);
    expect(estimateDayMinutes(cardio)).toBe(15);
  });
});

describe("dayMuscleTags", () => {
  it("derives unique primary muscles in exercise order unless overridden", () => {
    const exercises = [
      { primaryMuscles: ["sideDelts", "frontDelts"] },
      { primaryMuscles: ["rearDelts", "sideDelts"] },
    ];
    expect(dayMuscleTags([], exercises)).toEqual(["sideDelts", "frontDelts", "rearDelts"]);
    expect(dayMuscleTags(["traps"], exercises)).toEqual(["traps"]);
  });
});

describe("typicalSessionMinutes", () => {
  it("averages the days that have exercises and rounds to 5 minutes", () => {
    expect(
      typicalSessionMinutes([
        { exerciseCount: 5, estimatedMinutes: 60 },
        { exerciseCount: 4, estimatedMinutes: 45 },
        { exerciseCount: 0, estimatedMinutes: 0 },
      ]),
    ).toBe(55);
  });
  it("is at least 5 minutes, and null with no exercises", () => {
    expect(typicalSessionMinutes([{ exerciseCount: 1, estimatedMinutes: 0 }])).toBe(5);
    expect(typicalSessionMinutes([{ exerciseCount: 0, estimatedMinutes: 0 }])).toBeNull();
    expect(typicalSessionMinutes([])).toBeNull();
  });
});
