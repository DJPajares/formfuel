import { describe, expect, it } from "vitest";
import { type LocalWorkoutSession, syncedSession } from "./db";

describe("syncedSession", () => {
  it("sends only the record: the server refuses a field it doesn't know", () => {
    const at = "2026-12-24T01:00:00.000Z";
    const record = {
      id: "session",
      localDate: "2026-12-24",
      assignmentId: null,
      planDayId: null,
      planDayTitle: "Push",
      startedAt: at,
      completedAt: at,
      readinessEnergy: 3,
      readinessSoreness: null,
      updatedAt: at,
      deletedAt: null,
    };
    const row: LocalWorkoutSession = {
      ...record,
      clientId: "me",
      focus: 2,
      rest: null,
      swaps: {},
      prs: [],
      milestone: 10,
      gymId: "gym",
      gymFindings: [{ exerciseId: "x", gymId: "gym", said: "yes", was: "unknown" }],
      takenOver: true,
    };
    expect(syncedSession(row)).toEqual(record);
  });
});
