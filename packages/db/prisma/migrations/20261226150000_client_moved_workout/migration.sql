-- A client moves their own workout to another day (PRD §8.3): when they last did, and the date it was
-- planned on before. The coach's inbox and calendar show it. Expand only: null means not moved.
ALTER TABLE "formfuel"."ScheduledWorkout"
  ADD COLUMN "clientMovedAt" TIMESTAMPTZ(3),
  ADD COLUMN "clientMovedFrom" DATE;
