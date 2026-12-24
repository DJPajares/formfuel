import { type ExerciseOption } from "@formfuel/shared";

/** An exercise on the Exercises page; `isCustom` when it is the coach's own (PRD §7.1). */
export interface LibraryExercise extends ExerciseOption {
  isCustom: boolean;
}
