/**
 * A workout being planned, as the editors on web and phone hold it before it is saved (PRD §6.1):
 * a plan's day or one calendar session, and what a coach can do to its exercises and sets.
 * Pure functions: no framework or database imports.
 */
import { uuidv7 } from "./ids";
import {
  defaultPrescription,
  DURATION_MAX_SECONDS,
  type TrackingMode,
  trackingModeOf,
} from "./muscles";

import { type MuscleGroup, type QuickAddInput, weeklySetsByMuscleGroup } from "./plan-insights";
import { createSetBatch, MAX_WEEKLY_TARGET, normalizeRepRange, type SetType } from "./plans";
import { type PlanFrequency, planTrainingWeekdays } from "./program";
import type { IsoWeekday } from "./schedule";
import {
  fitSection,
  moveToSection,
  sectionForCategory,
  sectionInsertIndex,
  type WorkoutSection,
  workoutSectionsOf,
} from "./sections";
import {
  applySupersetScheme,
  freeSupersetGroup,
  isLinkedToNext,
  normalizeSupersetGroups,
  setSupersetLink,
  sharedSupersetScheme,
  stepExercise,
  supersetRangeOf,
  type SupersetScheme,
} from "./supersets";

/** The most workouts a plan holds, as the API has it. */
export const PLAN_DAYS_MAX = 14;

/** The most a workout holds; `superset` is per superset made in the editor. */
export const WORKOUT_LIMITS = { exercises: 40, sets: 50, cues: 20, superset: 4 } as const;

export interface ExerciseOption {
  id: string;
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string;
  category: string;
  imagePath: string | null;
  videoUrl: string | null;
  animationClip: string | null;
  defaultCues: string[];
  /** Set in the picker's list: the coach's own exercise (PRD §7.1). */
  isCustom?: boolean | undefined;
}

export interface PlanSetDraft {
  id: string;
  setType: SetType;
  repMin: number;
  repMax: number;
  targetLoadKg: number | null;
  targetRir: number | null;
  targetDurationSeconds: number | null;
}

export interface PlanExerciseDraft {
  id: string;
  exerciseId: string;
  /** Adjacent exercises with the same number form a superset (PRD §6). */
  supersetGroup: number | null;
  restSeconds: number;
  trackingMode: TrackingMode | null;
  /** Warm-up, main or cool-down as the coach set it; null: worked out from category and place. */
  section: WorkoutSection | null;
  activeRest: boolean;
  cues: string[];
  exercise: ExerciseOption;
  sets: PlanSetDraft[];
}

export interface PlanDayDraft {
  /** Stable React key (client UUIDv7 or server UUID). */
  clientId: string;
  /** Server PlanDay id if already persisted, so edits preserve WorkoutSession links. */
  serverId?: string | undefined;
  title: string;
  description: string;
  exercises: PlanExerciseDraft[];
}

/** A plan's block settings (PRD §6.1). */
export interface BlockSettingsDraft {
  frequency: PlanFrequency;
  /** Flexible only: the most days a week. */
  weeklyTargetMax: number | null;
  /** The weekdays calendar quick fill suggests; empty: the default spread for the days. */
  suggestedWeekdays: IsoWeekday[];
}

export interface PlanDraft {
  id: string;
  title: string;
  description: string;
  weeklyTarget: number | null;
  /** Missing in a draft saved on this device before block settings existed. */
  block?: BlockSettingsDraft;
  days: PlanDayDraft[];
  updatedAt: string;
}

export interface ApiPlanDetail {
  id: string;
  title: string;
  description: string | null;
  weeklyTarget: number | null;
  frequency: PlanFrequency;
  weeklyTargetMax: number | null;
  suggestedWeekdays: IsoWeekday[];
  isTemplate: boolean;
  updatedAt: string;
  days: {
    id: string;
    position: number;
    title: string;
    description: string | null;
    exercises: {
      id: string;
      position: number;
      exerciseId: string;
      supersetGroup: number | null;
      restSeconds: number;
      trackingMode: TrackingMode | null;
      section: WorkoutSection | null;
      activeRest: boolean;
      cues: string[];
      exercise: ExerciseOption;
      sets: {
        id: string;
        position: number;
        setType: SetType;
        repMin: number;
        repMax: number;
        targetLoadKg: number | null;
        targetRir: number | null;
        targetDurationSeconds: number | null;
      }[];
    }[];
  }[];
}

