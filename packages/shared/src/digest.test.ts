import { describe, expect, it } from "vitest";
import { readinessAverages, targetChangeDate, targetForWeek } from "./digest";

describe("targetForWeek", () => {
  const changes = [
    { effectiveFrom: "2026-11-04", weeklyTarget: 3 },
    { effectiveFrom: "2026-11-18", weeklyTarget: 4 },
    { effectiveFrom: "2026-11-27", weeklyTarget: null },
  ];

  it("is null before the first change", () => {
    expect(targetForWeek(changes, "2026-11-01")).toBeNull();
    expect(targetForWeek([], "2026-11-01")).toBeNull();
  });

  it("uses the latest change on or before the week's Sunday", () => {
    expect(targetForWeek(changes, "2026-11-08")).toBe(3);
    expect(targetForWeek(changes, "2026-11-15")).toBe(3);
    // A change on Wednesday applies to its own week.
    expect(targetForWeek(changes, "2026-11-22")).toBe(4);
    expect(targetForWeek(changes, "2026-11-29")).toBeNull();
  });

  it("keeps a past week's target when a later change is added", () => {
    const later = [...changes, { effectiveFrom: "2026-12-02", weeklyTarget: 5 }];
    expect(targetForWeek(later, "2026-11-22")).toBe(4);
    expect(targetForWeek(later, "2026-12-06")).toBe(5);
  });

  it("does not depend on the order of the changes", () => {
    expect(targetForWeek(changes.toReversed(), "2026-11-22")).toBe(4);
  });
});

describe("readinessAverages", () => {
  it("averages answered checks only, to one decimal", () => {
    expect(
      readinessAverages([
        { readinessEnergy: 4, readinessSoreness: 2 },
        { readinessEnergy: 3, readinessSoreness: null },
        { readinessEnergy: null, readinessSoreness: null },
        { readinessEnergy: 4, readinessSoreness: 3 },
      ]),
    ).toEqual({ energy: 3.7, soreness: 2.5, checks: 3 });
  });

  it("is empty with no checks", () => {
    expect(readinessAverages([])).toEqual({ energy: null, soreness: null, checks: 0 });
  });
});

describe("targetChangeDate", () => {
  // Monday 07:00 at UTC+8 is still Sunday in UTC.
  const now = new Date("2026-11-29T23:00:00Z");

  it("uses the device's date when it is a real time zone away", () => {
    expect(targetChangeDate("2026-11-30", now)).toBe("2026-11-30");
    expect(targetChangeDate("2026-11-28", now)).toBe("2026-11-28");
  });

  it("never reaches back into a closed week without one, or with a far-off one", () => {
    expect(targetChangeDate(undefined, now)).toBe("2026-11-30");
    expect(targetChangeDate("2026-01-05", now)).toBe("2026-11-30");
    expect(targetChangeDate("2027-01-05", now)).toBe("2026-11-30");
  });
});
