-- The weekly target history behind the weekly digest (PRD §18): a past week keeps the target it had.
CREATE TABLE "formfuel"."WeeklyTargetChange" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "weeklyTarget" SMALLINT,
    "effectiveFrom" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeeklyTargetChange_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WeeklyTargetChange_clientId_effectiveFrom_key" ON "formfuel"."WeeklyTargetChange"("clientId", "effectiveFrom");

ALTER TABLE "formfuel"."WeeklyTargetChange" ADD CONSTRAINT "WeeklyTargetChange_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Like every FormFuel table: no access for Supabase's client roles (see 20261129100200_enable_rls).
ALTER TABLE "formfuel"."WeeklyTargetChange" ENABLE ROW LEVEL SECURITY;

-- Backfill from assignment history: each assignment's plan target from the day it started (the
-- plan's current target, the best that is known), and null from the day one ended without being
-- replaced at that moment (reassigning ends the old one at the new one's start). On a day with
-- several changes, the last one wins. Dates are UTC, the best known for past rows; assignments of
-- deleted plans were deleted with them, so those periods have no target.
INSERT INTO "formfuel"."WeeklyTargetChange" ("id", "clientId", "weeklyTarget", "effectiveFrom")
SELECT gen_random_uuid(), * FROM (
SELECT DISTINCT ON ("clientId", "day") "clientId", "weeklyTarget", "day"
FROM (
    SELECT a."clientId", p."weeklyTarget", (a."startedAt" AT TIME ZONE 'UTC')::date AS "day", a."startedAt" AS "at"
    FROM "formfuel"."Assignment" a
    JOIN "formfuel"."Plan" p ON p."id" = a."planId"
    UNION ALL
    SELECT a."clientId", NULL, (a."endedAt" AT TIME ZONE 'UTC')::date, a."endedAt"
    FROM "formfuel"."Assignment" a
    WHERE a."endedAt" IS NOT NULL
      AND NOT EXISTS (
          SELECT 1 FROM "formfuel"."Assignment" b
          WHERE b."clientId" = a."clientId" AND b."startedAt" = a."endedAt"
      )
) changes
ORDER BY "clientId", "day", "at" DESC
) latest;
