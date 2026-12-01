import type { ExerciseOption } from "@/lib/plan-types";

/** An exercise on the Exercises page; `isCustom` when it is the coach's own (PRD §7.1). */
export interface LibraryExercise extends ExerciseOption {
  isCustom: boolean;
}
