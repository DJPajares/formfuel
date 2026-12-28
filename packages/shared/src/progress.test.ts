import { describe, expect, it } from "vitest";
import {
  consistencyWeeks,
  exerciseProgressSummary,
  headlineOf,
  sessionComparison,
  setsByExercise,
  trendOf,
  weeklyMuscleSets,
  weeklyStreak,
  workoutMilestone,
} from "./progress";
import type { SetType } from "./plans";

describe("weeklyStreak", () => {
  it("returns 0/0 with no sessions", () => {
    expect(weeklyStreak({ today: "2026-12-12", sessionDates: [] })).toEqual({
      current: 0,
      best: 0,
    });
  });

  it("keeps the streak alive mid-week when this week has not yet met target", () => {
    // Today is Wed 2026-12-09 (week 2026-12-07..13). Target is 3/week.
    // Prior 2 weeks met target; this week has 1 so far.
    const result = weeklyStreak({
      today: "2026-12-09",
      targetChanges: [{ effectiveFrom: "2026-01-01", weeklyTarget: 3 }],
      sessionDates: [
        "2026-11-23",
        "2026-11-25",
        "2026-11-27", // week 1 met (3/3)
        "2026-11-30",
        "2026-12-02",
        "2026-12-04", // week 2 met (3/3)
        "2026-12-08", // this week (1/3 so far)
      ],
    });
    expect(result).toEqual({ current: 2, best: 2 });
  });

  it("includes this week once its target is met and tracks historical best streak", () => {
    const result = weeklyStreak({
      today: "2026-12-12",
      targetChanges: [{ effectiveFrom: "2026-01-01", weeklyTarget: 2 }],
      sessionDates: [
        // Older 3-week run
        "2026-10-19",
        "2026-10-21",
        "2026-10-26",
        "2026-10-28",
        "2026-11-02",
        "2026-11-04",
        // Gap week 2026-11-09..15 (only 1 session)
        "2026-11-10",
        // Current 2-week run including this week
        "2026-11-30",
        "2026-12-03",
        "2026-12-07",
        "2026-12-10",
      ],
    });
    expect(result).toEqual({ current: 2, best: 3 });
  });

  it("uses historical weekly target changes rather than retroactively applying a new target", () => {
    const result = weeklyStreak({
      today: "2026-12-12",
      targetChanges: [
        { effectiveFrom: "2026-11-20", weeklyTarget: 2 },
        { effectiveFrom: "2026-12-07", weeklyTarget: 4 },
      ],
      sessionDates: [
        "2026-11-24",
        "2026-11-26", // met old target 2
        "2026-12-01",
        "2026-12-03", // met old target 2
        "2026-12-08",
        "2026-12-10", // only 2 of new target 4 (still in progress)
      ],
    });
    expect(result).toEqual({ current: 2, best: 2 });
  });

  it("does not enforce a target on weeks before the first target change", () => {
    const result = weeklyStreak({
      today: "2026-12-12",
      targetChanges: [{ effectiveFrom: "2026-12-07", weeklyTarget: 4 }],
      sessionDates: [
        "2026-11-24", // week before any target existed (>= 1 counts)
        "2026-12-01", // week before any target existed (>= 1 counts)
        "2026-12-08", // current week (1 of 4, still open)
      ],
    });
    expect(result).toEqual({ current: 2, best: 2 });
  });

  it("counts >= 1 workout per week when no target is set", () => {
    const result = weeklyStreak({
      today: "2026-12-12",
      sessionDates: ["2026-11-30", "2026-12-09"],
    });
    expect(result).toEqual({ current: 2, best: 2 });
  });
});

