import { describe, expect, it } from "vitest";
import {
  countsForStrengthMetrics,
  defaultPrescription,
  defaultTrackingMode,
  EQUIPMENT_FILTER_GROUPS,
  formatDuration,
  isEquipmentFilter,
  isEquipmentFilterGroup,
  isExerciseCategory,
  isTrackingMode,
  loadBasisOf,
  matchesEquipmentFilter,
  parseDurationSeconds,
  stepDurationSeconds,
  trackingModeOf,
} from "./muscles";

describe("exercise categories and equipment filter groups", () => {
  it("recognizes valid exercise categories only", () => {
    expect(isExerciseCategory("strength")).toBe(true);
    expect(isExerciseCategory("cardio")).toBe(true);
    expect(isExerciseCategory("warmup")).toBe(true);
    expect(isExerciseCategory("stretching")).toBe(true);
    expect(isExerciseCategory("mobility")).toBe(false);
    expect(isExerciseCategory("")).toBe(false);
  });

  it("recognizes equipment filter groups and individual equipment", () => {
    expect(isEquipmentFilterGroup("freeWeights")).toBe(true);
    expect(isEquipmentFilterGroup("machines")).toBe(true);
    expect(isEquipmentFilterGroup("barbell")).toBe(false);

    expect(isEquipmentFilter("freeWeights")).toBe(true);
    expect(isEquipmentFilter("machines")).toBe(true);
    expect(isEquipmentFilter("barbell")).toBe(true);
    expect(isEquipmentFilter("smithMachine")).toBe(true);
    expect(isEquipmentFilter("unknown")).toBe(false);
  });

  it("matches grouped free weights and machines & cables accurately", () => {
    for (const eq of EQUIPMENT_FILTER_GROUPS.freeWeights) {
      expect(matchesEquipmentFilter(eq, "freeWeights")).toBe(true);
      expect(matchesEquipmentFilter(eq, "machines")).toBe(false);
    }
    for (const eq of EQUIPMENT_FILTER_GROUPS.machines) {
      expect(matchesEquipmentFilter(eq, "machines")).toBe(true);
      expect(matchesEquipmentFilter(eq, "freeWeights")).toBe(false);
    }
    expect(matchesEquipmentFilter("bodyweight", "freeWeights")).toBe(false);
    expect(matchesEquipmentFilter("bodyweight", "machines")).toBe(false);
    expect(matchesEquipmentFilter("bodyweight", "bodyweight")).toBe(true);
    expect(matchesEquipmentFilter("barbell", "dumbbell")).toBe(false);
  });
});

