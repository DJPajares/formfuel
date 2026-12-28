import { syncUser } from "@/lib/offline/sync";
import type { PlanDraft } from "@formfuel/shared";

export interface PlanSummary {
  id: string;
  title: string;
  description: string | null;
  weeklyTarget: number | null;
  isTemplate: boolean;
  dayCount: number;
  /** The plan's workouts, for the plan card's day strip. */
  days: { title: string; exerciseCount: number; estimatedMinutes: number }[];
  supersetCount: number;
  /** Who trains on it now: the coach's active clients, or the coach in solo mode. */
  assignees: { id: string; displayName: string; isSelf: boolean }[];
  updatedAt: string;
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
