import { describe, expect, it } from "vitest";
import {
  canClientMove,
  clientMoveWeeks,
  isClientMoveAllowed,
  addMonths,
  groupByWeek,
  isoWeekday,
  isScheduledLive,
  monthOf,
  planFill,
  quickFill,
  repeatChoices,
  repeatLastWeeks,
  repeatFill,
  repeatFillMax,
  scheduledStatus,
  scheduledWeek,
  sortScheduled,
} from "./schedule";

describe("isoWeekday", () => {
  it("counts Monday as 1 and Sunday as 7", () => {
    expect(isoWeekday("2026-12-07")).toBe(1);
    expect(isoWeekday("2026-12-09")).toBe(3);
    expect(isoWeekday("2026-12-13")).toBe(7);
  });

  it("rejects a date that doesn't exist", () => {
    expect(() => isoWeekday("2026-02-30")).toThrow(RangeError);
  });
});

describe("quickFill (PRD §8.3)", () => {
  const days = ["d1", "d2", "d3"];

  it("lays a 3-day plan on Mon, Wed, Fri for 4 weeks as 12 workouts, D1 to D3 each week", () => {
    const fill = quickFill({ start: "2026-12-07", weekdays: [1, 3, 5], weeks: 4, days });
    expect(fill).toHaveLength(12);
    expect(fill.slice(0, 4)).toEqual([
      { localDate: "2026-12-07", day: "d1" },
      { localDate: "2026-12-09", day: "d2" },
      { localDate: "2026-12-11", day: "d3" },
      { localDate: "2026-12-14", day: "d1" },
    ]);
    expect(fill.at(-1)).toEqual({ localDate: "2027-01-01", day: "d3" });
  });

  it("wraps back to the first day when there are more dates than days", () => {
    const fill = quickFill({ start: "2026-12-07", weekdays: [1, 2, 3, 4], weeks: 1, days });
    expect(fill.map((f) => f.day)).toEqual(["d1", "d2", "d3", "d1"]);
  });

  it("counts weeks from the start date, even mid-week", () => {
    // Wednesday start, Mondays only: the following two Mondays.
    const fill = quickFill({ start: "2026-12-09", weekdays: [1], weeks: 2, days });
    expect(fill.map((f) => f.localDate)).toEqual(["2026-12-14", "2026-12-21"]);
  });

  it("is empty with no days, weekdays or weeks", () => {
    expect(quickFill({ start: "2026-12-07", weekdays: [1], weeks: 4, days: [] })).toEqual([]);
    expect(quickFill({ start: "2026-12-07", weekdays: [], weeks: 4, days })).toEqual([]);
    expect(quickFill({ start: "2026-12-07", weekdays: [1], weeks: 0, days })).toEqual([]);
  });
});

describe("repeatFill (PRD §8.3)", () => {
  const days = ["d1", "d2", "d3"];

  it("lays a 3-day plan twice on Mon, Wed, Fri: 6 workouts over two weeks", () => {
    const fill = repeatFill({ start: "2026-12-07", weekdays: [1, 3, 5], repeats: 2, days });
    expect(fill.map((f) => f.day)).toEqual(["d1", "d2", "d3", "d1", "d2", "d3"]);
    expect(fill.at(-1)).toEqual({ localDate: "2026-12-18", day: "d3" });
  });

  it("runs as long as the sessions take, past any number of weeks", () => {
    // One day a week: 3 repeats of a 3-day plan take 9 weeks.
    const fill = repeatFill({ start: "2026-12-09", weekdays: [1], repeats: 3, days });
    expect(fill).toHaveLength(9);
    expect(fill[0]!.localDate).toBe("2026-12-14");
    expect(fill.at(-1)!.localDate).toBe("2027-02-08");
  });

  it("is empty with no days, weekdays or repeats", () => {
    expect(repeatFill({ start: "2026-12-07", weekdays: [1], repeats: 2, days: [] })).toEqual([]);
    expect(repeatFill({ start: "2026-12-07", weekdays: [], repeats: 2, days })).toEqual([]);
    expect(repeatFill({ start: "2026-12-07", weekdays: [1], repeats: 0, days })).toEqual([]);
  });

  it("caps repeats at one write's worth of sessions", () => {
    expect(repeatFillMax(4)).toBe(25);
    expect(repeatFillMax(14)).toBe(7);
    expect(repeatFillMax(0)).toBe(1);
  });

  it("skips dates in skipDates and shifts workouts to the next selected weekday", () => {
    // Mon 2026-12-07 and Fri 2026-12-11 are occupied; 3 workouts land on Wed 9, Mon 14, Wed 16.
    const fill = repeatFill({
      start: "2026-12-07",
      weekdays: [1, 3, 5],
      repeats: 1,
      days,
      skipDates: new Set(["2026-12-07", "2026-12-11", "2026-12-08"]),
    });
    expect(fill).toEqual([
      { localDate: "2026-12-09", day: "d1" },
      { localDate: "2026-12-14", day: "d2" },
      { localDate: "2026-12-16", day: "d3" },
    ]);
  });
});