/** A day of a plan, or one calendar session, as the editor holds it. */
export function toDayDraft(day: ApiPlanDetail["days"][number]): PlanDayDraft {
  return {
    clientId: day.id,
    serverId: day.id,
    title: day.title,
    description: day.description ?? "",
    exercises: day.exercises.map((ex) => ({
      id: ex.id,
      exerciseId: ex.exerciseId,
      supersetGroup: ex.supersetGroup,
      restSeconds: ex.restSeconds,
      trackingMode: ex.trackingMode ?? null,
      section: ex.section ?? null,
      activeRest: ex.activeRest ?? false,
      cues: [...ex.cues],
      exercise: ex.exercise,
      sets: ex.sets.map((s) => ({
        id: s.id,
        setType: s.setType,
        repMin: s.repMin,
        repMax: s.repMax,
        targetLoadKg: s.targetLoadKg,
        targetRir: s.targetRir,
        targetDurationSeconds: s.targetDurationSeconds ?? null,
      })),
    })),
  };
}

/** One day as the API saves it: a plan day, or a calendar session (without its id). */
export function toDaySavePayload(day: PlanDayDraft) {
  return {
    ...(day.serverId ? { id: day.serverId } : {}),
    title: day.title.trim(),
    description: day.description.trim() || null,
    exercises: normalizeSupersetGroups(day.exercises).map((ex) => ({
      exerciseId: ex.exerciseId,
      supersetGroup: ex.supersetGroup,
      restSeconds: Math.max(0, Math.min(3600, Math.trunc(ex.restSeconds || 0))),
      trackingMode: ex.trackingMode ?? null,
      section: ex.section ?? null,
      activeRest: ex.activeRest ?? false,
      cues: ex.cues.map((c) => c.trim()).filter(Boolean),
      sets: ex.sets.map((s) => {
        const duration =
          s.targetDurationSeconds !== null &&
          Number.isFinite(s.targetDurationSeconds) &&
          s.targetDurationSeconds >= 1
            ? Math.min(DURATION_MAX_SECONDS, Math.trunc(s.targetDurationSeconds))
            : null;
        const { repMin, repMax } =
          duration !== null
            ? { repMin: 0, repMax: 0 }
            : normalizeRepRange(Math.min(500, s.repMin || 0), Math.min(500, s.repMax || 0));
        return {
          setType: s.setType,
          repMin,
          repMax,
          targetLoadKg:
            duration === null &&
            s.targetLoadKg !== null &&
            Number.isFinite(s.targetLoadKg) &&
            s.targetLoadKg >= 0
              ? Math.min(2000, s.targetLoadKg)
              : null,
          targetRir:
            duration === null &&
            s.targetRir !== null &&
            Number.isFinite(s.targetRir) &&
            s.targetRir >= 0
              ? Math.min(10, Math.trunc(s.targetRir))
              : null,
          targetDurationSeconds: duration,
        };
      }),
    })),
  };
}

export function toPlanDraft(plan: ApiPlanDetail): PlanDraft {
  return {
    id: plan.id,
    title: plan.title,
    description: plan.description ?? "",
    weeklyTarget: plan.weeklyTarget,
    block: {
      frequency: plan.frequency,
      weeklyTargetMax: plan.weeklyTargetMax,
      suggestedWeekdays: [...plan.suggestedWeekdays],
    },
    updatedAt: plan.updatedAt,
    days: plan.days.map(toDayDraft),
  };
}

export function toSavePayload(draft: PlanDraft) {
  return {
    title: draft.title.trim(),
    description: draft.description.trim() || null,
    weeklyTarget: draft.weeklyTarget,
    // Left out for an older local draft: the server keeps what it has.
    ...(draft.block && {
      frequency: draft.block.frequency,
      weeklyTargetMax: draft.block.frequency === "flexible" ? draft.block.weeklyTargetMax : null,
      suggestedWeekdays: draft.block.suggestedWeekdays,
    }),
    days: draft.days.map(toDaySavePayload),
  };
}

