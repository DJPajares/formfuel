/**
 * Pure plan-builder helpers shared by the API and web app (PRD §6, §10).
 * No framework or database imports here.
 */

export const SET_TYPES = ["warmup", "working", "drop"] as const;
export type SetType = (typeof SET_TYPES)[number];

export const DEFAULT_REST_SECONDS = 90;
export const MIN_WEEKLY_TARGET = 1;
export const MAX_WEEKLY_TARGET = 7;

/** The longest plan or workout description: what it aims at and who it's for. */
export const DESCRIPTION_MAX = 1000;

export interface PlanSetShape {
  setType: SetType;
  repMin: number;
  repMax: number;
  targetLoadKg: number | null;
  targetRir: number | null;
}

/** Moves an item from `fromIndex` to `toIndex`, returning a new array. Out-of-bounds indices are a no-op. */
export function moveItem<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved !== undefined) next.splice(toIndex, 0, moved);
  return next;
}

/** Clamps a rep range so `repMin >= 0` and `repMax >= repMin`. */
export function normalizeRepRange(
  repMin: number,
  repMax: number,
): { repMin: number; repMax: number } {
  const min = Math.max(0, Math.trunc(repMin));
  const max = Math.max(min, Math.trunc(repMax));
  return { repMin: min, repMax: max };
}

/** Formats a rep range: a single number when min === max, otherwise "min–max". */
export function formatRepRange(repMin: number, repMax: number): string {
  return repMin === repMax ? String(repMin) : `${repMin}–${repMax}`;
}

/** Creates `count` copies of `template` for the "Add N sets" quick action (PRD §6.1). */
export function createSetBatch<T extends PlanSetShape>(
  template: T,
  count: number,
  createId: () => string,
): (T & { id: string })[] {
  const safeCount = Math.max(0, Math.min(20, Math.trunc(count)));
  return Array.from({ length: safeCount }, () => ({
    ...template,
    id: createId(),
  }));
}
