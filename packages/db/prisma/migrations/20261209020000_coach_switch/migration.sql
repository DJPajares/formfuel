-- A client can have several active coaches and trains with one of them at a time (or with
-- themselves in solo mode). Coaches aren't told which one the client picked.

-- One active link per coach and client, instead of one active coach per client.
DROP INDEX "formfuel"."CoachClient_one_active_coach_per_client";
CREATE UNIQUE INDEX "CoachClient_one_active_link" ON "formfuel"."CoachClient"("coachId", "clientId") WHERE (status = 'active');

-- Whose plan the client trains with. Null: their oldest active coach, else solo.
ALTER TABLE "formfuel"."User" ADD COLUMN "trainingWithId" UUID;
ALTER TABLE "formfuel"."User" ADD CONSTRAINT "User_trainingWithId_fkey" FOREIGN KEY ("trainingWithId") REFERENCES "formfuel"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Each assignment belongs to its plan's owner, so every coach keeps their own active calendar.
ALTER TABLE "formfuel"."Assignment" ADD COLUMN "coachId" UUID;
UPDATE "formfuel"."Assignment" AS a SET "coachId" = p."ownerId" FROM "formfuel"."Plan" AS p WHERE p."id" = a."planId";
ALTER TABLE "formfuel"."Assignment" ALTER COLUMN "coachId" SET NOT NULL;
ALTER TABLE "formfuel"."Assignment" ADD CONSTRAINT "Assignment_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
DROP INDEX "formfuel"."Assignment_one_active_per_client";
CREATE UNIQUE INDEX "Assignment_one_active_per_coach" ON "formfuel"."Assignment"("clientId", "coachId") WHERE ("endedAt" IS NULL AND NOT "queued");
