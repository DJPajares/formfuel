-- Calendar scheduling (PRD §8.3): an assignment is scheduled by rotation (the default, so existing
-- rows keep today's behavior) or on calendar dates, as scheduled workouts.
CREATE TYPE "formfuel"."ScheduleMode" AS ENUM ('rotation', 'calendar');

ALTER TABLE "formfuel"."Assignment" ADD COLUMN "scheduleMode" "formfuel"."ScheduleMode" NOT NULL DEFAULT 'rotation';

ALTER TABLE "formfuel"."WorkoutSession" ADD COLUMN "scheduledWorkoutId" UUID;

CREATE TABLE "formfuel"."ScheduledWorkout" (
    "id" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "planDayId" UUID,
    "dayTitle" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduledWorkout_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ScheduledWorkout_assignmentId_localDate_idx" ON "formfuel"."ScheduledWorkout"("assignmentId", "localDate");

CREATE INDEX "ScheduledWorkout_planDayId_idx" ON "formfuel"."ScheduledWorkout"("planDayId");

CREATE INDEX "WorkoutSession_scheduledWorkoutId_idx" ON "formfuel"."WorkoutSession"("scheduledWorkoutId");

ALTER TABLE "formfuel"."ScheduledWorkout" ADD CONSTRAINT "ScheduledWorkout_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "formfuel"."Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A deleted plan day leaves its past scheduled workouts as history, with the copied title.
ALTER TABLE "formfuel"."ScheduledWorkout" ADD CONSTRAINT "ScheduledWorkout_planDayId_fkey" FOREIGN KEY ("planDayId") REFERENCES "formfuel"."PlanDay"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Removing a scheduled workout never changes logged sessions: they keep their data, not the link.
ALTER TABLE "formfuel"."WorkoutSession" ADD CONSTRAINT "WorkoutSession_scheduledWorkoutId_fkey" FOREIGN KEY ("scheduledWorkoutId") REFERENCES "formfuel"."ScheduledWorkout"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Like every FormFuel table: no access for Supabase's client roles (see 20261129100200_enable_rls).
ALTER TABLE "formfuel"."ScheduledWorkout" ENABLE ROW LEVEL SECURITY;
