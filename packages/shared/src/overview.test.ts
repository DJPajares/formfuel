import { describe, expect, it } from "vitest";
import { nextScheduledAfter, overviewOnDevice, type PlanOverview, scheduledOn } from "./overview";

const day = (dayId: string) => ({
  dayId,
  position: 0,
  title: dayId,
  description: null,
  muscleTags: [],
  estimatedMinutes: 45,
});
const entry = (id: string, localDate: string, doneDate: string | null = null) => ({
  id,
  dayId: `day-${id}`,
  title: id,
  localDate,
  startedDate: doneDate,
  doneDate,
});

// 2026-12-21 is a Monday.
const calendar: PlanOverview = {
  planTitle: "Plan",
  scheduleMode: "calendar",
  dayCount: 3,
  nextUp: day("day-a"),
  days: [day("day-a"), day("day-b"), day("day-c")],
  week: { weekStart: "2026-12-21", weekEnd: "2026-12-27", completed: 0, target: 2 },
  calendar: {
    entries: [entry("a", "2026-12-21"), entry("b", "2026-12-23"), entry("c", "2026-12-28")],
    next: null,
  },
};
const rotation: PlanOverview = {
  ...calendar,
  scheduleMode: "rotation",
  week: { weekStart: "2026-12-21", weekEnd: "2026-12-27", completed: 2, target: 3 },
  calendar: null,
};

describe("overviewOnDevice", () => {
  it("moves a copy saved earlier on to today's workout", () => {
    const seen = overviewOnDevice(calendar, [], "2026-12-23");
    expect(seen.nextUp?.dayId).toBe("day-b");
    expect(seen.nextUpScheduledId).toBe("b");
    expect(seen.week).toMatchObject({ completed: 0, target: 2 });
  });

  it("has no Next up on a rest day, but knows what comes after", () => {
    const seen = overviewOnDevice(calendar, [], "2026-12-24");
    expect(seen.nextUp).toBeNull();
    expect(seen.nextUpScheduledId).toBeNull();
    expect(nextScheduledAfter(seen, "2026-12-24")?.id).toBe("c");
  });

  it("counts a scheduled workout finished on this device before it syncs", () => {
    const finished = [{ localDate: "2026-12-23", scheduledWorkoutId: "b" }];
    const seen = overviewOnDevice(calendar, finished, "2026-12-23");
    expect(seen.nextUp).toBeNull();
    expect(seen.week.completed).toBe(1);
  });

  it("reaches the first workout after the saved weeks once its day comes", () => {
    const saved: PlanOverview = {
      ...calendar,
      days: [...calendar.days, day("day-n")],
      calendar: { entries: [], next: entry("n", "2027-01-06") },
    };
    const before = overviewOnDevice(saved, [], "2026-12-30");
    expect(before.nextUp).toBeNull();
    expect(nextScheduledAfter(before, "2026-12-30")?.id).toBe("n");
    const onTheDay = overviewOnDevice(saved, [], "2027-01-06");
    expect(onTheDay.nextUp?.dayId).toBe("day-n");
    expect(onTheDay.week.target).toBe(1);
    expect(nextScheduledAfter(onTheDay, "2027-01-06")).toBeNull();
    expect(nextScheduledAfter(overviewOnDevice(saved, [], "2027-01-20"), "2027-01-20")).toBeNull();
  });

  it("starts a new week's count in rotation from what was finished here", () => {
    expect(overviewOnDevice(rotation, [], "2026-12-27").week.completed).toBe(2);
    const finished = [
      { localDate: "2026-12-27", scheduledWorkoutId: null },
      { localDate: "2026-12-28", scheduledWorkoutId: null },
    ];
    expect(overviewOnDevice(rotation, finished, "2026-12-28").week).toEqual({
      weekStart: "2026-12-28",
      weekEnd: "2027-01-03",
      completed: 1,
      target: 3,
    });
  });
});

describe("scheduledOn", () => {
  const workout = { localDate: "2026-12-24", dayId: "day", doneDate: null };
  it.each([
    ["a planned workout", workout, true],
    ["another date", { ...workout, localDate: "2026-12-25" }, false],
    ["a deleted plan day", { ...workout, dayId: null }, false],
    ["a done one, day deleted", { ...workout, dayId: null, doneDate: "2026-12-24" }, true],
  ])("%s", (_name, one, expected) => {
    expect(scheduledOn({ entries: [one] }, "2026-12-24")).toBe(expected);
  });
  it("no calendar", () => expect(scheduledOn(null, "2026-12-24")).toBe(false));
});