describe("consistencyWeeks", () => {
  it("returns the requested number of Mon-Sun weeks oldest first", () => {
    const weeks = consistencyWeeks({
      today: "2026-12-12",
      count: 4,
      targetChanges: [{ effectiveFrom: "2026-01-01", weeklyTarget: 2 }],
      sessionDates: ["2026-12-08", "2026-12-10", "2026-12-10"],
    });
    expect(weeks).toHaveLength(4);
    expect(weeks[0]?.weekStart).toBe("2026-11-16");
    expect(weeks[3]).toEqual({
      weekStart: "2026-12-07",
      weekEnd: "2026-12-13",
      completed: 3,
      target: 2,
      met: true,
      dates: ["2026-12-08", "2026-12-10"],
    });
  });
});

describe("sessionComparison", () => {
  it("returns null when there are no previous sets", () => {
    expect(
      sessionComparison({
        currentSets: [{ exerciseId: "e1", setType: "working", loadKg: 60, reps: 8 }],
        previousSets: [],
      }),
    ).toBeNull();
  });

  it("excludes warm-ups and computes volume delta and progressed exercises", () => {
    const result = sessionComparison({
      previousSets: [
        { exerciseId: "bench", setType: "warmup", loadKg: 40, reps: 10 },
        { exerciseId: "bench", setType: "working", loadKg: 80, reps: 8 }, // 640
        { exerciseId: "row", setType: "working", loadKg: 60, reps: 10 }, // 600
      ],
      currentSets: [
        { exerciseId: "bench", setType: "warmup", loadKg: 50, reps: 10 },
        { exerciseId: "bench", setType: "working", loadKg: 82.5, reps: 8 }, // 660 (progressed)
        { exerciseId: "row", setType: "working", loadKg: 60, reps: 10 }, // 600 (matched)
      ],
    });
    expect(result).toEqual({
      currentVolumeKg: 1260,
      previousVolumeKg: 1240,
      volumeDeltaKg: 20,
      volumeDeltaPercent: 1.6,
      progressedExercises: 1,
      comparedExercises: 2,
    });
  });

  it("compares volume only across exercises present in both sessions", () => {
    const result = sessionComparison({
      previousSets: [{ exerciseId: "bench", setType: "working", loadKg: 80, reps: 10 }],
      currentSets: [
        { exerciseId: "bench", setType: "working", loadKg: 80, reps: 10 },
        { exerciseId: "new-exercise", setType: "working", loadKg: 50, reps: 10 },
      ],
    });
    expect(result).toEqual({
      currentVolumeKg: 800,
      previousVolumeKg: 800,
      volumeDeltaKg: 0,
      volumeDeltaPercent: 0,
      progressedExercises: 0,
      comparedExercises: 1,
    });
  });

  it("recognizes bodyweight rep progression when load is 0", () => {
    const result = sessionComparison({
      previousSets: [{ exerciseId: "pullup", setType: "working", loadKg: 0, reps: 8 }],
      currentSets: [{ exerciseId: "pullup", setType: "working", loadKg: 0, reps: 10 }],
    });
    expect(result).toEqual({
      currentVolumeKg: 0,
      previousVolumeKg: 0,
      volumeDeltaKg: 0,
      volumeDeltaPercent: null,
      progressedExercises: 1,
      comparedExercises: 1,
    });
  });
});

describe("weeklyMuscleSets", () => {
  it("counts working and drop sets per primary muscle and excludes warm-ups and cardio", () => {
    const counts = weeklyMuscleSets([
      { primaryMuscles: ["chest"], setType: "warmup", category: "strength" },
      { primaryMuscles: ["chest", "triceps"], setType: "working", category: "strength" },
      { primaryMuscles: ["chest"], setType: "drop", category: "strength" },
      { primaryMuscles: ["quads"], setType: "working", category: "cardio" },
    ]);
    expect(counts).toEqual([
      { muscle: "chest", sets: 2 },
      { muscle: "triceps", sets: 1 },
    ]);
  });
});

describe("workoutMilestone", () => {
  it("detects milestone counts and ignores non-milestones", () => {
    expect(workoutMilestone(0)).toBeNull();
    expect(workoutMilestone(1)).toBe(1);
    expect(workoutMilestone(5)).toBe(5);
    expect(workoutMilestone(10)).toBe(10);
    expect(workoutMilestone(25)).toBe(25);
    expect(workoutMilestone(50)).toBe(50);
    expect(workoutMilestone(100)).toBe(100);
    expect(workoutMilestone(150)).toBe(150);
    expect(workoutMilestone(12)).toBeNull();
    expect(workoutMilestone(125)).toBeNull();
  });
});

