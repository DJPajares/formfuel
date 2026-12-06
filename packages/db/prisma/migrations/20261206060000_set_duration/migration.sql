-- Exercise tracking modes (reps_load, reps, duration) and timed set durations.
ALTER TABLE "formfuel"."PlanExercise"
  ADD COLUMN "trackingMode" TEXT,
  ADD CONSTRAINT "PlanExercise_trackingMode_valid"
    CHECK ("trackingMode" IS NULL OR "trackingMode" IN ('reps_load', 'reps', 'duration'));

ALTER TABLE "formfuel"."PlanSet"
  ADD COLUMN "targetDurationSeconds" SMALLINT,
  ADD CONSTRAINT "PlanSet_targetDurationSeconds_positive"
    CHECK ("targetDurationSeconds" IS NULL OR "targetDurationSeconds" > 0);

ALTER TABLE "formfuel"."LoggedSet"
  ADD COLUMN "durationSeconds" SMALLINT,
  ADD COLUMN "prescribedDurationSeconds" SMALLINT,
  ADD CONSTRAINT "LoggedSet_durationSeconds_non_negative"
    CHECK ("durationSeconds" IS NULL OR "durationSeconds" >= 0),
  ADD CONSTRAINT "LoggedSet_prescribedDurationSeconds_non_negative"
    CHECK ("prescribedDurationSeconds" IS NULL OR "prescribedDurationSeconds" >= 0);
