-- Workout sections: the coach's Warm-up / Main / Cool-down for each planned exercise.
-- Null keeps the section worked out from the exercise's category and place.
ALTER TABLE "formfuel"."PlanExercise"
  ADD COLUMN "section" TEXT,
  ADD CONSTRAINT "PlanExercise_section_valid"
    CHECK ("section" IS NULL OR "section" IN ('warmup', 'main', 'cooldown'));
