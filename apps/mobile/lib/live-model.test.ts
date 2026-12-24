import type { LoggedSetRecord, WorkoutDayRecord } from "@formfuel/shared";
import { expect, it } from "vitest";
import { liveExercises, nextSetOf } from "./live-model";
import type { Workout } from "./workouts";

const exercise = (position: number, sets: number) => ({
  exerciseId: `exercise-${position}`,
  name: "Squat",
  category: "strength",
  equipment: "barbell",
  position,
  supersetGroup: null,
  trackingMode: null,
  primaryMuscles: [],
  cues: [],
  sets: Array.from({ length: sets }, (_, index) => ({
    position: index,
    setType: "working",
    repMin: 5,
    repMax: 5,
    targetLoadKg: 100,
    targetRir: null,
    targetDurationSeconds: null,
  })),
});

it("doesn't count a logged set the plan has lost, so what is left stays open", () => {
  const logged = [0, 1, 2].map((position) => ({
    exerciseId: "exercise-0",
    exercisePosition: 0,
    position,
    reps: 5,
    loadKg: 100,
  })) as LoggedSetRecord[];
  const [first, second] = liveExercises({
    // The coach cut the first exercise from three sets to two meanwhile.
    day: { exercises: [exercise(0, 2), exercise(1, 1)] } as unknown as WorkoutDayRecord,
    workout: { sets: logged, place: { swaps: {} } } as unknown as Workout,
    previous: new Map(),
    drafts: {},
    unit: "kg",
  });
  expect(first?.doneCount).toBe(2);
  expect(nextSetOf(first)).toBeUndefined();
  expect(nextSetOf(second)).toBeDefined();
});
