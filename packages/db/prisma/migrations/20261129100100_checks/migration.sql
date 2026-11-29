-- Value checks Prisma can't express in the schema. Prisma leaves CHECK constraints alone in
-- later migrations.

ALTER TABLE "PlanSet"
  ADD CONSTRAINT "PlanSet_rep_range" CHECK ("repMin" >= 0 AND "repMax" >= "repMin"),
  ADD CONSTRAINT "PlanSet_target_load" CHECK ("targetLoadKg" IS NULL OR "targetLoadKg" >= 0),
  ADD CONSTRAINT "PlanSet_target_rir" CHECK ("targetRir" IS NULL OR "targetRir" >= 0);

ALTER TABLE "PlanExercise"
  ADD CONSTRAINT "PlanExercise_rest" CHECK ("restSeconds" >= 0);

ALTER TABLE "Plan"
  ADD CONSTRAINT "Plan_weekly_target" CHECK ("weeklyTarget" IS NULL OR "weeklyTarget" BETWEEN 1 AND 7);

ALTER TABLE "LoggedSet"
  ADD CONSTRAINT "LoggedSet_reps" CHECK ("reps" >= 0),
  ADD CONSTRAINT "LoggedSet_load" CHECK ("loadKg" >= 0);

ALTER TABLE "WorkoutSession"
  ADD CONSTRAINT "WorkoutSession_readiness_energy" CHECK ("readinessEnergy" IS NULL OR "readinessEnergy" BETWEEN 1 AND 5),
  ADD CONSTRAINT "WorkoutSession_readiness_soreness" CHECK ("readinessSoreness" IS NULL OR "readinessSoreness" BETWEEN 1 AND 5);

ALTER TABLE "Assignment"
  ADD CONSTRAINT "Assignment_dates" CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");
