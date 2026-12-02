-- Programs of blocks (PRD §8.5). Existing rows keep today's behavior: plans are strict, an
-- assignment is the client's current block with no length (it runs on), and nothing is queued.
CREATE TYPE "formfuel"."PlanFrequency" AS ENUM ('strict', 'flexible');

ALTER TABLE "formfuel"."User" ADD COLUMN "trainingDaysPerWeek" SMALLINT;

ALTER TABLE "formfuel"."Plan"
  ADD COLUMN "frequency" "formfuel"."PlanFrequency" NOT NULL DEFAULT 'strict',
  ADD COLUMN "weeklyTargetMax" SMALLINT,
  ADD COLUMN "suggestedWeekdays" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[],
  ADD COLUMN "forClientId" UUID,
  ADD COLUMN "sourcePlanId" UUID;

ALTER TABLE "formfuel"."Assignment"
  ADD COLUMN "queued" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "position" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "startsOn" DATE,
  ADD COLUMN "endedOn" DATE,
  ADD COLUMN "lengthWeeks" SMALLINT,
  ADD COLUMN "lengthSessions" SMALLINT,
  ADD COLUMN "weekdays" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[];

CREATE INDEX "Plan_sourcePlanId_idx" ON "formfuel"."Plan"("sourcePlanId");

-- A client's copy goes with the client's account; a deleted source leaves its copies alone.
ALTER TABLE "formfuel"."Plan" ADD CONSTRAINT "Plan_forClientId_fkey" FOREIGN KEY ("forClientId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "formfuel"."Plan" ADD CONSTRAINT "Plan_sourcePlanId_fkey" FOREIGN KEY ("sourcePlanId") REFERENCES "formfuel"."Plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Queued blocks also have no end, so only the current block is unique per client.
DROP INDEX "formfuel"."Assignment_one_active_per_client";
CREATE UNIQUE INDEX "Assignment_one_active_per_client" ON "formfuel"."Assignment"("clientId") WHERE ("endedAt" IS NULL AND NOT "queued");

-- Existing assignments become blocks with no length. Their dates come from their timestamps on the
-- first users' calendars (UTC+8, Singapore and the Philippines), since no time zone is stored.
UPDATE "formfuel"."Assignment"
  SET "startsOn" = ("startedAt" AT TIME ZONE 'Asia/Singapore')::date
  WHERE "startsOn" IS NULL;
UPDATE "formfuel"."Assignment"
  SET "endedOn" = GREATEST("startsOn", ("endedAt" AT TIME ZONE 'Asia/Singapore')::date - 1)
  WHERE "endedAt" IS NOT NULL AND "endedOn" IS NULL;