export const DEFAULT_BLOCK_SETTINGS: BlockSettingsDraft = {
  frequency: "strict",
  weeklyTargetMax: null,
  suggestedWeekdays: [],
};

/**
 * Keeps block settings valid for new days a week: flexible needs room above the lowest count, so
 * it turns strict at 7 or with no days set, and its most days stays above the lowest.
 */
function fitBlockSettings(
  block: BlockSettingsDraft,
  weeklyTarget: number | null,
): BlockSettingsDraft {
  if (block.frequency !== "flexible") return block;
  if (weeklyTarget === null || weeklyTarget >= MAX_WEEKLY_TARGET) {
    return { ...block, frequency: "strict", weeklyTargetMax: null };
  }
  const max = block.weeklyTargetMax ?? weeklyTarget + 1;
  return { ...block, weeklyTargetMax: max > weeklyTarget ? max : weeklyTarget + 1 };
}

/** Sets how often a plan is done. Picked days that no longer match go back to the default spread. */
export function withWeeklyTarget(draft: PlanDraft, weeklyTarget: number | null): PlanDraft {
  const block = fitBlockSettings(draft.block ?? DEFAULT_BLOCK_SETTINGS, weeklyTarget);
  const keepDays = weeklyTarget !== null && block.suggestedWeekdays.length === weeklyTarget;
  return {
    ...draft,
    weeklyTarget,
    block: keepDays ? block : { ...block, suggestedWeekdays: [] },
  };
}

export const withTrainingWeekdays = (
  draft: PlanDraft,
  suggestedWeekdays: IsoWeekday[],
): PlanDraft => ({
  ...draft,
  block: { ...(draft.block ?? DEFAULT_BLOCK_SETTINGS), suggestedWeekdays },
});

/** The days a plan suggests when it goes onto a calendar: picked, or the default spread. */
export const trainingWeekdaysOf = ({ block, weeklyTarget, days }: PlanDraft): IsoWeekday[] =>
  planTrainingWeekdays({
    suggestedWeekdays: block?.suggestedWeekdays ?? [],
    weeklyTarget,
    dayCount: Math.max(1, days.length),
  });

/** Hard sets per muscle group, by week or for the whole plan (see `setsCoverOneWeek`). */
export const muscleSetsOf = ({ days, weeklyTarget }: PlanDraft): Record<MuscleGroup, number> =>
  weeklySetsByMuscleGroup(
    days.map((day) => ({
      exercises: day.exercises.map(({ exercise, sets }) => ({
        category: exercise.category,
        primaryMuscles: exercise.primaryMuscles,
        secondaryMuscles: exercise.secondaryMuscles,
        sets,
      })),
    })),
    weeklyTarget,
  );

/** Undoes a removed workout: only it comes back, so changes made since are kept. */
export function restoreDay(draft: PlanDraft, removed: PlanDayDraft, index: number): PlanDraft {
  if (draft.days.some((day) => day.clientId === removed.clientId)) return draft;
  const { days } = draft;
  return { ...draft, days: [...days.slice(0, index), removed, ...days.slice(index)] };
}

export function createExerciseDraft(exercise: ExerciseOption): PlanExerciseDraft {
  const preset = defaultPrescription(exercise);
  return {
    id: uuidv7(),
    exerciseId: exercise.id,
    supersetGroup: null,
    restSeconds: preset.restSeconds,
    trackingMode: preset.mode,
    section: sectionForCategory(exercise.category),
    activeRest: false,
    cues: [...exercise.defaultCues],
    exercise,
    sets: Array.from({ length: preset.setCount }, () => ({
      id: uuidv7(),
      setType: preset.setType,
      repMin: preset.repMin,
      repMax: preset.repMax,
      targetLoadKg: null,
      targetRir: null,
      targetDurationSeconds: preset.targetDurationSeconds,
    })),
  };
}

export function duplicateDayDraft(day: PlanDayDraft, copyTitle: string): PlanDayDraft {
  return {
    clientId: uuidv7(),
    title: copyTitle,
    description: day.description,
    exercises: day.exercises.map((ex) => ({
      ...ex,
      id: uuidv7(),
      cues: [...ex.cues],
      sets: ex.sets.map((s) => ({ ...s, id: uuidv7() })),
    })),
  };
}

