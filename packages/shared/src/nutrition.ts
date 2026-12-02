/**
 * Pure nutrition day-type and target selection rules (PRD §12, fitness-coaching-expert skill).
 * Dates are local calendar dates ("YYYY-MM-DD"); FormFuel stores no time zone.
 */

export const DAY_TYPES = ["training", "rest"] as const;
export type DayType = (typeof DAY_TYPES)[number];

export interface NutritionMacros {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface NutritionTargetRuleInput extends NutritionMacros {
  dayType: DayType;
  /** Local calendar date "YYYY-MM-DD". */
  effectiveFrom: string;
}

export type DayTypeSource = "override" | "workout" | "scheduled" | "default";

/** Formats a Date as the device's local calendar date ("YYYY-MM-DD"), never shifting to UTC. */
export function toLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Decides whether `localDate` is a training day or rest day (PRD §12.1):
 * - A client override wins when set.
 * - Otherwise, any workout started or completed on `localDate` makes it a training day.
 * - Otherwise, in calendar mode, a workout scheduled on `localDate` makes it one (PRD §8.3).
 * - Otherwise, it is a rest day.
 */
export function resolveDayType(input: {
  localDate: string;
  sessionDates: readonly string[];
  scheduledDates?: readonly string[] | undefined;
  override?: DayType | null | undefined;
}): { dayType: DayType; source: DayTypeSource } {
  if (input.override === "training" || input.override === "rest") {
    return { dayType: input.override, source: "override" };
  }
  if (input.sessionDates.includes(input.localDate)) {
    return { dayType: "training", source: "workout" };
  }
  if (input.scheduledDates?.includes(input.localDate)) {
    return { dayType: "training", source: "scheduled" };
  }
  return { dayType: "rest", source: "default" };
}

/**
 * Picks the target with the latest `effectiveFrom` on or before `localDate` for `dayType`.
 * Returns null if no target has taken effect yet.
 */
export function selectEffectiveTarget<T extends NutritionTargetRuleInput>(
  targets: readonly T[],
  dayType: DayType,
  localDate: string,
): T | null {
  let best: T | null = null;
  for (const target of targets) {
    if (target.dayType !== dayType) continue;
    if (target.effectiveFrom > localDate) continue;
    if (!best || target.effectiveFrom > best.effectiveFrom) {
      best = target;
    }
  }
  return best;
}

/** Resolves day type, effective training/rest targets, and the active target for `localDate`. */
export function resolveNutritionDay<T extends NutritionTargetRuleInput>(input: {
  localDate: string;
  sessionDates: readonly string[];
  scheduledDates?: readonly string[] | undefined;
  targets: readonly T[];
  override?: DayType | null | undefined;
}): {
  localDate: string;
  dayType: DayType;
  source: DayTypeSource;
  trainingTarget: T | null;
  restTarget: T | null;
  activeTarget: T | null;
} {
  const { dayType, source } = resolveDayType({
    localDate: input.localDate,
    sessionDates: input.sessionDates,
    scheduledDates: input.scheduledDates,
    override: input.override,
  });
  const trainingTarget = selectEffectiveTarget(input.targets, "training", input.localDate);
  const restTarget = selectEffectiveTarget(input.targets, "rest", input.localDate);
  const activeTarget = dayType === "training" ? trainingTarget : restTarget;
  return {
    localDate: input.localDate,
    dayType,
    source,
    trainingTarget,
    restTarget,
    activeTarget,
  };
}
