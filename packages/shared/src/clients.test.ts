import { describe, expect, it } from "vitest";
import { type ClientPlan, clientNeed, initialsOf, planStatus, weekMarks } from "./clients";

const today = "2026-12-24"; // A Thursday.

describe("weekMarks", () => {
  it("marks each day of the week", () => {
    const marks = weekMarks({
      weekStart: "2026-12-21",
      today,
      workouts: [
        { localDate: "2026-12-21", completed: true },
        { localDate: "2026-12-23", completed: false },
      ],
      missed: [{ localDate: "2026-12-22" }],
      entries: [
        { localDate: "2026-12-22", doneDate: null },
        { localDate: "2026-12-24", doneDate: null },
        { localDate: "2026-12-26", doneDate: null },
      ],
    });
    expect(marks.map(({ mark }) => mark)).toEqual([
      "done",
      "missed",
      "none",
      "today",
      "none",
      "planned",
      "none",
    ]);
    expect(marks[6]?.date).toBe("2026-12-27");
  });

  it("counts a scheduled day as done when its workout was done on another date", () => {
    const marks = weekMarks({
      weekStart: "2026-12-21",
      today,
      workouts: [],
      missed: [],
      entries: [{ localDate: "2026-12-22", doneDate: "2026-12-20" }],
    });
    expect(marks[1]?.mark).toBe("done");
  });
});

describe("planStatus", () => {
  const plan: ClientPlan = { scheduleMode: "calendar", dayCount: 3, nextUp: null, calendar: null };

  it("tells a plan without days from a workout to do", () => {
    expect(planStatus({ ...plan, dayCount: 0 }, today)).toEqual({ kind: "noDays" });
    expect(planStatus({ ...plan, nextUp: { title: "Pull", estimatedMinutes: 40 } }, today)).toEqual(
      { kind: "workout", scheduledToday: true, title: "Pull", minutes: 40 },
    );
  });

  it("names what follows a day off, also beyond the loaded weeks", () => {
    const later = { localDate: "2027-01-20", title: "Legs" };
    const done = { localDate: "2026-12-23", title: "Push", doneDate: today };
    const soon = { localDate: "2026-12-26", title: "Pull", doneDate: null };
    const off = (entries: (typeof done | typeof soon)[]) =>
      planStatus({ ...plan, calendar: { entries, next: later } }, today);
    expect(off([])).toEqual({ kind: "off", doneToday: false, next: later });
    expect(off([done, soon])).toMatchObject({ doneToday: true, next: { title: "Pull" } });
  });
});

it("takes the first letters of two words", () => {
  expect(initialsOf("  maria de la cruz ")).toBe("MD");
  expect(initialsOf("")).toBe("");
});

describe("clientNeed", () => {
  const client = {
    openPainFlags: 0,
    hasPlan: true,
    lastSessionDate: "2026-12-23",
    since: "2026-10-01",
  };

  it("leaves out a client who is on track", () => {
    expect(clientNeed(client, today)).toBeNull();
    expect(clientNeed({ ...client, lastSessionDate: "2026-12-18" }, today)).toBeNull();
  });

  it("names a pain flag before anything else", () => {
    expect(clientNeed({ ...client, openPainFlags: 2, hasPlan: false }, today)).toEqual({
      kind: "pain",
      count: 2,
    });
  });

  it("names a missing plan before being idle", () => {
    expect(clientNeed({ ...client, hasPlan: false, lastSessionDate: null }, today)).toEqual({
      kind: "noPlan",
    });
  });

  it("names a week or more without a workout", () => {
    expect(clientNeed({ ...client, lastSessionDate: "2026-12-17" }, today)).toEqual({
      kind: "idle",
      days: 7,
    });
    expect(clientNeed({ ...client, lastSessionDate: null }, today)).toEqual({
      kind: "idle",
      days: null,
    });
  });

  it("gives a client who just joined their first week", () => {
    const joined = { ...client, since: "2026-12-20" };
    expect(clientNeed({ ...joined, lastSessionDate: null }, today)).toBeNull();
    // Trained before, under another coach.
    expect(clientNeed({ ...joined, lastSessionDate: "2026-11-01" }, today)).toBeNull();
  });
});
