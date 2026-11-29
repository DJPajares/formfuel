-- Dates are the client's own calendar dates, recorded by their device (PRD §8), so FormFuel
-- stores no time zone. A workout session keeps the local date it started on.

ALTER TABLE "formfuel"."User" DROP COLUMN "timezone";

-- No sessions exist yet (live logging ships in #18), so the column can be NOT NULL directly.
ALTER TABLE "formfuel"."WorkoutSession" ADD COLUMN "localDate" DATE NOT NULL;

CREATE INDEX "WorkoutSession_clientId_localDate_idx" ON "formfuel"."WorkoutSession"("clientId", "localDate");
