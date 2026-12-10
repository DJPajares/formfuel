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
CREATE INDEX "Assignment_coachId_idx" ON "formfuel"."Assignment"("coachId");
CREATE INDEX "User_trainingWithId_idx" ON "formfuel"."User"("trainingWithId");

-- Keep each client on the plan they follow today: the one active assignment the old index
-- allowed (a coach's, or their own in solo mode). Without one, they fall back to their oldest
-- coach, else solo.
UPDATE "formfuel"."User" AS u SET "trainingWithId" = a."coachId"
FROM "formfuel"."Assignment" AS a
WHERE a."clientId" = u."id" AND a."endedAt" IS NULL AND NOT a."queued";

-- Weekly targets: each coach keeps their own history for the client. A past change belongs to
-- the plan the client followed then; failing that, their oldest active coach, else themselves.
ALTER TABLE "formfuel"."WeeklyTargetChange" ADD COLUMN "coachId" UUID;
UPDATE "formfuel"."WeeklyTargetChange" AS w SET "coachId" = COALESCE(
  (SELECT a."coachId" FROM "formfuel"."Assignment" AS a
    WHERE a."clientId" = w."clientId" AND NOT a."queued"
      AND COALESCE(a."startsOn", a."startedAt"::date) <= w."effectiveFrom"
    ORDER BY COALESCE(a."startsOn", a."startedAt"::date) DESC, a."startedAt" DESC LIMIT 1),
  (SELECT c."coachId" FROM "formfuel"."CoachClient" AS c
    WHERE c."clientId" = w."clientId" AND c."status" = 'active'
    ORDER BY c."createdAt" LIMIT 1),
  w."clientId");
ALTER TABLE "formfuel"."WeeklyTargetChange" ALTER COLUMN "coachId" SET NOT NULL;
ALTER TABLE "formfuel"."WeeklyTargetChange" ADD CONSTRAINT "WeeklyTargetChange_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
DROP INDEX "formfuel"."WeeklyTargetChange_clientId_effectiveFrom_key";
CREATE UNIQUE INDEX "WeeklyTargetChange_clientId_coachId_effectiveFrom_key" ON "formfuel"."WeeklyTargetChange"("clientId", "coachId", "effectiveFrom");
CREATE INDEX "WeeklyTargetChange_coachId_idx" ON "formfuel"."WeeklyTargetChange"("coachId");

-- Nutrition targets: each coach keeps their own for the client, so another coach's never show.
-- Existing ones belong to whoever set them, else the client's oldest active coach, else the client.
ALTER TABLE "formfuel"."NutritionTarget" ADD COLUMN "coachId" UUID;
UPDATE "formfuel"."NutritionTarget" AS n SET "coachId" = COALESCE(
  n."setById",
  (SELECT c."coachId" FROM "formfuel"."CoachClient" AS c
    WHERE c."clientId" = n."clientId" AND c."status" = 'active'
    ORDER BY c."createdAt" LIMIT 1),
  n."clientId");
ALTER TABLE "formfuel"."NutritionTarget" ALTER COLUMN "coachId" SET NOT NULL;
ALTER TABLE "formfuel"."NutritionTarget" ADD CONSTRAINT "NutritionTarget_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
DROP INDEX "formfuel"."NutritionTarget_clientId_dayType_effectiveFrom_key";
CREATE UNIQUE INDEX "NutritionTarget_clientId_coachId_dayType_effectiveFrom_key" ON "formfuel"."NutritionTarget"("clientId", "coachId", "dayType", "effectiveFrom");
CREATE INDEX "NutritionTarget_coachId_idx" ON "formfuel"."NutritionTarget"("coachId");
