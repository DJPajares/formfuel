-- Remember the date a scheduled workout was placed on before a started session moved it,
-- so cancelling that session restores its original scheduled date.
ALTER TABLE "formfuel"."ScheduledWorkout"
  ADD COLUMN "originalLocalDate" DATE;