/** The drafts with their library category on top, as the section rules read it. */
export function withCategory(list: readonly PlanExerciseDraft[]) {
  return list.map((ex) => ({ ...ex, category: ex.exercise.category }));
}

/** A new exercise entry, with the sets typed next to its name when there are any. */
export function newExerciseEntry(
  option: ExerciseOption,
  scheme?: QuickAddInput,
): PlanExerciseDraft {
  const base = createExerciseDraft(option);
  if (!scheme || (scheme.sets === null && scheme.rir === null)) return base;
  const nextMode =
    scheme.rir !== null
      ? "reps_load"
      : base.trackingMode === "duration"
        ? "reps_load"
        : base.trackingMode;
  return {
    ...base,
    trackingMode: nextMode,
    sets: createSetBatch(
      {
        setType: "working" as const,
        repMin: scheme.repMin ?? 8,
        repMax: scheme.repMax ?? 12,
        targetLoadKg: null,
        targetRir: nextMode === "reps_load" ? scheme.rir : null,
        targetDurationSeconds: null,
      },
      scheme.sets ?? base.sets.length,
      uuidv7,
    ),
  };
}

const sectionOf = (item: PlanExerciseDraft) =>
  item.section ?? sectionForCategory(item.exercise.category);

/** Each lands at the end of its section: a warm-up move with the warm-up, a stretch last. */
export function insertExercises(
  list: readonly PlanExerciseDraft[],
  entries: readonly PlanExerciseDraft[],
): PlanExerciseDraft[] {
  const next = [...list];
  for (const entry of entries) {
    next.splice(sectionInsertIndex(withCategory(next), sectionOf(entry)), 0, entry);
  }
  return next;
}

/** A superset made in one step: the sets every member shares, and rest after each round. */
export interface SupersetSetup extends SupersetScheme {
  restSeconds: number;
}

export const DEFAULT_SUPERSET_SETUP: SupersetSetup = {
  rounds: 3,
  repMin: 8,
  repMax: 12,
  restSeconds: 90,
};

/** The member's sets reshaped to the superset's shared rounds and reps. */
export function withScheme(item: PlanExerciseDraft, scheme: SupersetScheme): PlanExerciseDraft {
  const { id: _id, ...template } = item.sets.at(-1) ?? {
    id: "",
    setType: "working" as const,
    repMin: scheme.repMin,
    repMax: scheme.repMax,
    targetLoadKg: null,
    targetRir: null,
    targetDurationSeconds: null,
  };
  return { ...item, sets: applySupersetScheme(item.sets, scheme, template, uuidv7) };
}

/**
 * Adds a new superset at the end of its first exercise's section. Members keep their own set
 * types, loads and times; only rounds, reps and rest are shared.
 */
export function insertSuperset(
  list: readonly PlanExerciseDraft[],
  entries: readonly PlanExerciseDraft[],
  setup: SupersetSetup,
): PlanExerciseDraft[] {
  const first = entries[0];
  if (!first) return [...list];
  const section = sectionOf(first);
  const supersetGroup = freeSupersetGroup(list);
  const next = [...list];
  next.splice(
    sectionInsertIndex(withCategory(next), section),
    0,
    ...entries.map((entry) => ({
      ...withScheme(entry, setup),
      section,
      supersetGroup,
      restSeconds: setup.restSeconds,
    })),
  );
  return normalizeSupersetGroups(next);
}

const rangeOf = (list: readonly PlanExerciseDraft[], id: string) =>
  supersetRangeOf(
    list,
    list.findIndex((ex) => ex.id === id),
  );

