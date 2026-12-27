-- The plan a coach is on (PRD §14.3), which sets how many clients they can invite. Everyone starts
-- on free. Expand only.
CREATE TYPE "formfuel"."CoachPlan" AS ENUM ('free', 'pro', 'plus');

ALTER TABLE "formfuel"."User" ADD COLUMN "coachPlan" "formfuel"."CoachPlan" NOT NULL DEFAULT 'free';