describe("tracking modes, default prescriptions, and duration helpers", () => {
  it("recognizes valid tracking modes", () => {
    expect(isTrackingMode("reps_load")).toBe(true);
    expect(isTrackingMode("reps")).toBe(true);
    expect(isTrackingMode("duration")).toBe(true);
    expect(isTrackingMode("distance")).toBe(false);
  });

  it("counts only strength (or unspecified) exercises for strength metrics", () => {
    expect(countsForStrengthMetrics(undefined)).toBe(true);
    expect(countsForStrengthMetrics("strength")).toBe(true);
    expect(countsForStrengthMetrics("cardio")).toBe(false);
    expect(countsForStrengthMetrics("warmup")).toBe(false);
    expect(countsForStrengthMetrics("stretching")).toBe(false);
  });

  it("picks sensible default tracking modes by category and exercise name", () => {
    expect(defaultTrackingMode({ category: "strength", name: "Back Squat" })).toBe("reps_load");
    expect(defaultTrackingMode({ category: "strength", name: "Plank" })).toBe("duration");
    expect(defaultTrackingMode({ category: "strength", name: "Farmer's Walk" })).toBe("duration");
    expect(defaultTrackingMode({ category: "warmup", name: "Arm Circles" })).toBe("reps");
    expect(defaultTrackingMode({ category: "stretching", name: "Hamstring Stretch" })).toBe(
      "duration",
    );
    expect(defaultTrackingMode({ category: "cardio", name: "Treadmill Run" })).toBe("duration");
  });

  it("builds category-aware default prescriptions", () => {
    expect(
      defaultPrescription({ category: "cardio", equipment: "machine", name: "Treadmill Run" }),
    ).toEqual({
      mode: "duration",
      setCount: 1,
      setType: "working",
      repMin: 0,
      repMax: 0,
      targetDurationSeconds: 900,
      restSeconds: 0,
    });
    expect(
      defaultPrescription({ category: "cardio", equipment: "bodyweight", name: "Burpees" }),
    ).toMatchObject({
      mode: "duration",
      setCount: 3,
      targetDurationSeconds: 45,
      restSeconds: 30,
    });
    expect(
      defaultPrescription({ category: "stretching", equipment: "bodyweight", name: "Pigeon Pose" }),
    ).toMatchObject({
      mode: "duration",
      setCount: 2,
      targetDurationSeconds: 30,
      restSeconds: 30,
    });
    expect(
      defaultPrescription({ category: "warmup", equipment: "bodyweight", name: "Cat-Cow" }),
    ).toMatchObject({
      mode: "reps",
      setCount: 2,
      setType: "warmup",
      repMin: 10,
      repMax: 12,
      targetDurationSeconds: null,
    });
    expect(
      defaultPrescription({ category: "strength", equipment: "barbell", name: "Bench Press" }),
    ).toMatchObject({
      mode: "reps_load",
      setCount: 3,
      setType: "working",
      repMin: 8,
      repMax: 10,
      targetDurationSeconds: null,
    });
  });

  it("formats, parses, and steps durations cleanly", () => {
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(90)).toBe("1m 30s");
    expect(formatDuration(900)).toBe("15m");
    expect(formatDuration(3600)).toBe("1h");
    expect(formatDuration(5400)).toBe("1h 30m");

    expect(parseDurationSeconds("30s")).toBe(30);
    expect(parseDurationSeconds("15m")).toBe(900);
    expect(parseDurationSeconds("1:30")).toBe(90);
    expect(parseDurationSeconds("1m 30s")).toBe(90);
    expect(parseDurationSeconds("1h 15m")).toBe(4500);
    expect(parseDurationSeconds("45")).toBe(45);
    expect(parseDurationSeconds("abc")).toBeNull();
    expect(parseDurationSeconds("0")).toBeNull();

    expect(stepDurationSeconds(30, 1)).toBe(35);
    expect(stepDurationSeconds(60, 1)).toBe(75);
    expect(stepDurationSeconds(300, 1)).toBe(360);
    expect(stepDurationSeconds(1800, 1)).toBe(2100);
    expect(stepDurationSeconds(5, -1)).toBe(5);
  });

  it("resolves trackingModeOf from explicit mode, sets, or category default", () => {
    expect(trackingModeOf([], { category: "strength", name: "Push-up" }, "reps")).toBe("reps");
    expect(trackingModeOf([], { category: "stretching", name: "Pigeon Pose" })).toBe("duration");
    expect(trackingModeOf([{ targetDurationSeconds: 45 }], { category: "strength" })).toBe(
      "duration",
    );
    expect(trackingModeOf([{ targetLoadKg: 40 }], { category: "warmup" })).toBe("reps_load");
    expect(trackingModeOf([{ targetLoadKg: null }], { category: "warmup" })).toBe("reps");
  });

  it("maps each equipment type to its standard load basis", () => {
    expect(loadBasisOf("barbell")).toBe("total");
    expect(loadBasisOf("ezBar")).toBe("total");
    expect(loadBasisOf("trapBar")).toBe("total");
    expect(loadBasisOf("dumbbell")).toBe("each");
    expect(loadBasisOf("kettlebell")).toBe("each");
    expect(loadBasisOf("bodyweight")).toBe("added");
    expect(loadBasisOf("cable")).toBe("default");
    expect(loadBasisOf("machine")).toBe("default");
    expect(loadBasisOf("smithMachine")).toBe("default");
    expect(loadBasisOf("band")).toBe("default");
    expect(loadBasisOf(null)).toBe("default");
    expect(loadBasisOf(undefined)).toBe("default");
  });
});
