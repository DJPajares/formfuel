/**
 * The muscle and equipment vocabulary for exercises and day muscle tags (PRD §7, §8). Exercises
 * store these ids; screens show the translated label for each id from the message catalog.
 */
export const MUSCLES = [
  "chest",
  "frontDelts",
  "sideDelts",
  "rearDelts",
  "traps",
  "upperBack",
  "lats",
  "lowerBack",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "obliques",
  "glutes",
  "quads",
  "hamstrings",
  "adductors",
  "abductors",
  "calves",
] as const;

export type Muscle = (typeof MUSCLES)[number];

export function isMuscle(value: string): value is Muscle {
  return (MUSCLES as readonly string[]).includes(value);
}

export const EQUIPMENT = [
  "barbell",
  "dumbbell",
  "kettlebell",
  "cable",
  "machine",
  "smithMachine",
  "ezBar",
  "trapBar",
  "band",
  "bodyweight",
] as const;

export type Equipment = (typeof EQUIPMENT)[number];

export function isEquipment(value: string): value is Equipment {
  return (EQUIPMENT as readonly string[]).includes(value);
}

export const EXERCISE_CATEGORIES = ["strength", "cardio", "warmup", "stretching"] as const;

export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];

export function isExerciseCategory(value: string): value is ExerciseCategory {
  return (EXERCISE_CATEGORIES as readonly string[]).includes(value);
}

export const EQUIPMENT_FILTER_GROUPS = {
  freeWeights: ["barbell", "dumbbell", "kettlebell", "ezBar", "trapBar"],
  machines: ["machine", "smithMachine", "cable"],
} as const satisfies Record<string, readonly Equipment[]>;

export type EquipmentFilterGroup = keyof typeof EQUIPMENT_FILTER_GROUPS;
export type EquipmentFilter = Equipment | EquipmentFilterGroup;

export function isEquipmentFilterGroup(value: string): value is EquipmentFilterGroup {
  return Object.prototype.hasOwnProperty.call(EQUIPMENT_FILTER_GROUPS, value);
}

export function isEquipmentFilter(value: string): value is EquipmentFilter {
  return isEquipment(value) || isEquipmentFilterGroup(value);
}

/**
 * How a set's load is read off the equipment (PRD §9.1):
 * - `total`: bar + plates (barbell, EZ-bar, trap bar)
 * - `each`: weight of one bell (dumbbell, kettlebell)
 * - `added`: external load only, 0 if unweighted (bodyweight)
 * - `default`: stack weight or total plates (cable, machine, Smith machine, band)
 */
export const LOAD_BASES = ["total", "each", "added", "default"] as const;

export type LoadBasis = (typeof LOAD_BASES)[number];

/** Standard load basis for an exercise's equipment, used to label load inputs clearly. */
export function loadBasisOf(equipment?: string | null): LoadBasis {
  switch (equipment) {
    case "barbell":
    case "ezBar":
    case "trapBar":
      return "total";
    case "dumbbell":
    case "kettlebell":
      return "each";
    case "bodyweight":
      return "added";
    default:
      return "default";
  }
}

/** Whether an exercise's equipment matches a single equipment value or a filter group. */
export function matchesEquipmentFilter(equipment: string, filter: EquipmentFilter): boolean {
  if (isEquipmentFilterGroup(filter)) {
    return (EQUIPMENT_FILTER_GROUPS[filter] as readonly string[]).includes(equipment);
  }
  return equipment === filter;
}

/**
 * How a set of an exercise is prescribed and logged:
 * - `reps_load`: weighted strength (reps + load + optional RIR)
 * - `reps`: unweighted reps (warm-ups, drills; load & RIR hidden)
 * - `duration`: timed hold or cardio interval (seconds/minutes; no reps, load, or RIR)
 */
export const TRACKING_MODES = ["reps_load", "reps", "duration"] as const;

export type TrackingMode = (typeof TRACKING_MODES)[number];

export function isTrackingMode(value: string): value is TrackingMode {
  return (TRACKING_MODES as readonly string[]).includes(value);
}

/** Whether an exercise counts toward hypertrophy hard sets, volume, and strength PRs. */
export function countsForStrengthMetrics(category?: string): boolean {
  return category === undefined || category === "strength";
}

const TIMED_HOLD_PATTERN = /\b(plank|hold|walk|carry|hang)\b/i;

/** The natural default tracking mode for an exercise, from its category and name. */
export function defaultTrackingMode(exercise: {
  category?: string;
  equipment?: string;
  name?: string;
}): TrackingMode {
  if (exercise.category === "stretching" || exercise.category === "cardio") return "duration";
  if (exercise.category === "warmup") return "reps";
  if (exercise.name && TIMED_HOLD_PATTERN.test(exercise.name)) return "duration";
  return "reps_load";
}

export interface DefaultPrescription {
  mode: TrackingMode;
  setCount: number;
  setType: "warmup" | "working";
  repMin: number;
  repMax: number;
  targetDurationSeconds: number | null;
  restSeconds: number;
}

