import { syncUser } from "@/lib/offline/sync";
import {
  defaultPrescription,
  DURATION_MAX_SECONDS,
  type IsoWeekday,
  normalizeRepRange,
  normalizeSupersetGroups,
  type PlanFrequency,
  sectionForCategory,
  type SetType,
  type TrackingMode,
  uuidv7,
  type WorkoutSection,
} from "@formfuel/shared";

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
  isCustom?: boolean;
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

export interface PlanSummary {
  id: string;
  title: string;
  description: string | null;
  weeklyTarget: number | null;
  isTemplate: boolean;
  dayCount: number;
  /** The rotation, for the plan card's day strip. */
  days: { title: string; exerciseCount: number; estimatedMinutes: number }[];
  supersetCount: number;
  /** Who trains on it now: the coach's active clients, or the coach in solo mode. */
  assignees: { id: string; displayName: string; isSelf: boolean }[];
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

const DRAFT_KEY_PREFIX = "formfuel:plan-draft:";
/** `ownerId` is whose draft it is, so deleting an account clears only its own (lib/sign-out.ts). */
type StoredDraft = PlanDraft & { ownerId?: string | null };

export function readLocalDraft(planId: string): PlanDraft | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_KEY_PREFIX}${planId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      (parsed as PlanDraft).id !== planId ||
      typeof (parsed as PlanDraft).title !== "string" ||
      typeof (parsed as PlanDraft).updatedAt !== "string" ||
      !Array.isArray((parsed as PlanDraft).days)
    ) {
      return null;
    }
    const { ownerId: _owner, ...draft } = parsed as StoredDraft;
    // Drafts saved on this device before supersets or timed sets existed lack those fields.
    return {
      ...draft,
      days: draft.days.map((day) => ({
        ...day,
        exercises: day.exercises.map((ex) => ({
          ...ex,
          supersetGroup: ex.supersetGroup ?? null,
          trackingMode: ex.trackingMode ?? null,
          section: ex.section ?? null,
          activeRest: ex.activeRest ?? false,
          sets: ex.sets.map((s) => ({
            ...s,
            targetDurationSeconds: s.targetDurationSeconds ?? null,
          })),
        })),
      })),
    };
  } catch {
    return null;
  }
}

export function writeLocalDraft(planId: string, draft: PlanDraft): void {
  try {
    const stored: StoredDraft = { ...draft, ownerId: syncUser() };
    localStorage.setItem(`${DRAFT_KEY_PREFIX}${planId}`, JSON.stringify(stored));
  } catch {
    // Storage may be full or blocked; server autosave still runs.
  }
}

export function clearLocalDraft(planId: string): void {
  try {
    localStorage.removeItem(`${DRAFT_KEY_PREFIX}${planId}`);
  } catch {
    // Nothing to clear.
  }
}

/** Removes the unsaved plan drafts one person left on this device. */
export function clearDraftsOf(ownerId: string): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(DRAFT_KEY_PREFIX)) continue;
      const stored = JSON.parse(localStorage.getItem(key) ?? "null") as StoredDraft | null;
      if (stored?.ownerId === ownerId) localStorage.removeItem(key);
    }
  } catch {
    // Nothing to clear.
  }
}