const entry = (localDate: string, done = false) => ({ localDate, done, hasDay: true });

describe("scheduledStatus (PRD §8.3)", () => {
  const today = "2026-12-10";

  it("is done when completed, on any date", () => {
    expect(scheduledStatus(entry("2026-12-09", true), today)).toBe("done");
    expect(scheduledStatus(entry("2026-12-12", true), today)).toBe("done");
  });

  it("is missed once its date passes without a completed session, and never moves", () => {
    expect(scheduledStatus(entry("2026-12-09"), today)).toBe("missed");
  });

  it("is today or upcoming otherwise", () => {
    expect(scheduledStatus(entry(today), today)).toBe("today");
    expect(scheduledStatus(entry("2026-12-11"), today)).toBe("upcoming");
  });
});

describe("isScheduledLive", () => {
  const today = "2026-12-10";

  it("drops a future workout whose plan day was deleted", () => {
    expect(isScheduledLive({ localDate: "2026-12-11", done: false, hasDay: false }, today)).toBe(
      false,
    );
    expect(isScheduledLive({ localDate: today, done: false, hasDay: false }, today)).toBe(false);
  });

  it("keeps past, in-progress and done ones as history", () => {
    expect(isScheduledLive({ localDate: "2026-12-09", done: false, hasDay: false }, today)).toBe(
      true,
    );
    expect(
      isScheduledLive(
        { localDate: "2026-12-11", done: false, inProgress: true, hasDay: false },
        today,
      ),
    ).toBe(true);
    expect(isScheduledLive({ localDate: "2026-12-11", done: true, hasDay: false }, today)).toBe(
      true,
    );
  });

  it("reports inProgress ahead of missed/today/upcoming, and done ahead of inProgress", () => {
    expect(
      scheduledStatus(
        { localDate: "2026-12-09", done: false, inProgress: true, hasDay: true },
        today,
      ),
    ).toBe("inProgress");
    expect(
      scheduledStatus({ localDate: today, done: false, inProgress: true, hasDay: true }, today),
    ).toBe("inProgress");
    expect(
      scheduledStatus({ localDate: today, done: true, inProgress: true, hasDay: true }, today),
    ).toBe("done");
  });
});

describe("scheduledWeek (PRD §8.3)", () => {
  it("counts completed out of scheduled for the Monday to Sunday week", () => {
    const week = scheduledWeek({
      today: "2026-12-10",
      entries: [
        { localDate: "2026-12-06", done: true, hasDay: true }, // last week
        { localDate: "2026-12-07", done: true, hasDay: true },
        { localDate: "2026-12-09", done: false, hasDay: true }, // missed
        { localDate: "2026-12-10", done: false, inProgress: true, hasDay: true }, // in progress: not completed yet
        { localDate: "2026-12-11", done: false, hasDay: true },
        { localDate: "2026-12-12", done: false, hasDay: false }, // day deleted: removed
        { localDate: "2026-12-14", done: false, hasDay: true }, // next week
      ],
    });
    expect(week).toEqual({
      weekStart: "2026-12-07",
      weekEnd: "2026-12-13",
      completed: 1,
      target: 4,
    });
  });

  it("counts a workout done late on its own scheduled date", () => {
    // Wednesday's workout, completed on Thursday, is done for the week either way.
    const week = scheduledWeek({
      today: "2026-12-10",
      entries: [{ localDate: "2026-12-09", done: true, hasDay: true }],
    });
    expect(week.completed).toBe(1);
  });
});