/** Adds to the end of the superset that starts with `firstId`, with its shared sets and rest. */
export function joinSuperset(
  list: readonly PlanExerciseDraft[],
  firstId: string,
  entries: readonly PlanExerciseDraft[],
): PlanExerciseDraft[] {
  const range = rangeOf(list, firstId);
  if (!range) return [...list];
  const members = list.slice(range.start, range.end + 1);
  const shared = sharedSupersetScheme(members);
  const last = members.at(-1)!;
  const joined = entries.map((entry) => {
    const item = {
      ...entry,
      section: last.section,
      supersetGroup: last.supersetGroup,
      restSeconds: last.restSeconds,
    };
    return shared ? withScheme(item, shared) : item;
  });
  const next = [...list];
  next.splice(range.end + 1, 0, ...joined);
  return normalizeSupersetGroups(next);
}

/** Changes every member of the superset that starts with `firstId`. */
export function changeSuperset(
  list: readonly PlanExerciseDraft[],
  firstId: string,
  edit: (item: PlanExerciseDraft) => PlanExerciseDraft,
): PlanExerciseDraft[] {
  const range = rangeOf(list, firstId);
  if (!range) return [...list];
  return list.map((ex, i) => (i >= range.start && i <= range.end ? edit(ex) : ex));
}

/** Turns the superset that starts with `firstId` back into single exercises. */
export const splitSuperset = (list: readonly PlanExerciseDraft[], firstId: string) =>
  normalizeSupersetGroups(changeSuperset(list, firstId, (ex) => ({ ...ex, supersetGroup: null })));

/** Saves a changed exercise. A new section moves it, with its superset, to that section's end. */
export function replaceExercise(
  list: readonly PlanExerciseDraft[],
  next: PlanExerciseDraft,
): PlanExerciseDraft[] {
  const index = list.findIndex((ex) => ex.id === next.id);
  const previous = list[index];
  if (!previous) return [...list];
  const updated = list.map((ex) => (ex.id === next.id ? next : ex));
  // Compare with the section it shows in too: a superset shows one section for all members.
  const shown = workoutSectionsOf(withCategory(list))[index];
  if (!next.section || (next.section === previous.section && next.section === shown)) {
    return updated;
  }
  // Read as they were, with categories, then keep the drafts themselves (with their new section).
  const byId = new Map(updated.map((ex) => [ex.id, ex]));
  return moveToSection(withCategory(list), index, next.section).map(({ id, section }) => {
    const ex = byId.get(id)!;
    return section === ex.section ? ex : { ...ex, section };
  });
}

/**
 * Moves or links with sections kept in order: the sections shown before are saved first (so a
 * move doesn't reshuffle exercises left on the automatic rule), then the moved exercise takes its
 * neighbours' section when its own no longer fits there.
 */
export function withSectionsKept(
  list: readonly PlanExerciseDraft[],
  id: string | undefined,
  edit: (list: PlanExerciseDraft[]) => PlanExerciseDraft[],
): PlanExerciseDraft[] {
  const shown = workoutSectionsOf(withCategory(list));
  const next = edit(
    list.map((ex, i) => (ex.section ? ex : { ...ex, section: shown[i] ?? "main" })),
  );
  const index = next.findIndex((ex) => ex.id === id);
  if (index < 0) return next;
  const fitted = fitSection(withCategory(next), index);
  return next.map((ex, i) => {
    const section = fitted[i]?.section ?? null;
    return section === ex.section ? ex : { ...ex, section };
  });
}

/** One step up or down, never splitting a superset (see `stepExercise`). */
export const moveExercise = (list: readonly PlanExerciseDraft[], id: string, direction: -1 | 1) =>
  withSectionsKept(list, id, (l) =>
    stepExercise(
      l,
      l.findIndex((ex) => ex.id === id),
      direction,
    ),
  );

/** Supersets an exercise with the one after it, or unlinks them. They share one section. */
export const linkExercise = (list: readonly PlanExerciseDraft[], id: string, linked: boolean) =>
  withSectionsKept(list, id, (l) =>
    setSupersetLink(
      l,
      l.findIndex((ex) => ex.id === id),
      linked,
    ),
  );

export const removeExercise = (list: readonly PlanExerciseDraft[], id: string) =>
  normalizeSupersetGroups(list.filter((ex) => ex.id !== id));

/**
 * Undoes a removal: only that exercise comes back, so changes made since are kept. `before` is the
 * list it was removed from. It rejoins the members of its superset that are still next to it, and never splits another one.
 */