/** Smart starting prescription when a coach adds an exercise to a plan day. */
export function defaultPrescription(exercise: {
  category?: string;
  equipment?: string;
  name?: string;
}): DefaultPrescription {
  const mode = defaultTrackingMode(exercise);
  if (exercise.category === "cardio") {
    if (exercise.equipment === "machine") {
      return {
        mode: "duration",
        setCount: 1,
        setType: "working",
        repMin: 0,
        repMax: 0,
        targetDurationSeconds: 900,
        restSeconds: 0,
      };
    }
    return {
      mode: "duration",
      setCount: 3,
      setType: "working",
      repMin: 0,
      repMax: 0,
      targetDurationSeconds: 45,
      restSeconds: 30,
    };
  }
  if (exercise.category === "stretching") {
    return {
      mode: "duration",
      setCount: 2,
      setType: "working",
      repMin: 0,
      repMax: 0,
      targetDurationSeconds: 30,
      restSeconds: 30,
    };
  }
  if (exercise.category === "warmup") {
    return {
      mode: "reps",
      setCount: 2,
      setType: "warmup",
      repMin: 10,
      repMax: 12,
      targetDurationSeconds: null,
      restSeconds: 30,
    };
  }
  if (mode === "duration") {
    return {
      mode: "duration",
      setCount: 3,
      setType: "working",
      repMin: 0,
      repMax: 0,
      targetDurationSeconds: 45,
      restSeconds: 60,
    };
  }
  return {
    mode: "reps_load",
    setCount: 3,
    setType: "working",
    repMin: 8,
    repMax: 10,
    targetDurationSeconds: null,
    restSeconds: 90,
  };
}

/** Infers an exercise's tracking mode from an explicit setting, its planned sets, or its category. */
export function trackingModeOf(
  sets: readonly {
    targetDurationSeconds?: number | null;
    targetLoadKg?: number | null;
    targetRir?: number | null;
  }[],
  exercise?: { category?: string; name?: string },
  explicitMode?: TrackingMode | string | null,
): TrackingMode {
  if (explicitMode && isTrackingMode(explicitMode)) return explicitMode;
  if (sets.some((s) => s.targetDurationSeconds != null && s.targetDurationSeconds > 0)) {
    return "duration";
  }
  if (sets.some((s) => (s.targetLoadKg != null && s.targetLoadKg > 0) || s.targetRir != null)) {
    return "reps_load";
  }
  if (sets.length === 0 && exercise) {
    return defaultTrackingMode(exercise);
  }
  if (
    exercise?.category === "warmup" ||
    exercise?.category === "stretching" ||
    exercise?.category === "cardio"
  ) {
    return "reps";
  }
  return "reps_load";
}

export const DURATION_MAX_SECONDS = 14_400;

/** Compact human duration: `30s`, `1m 30s`, `15m`, `1h 15m`. */
export function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.round(seconds));
  if (clamped < 60) return `${clamped}s`;
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

/** Parses `"30s"`, `"45"`, `"1:30"`, `"15m"`, `"15 min"`, `"1m 30s"`, `"1h 15m"` into seconds. */
export function parseDurationSeconds(text: string): number | null {
  const trimmed = text.trim().toLowerCase();
  if (!trimmed) return null;
  const colon = /^(\d{1,3}):(\d{1,2})$/.exec(trimmed);
  if (colon) {
    const total = Number(colon[1]) * 60 + Number(colon[2]);
    return total > 0 ? Math.min(DURATION_MAX_SECONDS, total) : null;
  }
  const bare = /^(\d{1,5})$/.exec(trimmed);
  if (bare) {
    const total = Number(bare[1]);
    return total > 0 ? Math.min(DURATION_MAX_SECONDS, total) : null;
  }
  const units =
    /^(?:(\d+)\s*h(?:r|rs|our|ours)?)?\s*(?:(\d+)\s*m(?:in|ins|inute|inutes)?)?\s*(?:(\d+)\s*s(?:ec|ecs|econd|econds)?)?$/.exec(
      trimmed,
    );
  if (units && (units[1] || units[2] || units[3])) {
    const total = Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0);
    return total > 0 ? Math.min(DURATION_MAX_SECONDS, total) : null;
  }
  return null;
}

/** Steps a duration up or down by a natural interval (5s, 15s, 1m, or 5m). */
export function stepDurationSeconds(current: number, direction: 1 | -1): number {
  const safe = Math.max(0, Math.round(current));
  const step =
    safe < 60 || (safe === 60 && direction === -1)
      ? 5
      : safe < 300 || (safe === 300 && direction === -1)
        ? 15
        : safe < 1800 || (safe === 1800 && direction === -1)
          ? 60
          : 300;
  const next = safe + direction * step;
  return Math.max(5, Math.min(DURATION_MAX_SECONDS, next));
}

/** Length limits for a coach's custom exercise (PRD §7.1), shared by the API and the form. */
export const EXERCISE_LIMITS = { name: 80, cue: 200, cues: 8, videoUrl: 500 } as const;