describe("sortScheduled", () => {
  it("orders by date, then by id", () => {
    const sorted = sortScheduled([
      { id: "b", localDate: "2026-12-09" },
      { id: "c", localDate: "2026-12-08" },
      { id: "a", localDate: "2026-12-09" },
    ]);
    expect(sorted.map((e) => e.id)).toEqual(["c", "a", "b"]);
  });
});

describe("planFill (PRD §8.3)", () => {
  const input = {
    start: "2026-12-07",
    weekdays: [1, 3] as const,
    repeats: 1,
    days: ["A", "B"],
  };

  it("skips started and done dates, and counts what its range already holds", () => {
    const result = planFill({
      ...input,
      entries: [
        { localDate: "2026-12-02", doneDate: null }, // before the start
        { localDate: "2026-12-07", doneDate: "2026-12-07" },
        { localDate: "2026-12-08", startedDate: "2026-12-08", doneDate: null },
        { localDate: "2026-12-09", startedDate: null, doneDate: null },
        { localDate: "2026-12-14", doneDate: null },
        { localDate: "2026-12-16", doneDate: null }, // after the end
      ],
    });
    expect(result.fill).toEqual([
      { localDate: "2026-12-09", day: "A" },
      { localDate: "2026-12-14", day: "B" },
    ]);
    expect(result).toMatchObject({ end: "2026-12-14", upcoming: 2, locked: 2 });
  });

  it("is empty without workouts or training days", () => {
    const entries = [{ localDate: "2026-12-07", doneDate: null }];
    const none = { fill: [], end: null, upcoming: 0, locked: 0 };
    expect(planFill({ ...input, days: [], entries })).toEqual(none);
    expect(planFill({ ...input, weekdays: [], entries })).toEqual(none);
  });
});

describe("monthOf and addMonths", () => {
  it("covers a month's whole weeks", () => {
    expect(monthOf("2026-12-24")).toEqual({
      first: "2026-12-01",
      from: "2026-11-30",
      to: "2027-01-03",
    });
  });

  it("steps across years, from any day", () => {
    expect(addMonths("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", -1)).toBe("2025-12-01");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-01");
  });
});

/** This week ends on the 13th, next week on the 20th. */
const THURSDAY = "2026-12-10";
const planned = (localDate: string, over = {}) => ({
  localDate,
  dayId: "day",
  startedDate: null,
  doneDate: null,
  ...over,
});
const allowed = (from: string, to: string, plannedOn = from) =>
  isClientMoveAllowed({ from, to, plannedOn }, THURSDAY);