export function restoreExercise(
  list: readonly PlanExerciseDraft[],
  before: readonly PlanExerciseDraft[],
  id: string,
): PlanExerciseDraft[] {
  const index = before.findIndex((ex) => ex.id === id);
  const removed = before[index];
  if (!removed || list.some((ex) => ex.id === id)) return [...list];
  let at = Math.min(index, list.length);
  const group = Math.max(0, ...list.map((ex) => ex.supersetGroup ?? 0)) + 1;
  const mates = new Set(
    before
      .filter((ex) => ex.supersetGroup !== null && ex.supersetGroup === removed.supersetGroup)
      .map((ex) => ex.id),
  );
  const isMate = (ex: PlanExerciseDraft | undefined) => ex !== undefined && mates.has(ex.id);
  if (!isMate(list[at - 1]) && !isMate(list[at])) {
    while (at > 0 && isLinkedToNext(list, at - 1)) at += 1;
  }
  let from = at;
  while (from > 0 && mates.has(list[from - 1]!.id)) from -= 1;
  let to = at;
  while (to < list.length && mates.has(list[to]!.id)) to += 1;
  const rejoin = (ex: PlanExerciseDraft) => ({ ...ex, supersetGroup: group });
  return normalizeSupersetGroups([
    ...list.slice(0, from),
    ...list.slice(from, at).map(rejoin),
    rejoin(removed),
    ...list.slice(at, to).map(rejoin),
    ...list.slice(to),
  ]);
}

/** Where an exercise's rest applies: after each set, after each superset round, or not at all. */
export type RestMode = "set" | "round" | "none";

export function restModeOf(list: readonly PlanExerciseDraft[], index: number): RestMode {
  if (!supersetRangeOf(list, index)) return "set";
  return isLinkedToNext(list, index) ? "none" : "round";
}

export const trackingModeOfDraft = (item: PlanExerciseDraft) =>
  trackingModeOf(item.sets, item.exercise, item.trackingMode);

/** Tracks an exercise another way, with sets that fit it. */
export function switchTrackingMode(item: PlanExerciseDraft, mode: TrackingMode): PlanExerciseDraft {
  if (mode === trackingModeOfDraft(item)) return item;
  const sets = item.sets.map((set): PlanSetDraft => {
    if (mode === "duration") {
      return {
        ...set,
        setType: "working",
        repMin: 0,
        repMax: 0,
        targetLoadKg: null,
        targetRir: null,
        targetDurationSeconds:
          set.targetDurationSeconds ??
          defaultPrescription(item.exercise).targetDurationSeconds ??
          30,
      };
    }
    const [min, max] = mode === "reps" ? [10, 12] : [8, 10];
    return {
      ...set,
      ...normalizeRepRange(set.repMin > 0 ? set.repMin : min, set.repMax > 0 ? set.repMax : max),
      ...(mode === "reps" && { targetLoadKg: null, targetRir: null }),
      targetDurationSeconds: null,
    };
  });
  return { ...item, trackingMode: mode, sets };
}

/** A copy of the last set, for its end. */
export function nextSameSet(item: PlanExerciseDraft): PlanSetDraft {
  const mode = trackingModeOfDraft(item);
  const base = item.sets.at(-1);
  const preset = defaultPrescription(item.exercise);
  if (mode === "duration") {
    return {
      id: uuidv7(),
      setType: "working",
      repMin: 0,
      repMax: 0,
      targetLoadKg: null,
      targetRir: null,
      targetDurationSeconds: base?.targetDurationSeconds ?? preset.targetDurationSeconds ?? 30,
    };
  }
  return {
    id: uuidv7(),
    setType: base?.setType ?? preset.setType,
    repMin: base?.repMin && base.repMin > 0 ? base.repMin : 8,
    repMax: base?.repMax && base.repMax > 0 ? base.repMax : 12,
    targetLoadKg: mode === "reps_load" ? (base?.targetLoadKg ?? null) : null,
    targetRir: mode === "reps_load" ? (base?.targetRir ?? null) : null,
    targetDurationSeconds: null,
  };
}

