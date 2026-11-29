-- Value checks Prisma can't express in the schema. Prisma leaves CHECK constraints alone in
-- later migrations.

ALTER TABLE "formfuel"."PlanSet"
  ADD CONSTRAINT "PlanSet_rep_range" CHECK ("repMin" >= 0 AND "repMax" >= "repMin"),
  ADD CONSTRAINT "PlanSet_target_load" CHECK ("targetLoadKg" IS NULL OR "targetLoadKg" >= 0),
  ADD CONSTRAINT "PlanSet_target_rir" CHECK ("targetRir" IS NULL OR "targetRir" >= 0);

ALTER TABLE "formfuel"."PlanExercise"
  ADD CONSTRAINT "PlanExercise_rest" CHECK ("restSeconds" >= 0);

ALTER TABLE "formfuel"."Plan"
  ADD CONSTRAINT "Plan_weekly_target" CHECK ("weeklyTarget" IS NULL OR "weeklyTarget" BETWEEN 1 AND 7);

ALTER TABLE "formfuel"."LoggedSet"
  ADD CONSTRAINT "LoggedSet_reps" CHECK ("reps" >= 0),
  ADD CONSTRAINT "LoggedSet_load" CHECK ("loadKg" >= 0);

ALTER TABLE "formfuel"."WorkoutSession"
  ADD CONSTRAINT "WorkoutSession_readiness_energy" CHECK ("readinessEnergy" IS NULL OR "readinessEnergy" BETWEEN 1 AND 5),
  ADD CONSTRAINT "WorkoutSession_readiness_soreness" CHECK ("readinessSoreness" IS NULL OR "readinessSoreness" BETWEEN 1 AND 5);

ALTER TABLE "formfuel"."Assignment"
  ADD CONSTRAINT "Assignment_dates" CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");

ALTER TABLE "formfuel"."LoggedSet"
  ADD CONSTRAINT "LoggedSet_prescribed_range" CHECK ("prescribedRepMax" IS NULL OR "prescribedRepMin" IS NULL OR "prescribedRepMax" >= "prescribedRepMin");

ALTER TABLE "formfuel"."Note"
  ADD CONSTRAINT "Note_subject_position" CHECK (("subject" = 'loggedExercise') = ("subjectPosition" IS NOT NULL));

ALTER TABLE "formfuel"."NutritionTarget"
  ADD CONSTRAINT "NutritionTarget_values" CHECK ("kcal" >= 0 AND "proteinG" >= 0 AND "carbsG" >= 0 AND "fatG" >= 0);

ALTER TABLE "formfuel"."FoodEntry"
  ADD CONSTRAINT "FoodEntry_values" CHECK ("kcal" >= 0 AND "proteinG" >= 0 AND "carbsG" >= 0 AND "fatG" >= 0);

ALTER TABLE "formfuel"."FavoriteMeal"
  ADD CONSTRAINT "FavoriteMeal_values" CHECK ("kcal" >= 0 AND "proteinG" >= 0 AND "carbsG" >= 0 AND "fatG" >= 0);