describe("a client moving their own workout", () => {
  it("covers the last 7 days to the end of next week, until it is started", () => {
    expect(canClientMove(planned("2026-12-03"), THURSDAY)).toBe(true);
    expect(canClientMove(planned("2026-12-02"), THURSDAY)).toBe(false);
    expect(canClientMove(planned("2026-12-20"), THURSDAY)).toBe(true);
    expect(canClientMove(planned("2026-12-21"), THURSDAY)).toBe(false);
    expect(canClientMove(planned(THURSDAY, { startedDate: THURSDAY }), THURSDAY)).toBe(false);
    expect(canClientMove(planned(THURSDAY, { doneDate: THURSDAY }), THURSDAY)).toBe(false);
    expect(canClientMove(planned(THURSDAY, { dayId: null }), THURSDAY)).toBe(false);
  });

  it("offers this week and next week, Monday to Sunday", () => {
    const [week, next] = clientMoveWeeks(THURSDAY);
    expect([week![0], week![6], next![0], next![6]]).toEqual([
      "2026-12-07",
      "2026-12-13",
      "2026-12-14",
      "2026-12-20",
    ]);
  });

  it("lets the server be a day off from the client, and always lets them undo", () => {
    // The client's own day is still the 9th, or already the 11th.
    expect(allowed("2026-12-02", "2026-12-09")).toBe(true);
    expect(allowed("2026-12-01", "2026-12-09")).toBe(false);
    expect(allowed("2026-12-09", "2026-12-08")).toBe(false);
    expect(allowed("2026-12-09", "2026-12-21")).toBe(false);
    expect(allowed("2026-12-12", "2026-12-04", "2026-12-04")).toBe(true);
    // On a Sunday, the client may already be in the next week.
    const move = { from: "2026-12-13", to: "2026-12-27", plannedOn: "2026-12-13" };
    expect(isClientMoveAllowed(move, "2026-12-13")).toBe(true);
    expect(isClientMoveAllowed(move, "2026-12-12")).toBe(false);
  });
});

describe("repeating a calendar's last weeks", () => {
  // Two weeks of Monday and Thursday; the second Thursday is the last workout.
  const entries = [
    { id: "1", localDate: "2026-12-14", dayId: null, title: "Push" },
    { id: "2", localDate: "2026-12-17", dayId: null, title: "Mobility" },
    { id: "3", localDate: "2026-12-21", dayId: "push-2", title: "Push" },
    { id: "4", localDate: "2026-12-24", dayId: "pull-2", title: "Pull" },
  ];
  const input = {
    lastDate: "2026-12-24",
    today: "2026-12-22",
    lastWeeks: entries,
    workouts: [
      { dayId: "push-2", title: "Push" },
      { dayId: "pull-2", title: "Pull" },
    ],
  };

  it("lays the last week on the same weekdays of the week after it", () => {
    expect(repeatLastWeeks({ ...input, weeks: 1 })).toEqual({
      fill: [
        { localDate: "2026-12-28", dayId: "push-2", title: "Push" },
        { localDate: "2026-12-31", dayId: "pull-2", title: "Pull" },
      ],
      missing: [],
    });
  });

  it("keeps several weeks in order, and finds a copy that is gone by its title", () => {
    const { fill, missing } = repeatLastWeeks({ ...input, weeks: 2 });
    expect(fill.map((day) => [day.localDate, day.dayId])).toEqual([
      ["2026-12-28", "push-2"],
      ["2027-01-04", "push-2"],
      ["2027-01-07", "pull-2"],
    ]);
    expect(missing).toEqual(["Mobility"]);
    expect(groupByWeek(fill).map(({ start, days }) => [start, days.length])).toEqual([
      ["2026-12-28", 1],
      ["2027-01-04", 2],
    ]);
  });

  it("starts next week when the last workout is long over, or today on a Monday", () => {
    for (const today of ["2027-01-13", "2027-01-18"]) {
      const { fill } = repeatLastWeeks({ ...input, today, weeks: 1 });
      expect(fill[0]?.localDate).toBe("2027-01-18");
    }
  });

  it("starts after a workout done late, with each one still on its planned weekday", () => {
    const { fill } = repeatLastWeeks({ ...input, lastDate: "2026-12-28", weeks: 1 });
    expect(fill.map(({ localDate }) => localDate)).toEqual(["2027-01-04", "2027-01-07"]);
  });

  it("offers only the weeks the calendar reaches back to", () => {
    expect(repeatChoices([])).toEqual([]);
    expect(repeatChoices(entries)).toEqual([1, 2]);
    expect(repeatChoices(entries.slice(2))).toEqual([1]);
    const month = [...entries, { localDate: "2026-12-05" }];
    expect(repeatChoices(month)).toEqual([1, 2, 4]);
  });
});