/** A warm-up set, and the exercise's sets with it: after any other warm-ups, before the rest. */
export function withWarmup(item: PlanExerciseDraft): { set: PlanSetDraft; sets: PlanSetDraft[] } {
  const reps = item.sets.find((s) => s.setType === "working")?.repMax ?? 10;
  const set: PlanSetDraft = {
    id: uuidv7(),
    setType: "warmup",
    repMin: reps,
    repMax: reps,
    targetLoadKg: null,
    targetRir: null,
    targetDurationSeconds: null,
  };
  const at = item.sets.findIndex((s) => s.setType !== "warmup");
  const index = at === -1 ? item.sets.length : at;
  return { set, sets: [...item.sets.slice(0, index), set, ...item.sets.slice(index)] };
}

/** A drop set to follow the last working set. */
export function nextDropSet(item: PlanExerciseDraft): PlanSetDraft {
  const last = item.sets.filter((s) => s.setType === "working").at(-1);
  const reps = last?.repMax ?? 12;
  return {
    id: uuidv7(),
    setType: "drop",
    repMin: reps,
    repMax: reps + 4,
    targetLoadKg: null,
    targetRir: last?.targetRir ?? null,
    targetDurationSeconds: null,
  };
}

/** Changes the working sets, or every set when there are none. */
export function patchWorkingSets(
  item: PlanExerciseDraft,
  patch: Partial<PlanSetDraft>,
): PlanExerciseDraft {
  const any = item.sets.some((s) => s.setType === "working");
  return {
    ...item,
    sets: item.sets.map((s) => (!any || s.setType === "working" ? { ...s, ...patch } : s)),
  };
}

// The one-tap choices the editors offer.
export const REP_PRESETS = [
  [3, 5],
  [6, 8],
  [8, 10],
  [10, 12],
  [12, 15],
  [15, 20],
] as const;
export const RIR_PRESETS = [0, 1, 2, 3, 4] as const;
export const REST_PRESETS = [30, 60, 90, 120, 180] as const;
const SHORT_DURATION_PRESETS = [20, 30, 45, 60, 90, 120] as const;
// Machine cardio: short intervals (sprints) and steady blocks.
const CARDIO_DURATION_PRESETS = [20, 30, 60, 300, 600, 900, 1200, 1800, 2700] as const;

export const durationPresetsFor = ({ category, equipment }: ExerciseOption): readonly number[] =>
  category === "cardio" && equipment !== "bodyweight"
    ? CARDIO_DURATION_PRESETS
    : SHORT_DURATION_PRESETS;

const every = (sets: readonly PlanSetDraft[], test: (set: PlanSetDraft) => boolean) =>
  sets.length > 0 && sets.every(test);

/** The preset each set matches, by kind; undefined when they differ or match none. */
export function presetsShown(item: PlanExerciseDraft) {
  const working = item.sets.filter((s) => s.setType === "working");
  const repSets = working.length > 0 ? working : item.sets;
  return {
    reps: REP_PRESETS.find(([lo, hi]) => every(repSets, (s) => s.repMin === lo && s.repMax === hi)),
    rir: RIR_PRESETS.find((n) => every(working, (s) => s.targetRir === n)),
    duration: durationPresetsFor(item.exercise).find((seconds) =>
      every(item.sets, (s) => s.targetDurationSeconds === seconds),
    ),
  };
}

const REPS_MAX = 500;

/** "8", "8-10" or "8–10" as a rep range, or null when it isn't one. */
export function parseRepRange(text: string): { repMin: number; repMax: number } | null {
  const match = /^\s*(\d{1,3})\s*(?:[-–—]\s*(\d{1,3}))?\s*$/.exec(text);
  if (!match) return null;
  const min = Math.min(REPS_MAX, Number(match[1]));
  const max = match[2] === undefined ? min : Math.min(REPS_MAX, Number(match[2]));
  return normalizeRepRange(Math.min(min, max), Math.max(min, max));
}

/** Text typed as a rep range so far: null while it isn't one yet, as "10-1" on the way to "10-12". */
export function typedRepRange(text: string): { repMin: number; repMax: number } | null {
  const [first, second] = text.match(/\d+/g) ?? [];
  if (second !== undefined && Number(second) < Number(first)) return null;
  return parseRepRange(text);
}