describe("exerciseProgressSummary", () => {
  it("tracks all-time bests and chronological trend points without mixing heavy load with back-off reps", () => {
    const list = exerciseProgressSummary([
      {
        localDate: "2026-12-01",
        sets: [
          {
            exerciseId: "bench",
            exerciseName: "Bench Press",
            primaryMuscles: ["chest"],
            setType: "warmup",
            loadKg: 40,
            reps: 10,
          },
          {
            exerciseId: "bench",
            exerciseName: "Bench Press",
            primaryMuscles: ["chest"],
            setType: "working",
            loadKg: 100,
            reps: 3,
          },
          {
            exerciseId: "bench",
            exerciseName: "Bench Press",
            primaryMuscles: ["chest"],
            setType: "working",
            loadKg: 70,
            reps: 12,
          },
          {
            exerciseId: "bench",
            exerciseName: "Bench Press",
            primaryMuscles: ["chest"],
            setType: "drop",
            loadKg: 120,
            reps: 5,
          },
        ],
      },
      {
        localDate: "2026-12-08",
        sets: [
          {
            exerciseId: "bench",
            exerciseName: "Bench Press",
            primaryMuscles: ["chest"],
            setType: "working",
            loadKg: 102.5,
            reps: 3,
          },
        ],
      },
    ]);

    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      exerciseId: "bench",
      exerciseName: "Bench Press",
      bestLoadKg: 102.5,
      bestLoadReps: 3,
      bestLoadDate: "2026-12-08",
      bestReps: 12,
      bestRepsLoadKg: 70,
      bestRepsDate: "2026-12-01",
      sessionCount: 2,
      latestDate: "2026-12-08",
    });
    // Point 0 keeps bestLoadReps = 3 (matching 100 kg), not bestReps = 12 (from the 70 kg set).
    expect(list[0]?.points[0]).toMatchObject({
      localDate: "2026-12-01",
      bestLoadKg: 100,
      bestLoadReps: 3,
      bestReps: 12,
    });
    expect(list[0]?.points).toHaveLength(2);
  });
});

describe("headlineOf and trendOf", () => {
  const point = { bestLoadKg: 60, bestE1rmKg: 70, bestReps: 5 };
  it("uses the estimated 1RM, and the load for sessions without one", () => {
    const exercise = { ...point, points: [{ ...point, bestE1rmKg: null }, point] };
    expect(headlineOf(exercise)).toBe("e1rm");
    expect(trendOf(exercise)).toEqual([60, 70]);
  });
  it("uses the load when no set had an estimate", () => {
    expect(headlineOf({ ...point, bestE1rmKg: null })).toBe("load");
  });
  it("uses reps at bodyweight", () => {
    const pullUp = { bestLoadKg: 0, bestE1rmKg: 0, bestReps: 8 };
    expect(headlineOf(pullUp)).toBe("reps");
    expect(trendOf({ ...pullUp, points: [{ ...pullUp, bestReps: 6 }, pullUp] })).toEqual([6, 8]);
  });
});

describe("setsByExercise", () => {
  it("groups by exercise and place, and numbers all but warm-ups", () => {
    const sets: [string, number, SetType][] = [
      ["bench", 1, "warmup"],
      ["bench", 1, "working"],
      ["bench", 1, "drop"],
      ["row", 2, "working"],
      ["bench", 3, "working"],
    ];
    const groups = setsByExercise(
      sets.map(([exerciseId, exercisePosition, setType]) => ({
        exerciseId,
        exercisePosition,
        setType,
      })),
    );
    expect(groups.map((group) => group.map(({ number }) => number))).toEqual([
      [null, 1, 2],
      [1],
      [1],
    ]);
  });
});
