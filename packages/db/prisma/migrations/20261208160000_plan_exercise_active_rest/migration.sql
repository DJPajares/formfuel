-- Active rest: the rest between an exercise's sets is spent moving at an easy pace (intervals).
ALTER TABLE "formfuel"."PlanExercise" ADD COLUMN "activeRest" BOOLEAN NOT NULL DEFAULT false;
