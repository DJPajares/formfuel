import { describe, expect, it } from "vitest";
import {
  EQUIPMENT_FILTER_GROUPS,
  isEquipmentFilter,
  isEquipmentFilterGroup,
  isExerciseCategory,
  matchesEquipmentFilter,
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
