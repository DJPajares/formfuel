import type { PlanDraft } from "@formfuel/shared";
import { createContext, use } from "react";
import type { SaveState } from "../../lib/autosave";
import type { Library } from "../../lib/exercises";
import type { Notice } from "../notice-bar";

/** The plan being edited, shared by its page and its workouts' pages. */
export type PlanEditing = {
  draft: PlanDraft;
  library: Library;
  state: SaveState;
  /** Goes up when a newer copy from the server took the draft's place. */
  version: number;
  change: (updater: (draft: PlanDraft) => PlanDraft) => void;
  /** Saves now. Resolves true once the server has it all. */
  save: () => Promise<boolean>;
  /** Leaves without what isn't saved yet. */
  abandon: (leave: () => void) => void;
  /** Said on the plan's page. */
  notice: Notice | null;
  say: (notice: Notice | null) => void;
};

export const PlanContext = createContext<PlanEditing | null>(null);

export function usePlanEditing(): PlanEditing {
  const plan = use(PlanContext);
  if (!plan) throw new Error("usePlanEditing needs an open plan");
  return plan;
}
