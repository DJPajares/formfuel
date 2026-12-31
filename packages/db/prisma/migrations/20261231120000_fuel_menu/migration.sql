-- Modular Fuel Menu (PRD §12.4): collaborative coach + client meal options organized by slot and
-- day type, synced offline with client-generated UUIDv7 ids and last-write-wins.
CREATE TYPE "formfuel"."MealSlot" AS ENUM (
    'breakfast',
    'lunch',
    'dinner',
    'snack',
    'pre_workout',
    'post_workout'
);

CREATE TYPE "formfuel"."MealDayType" AS ENUM ('any', 'training', 'rest');

CREATE TYPE "formfuel"."MealAddedBy" AS ENUM ('coach', 'client');

CREATE TABLE "formfuel"."FuelMenuItem" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "slot" "formfuel"."MealSlot" NOT NULL,
    "dayType" "formfuel"."MealDayType" NOT NULL DEFAULT 'any',
    "addedBy" "formfuel"."MealAddedBy" NOT NULL DEFAULT 'client',
    "name" TEXT NOT NULL,
    "kcal" INTEGER NOT NULL,
    "proteinG" DECIMAL(6,1) NOT NULL,
    "carbsG" DECIMAL(6,1) NOT NULL,
    "fatG" DECIMAL(6,1) NOT NULL,
    "prepNote" TEXT,
    "recipeUrl" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "FuelMenuItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FuelMenuItem_clientId_coachId_idx" ON "formfuel"."FuelMenuItem"("clientId", "coachId");
CREATE INDEX "FuelMenuItem_coachId_idx" ON "formfuel"."FuelMenuItem"("coachId");

ALTER TABLE "formfuel"."FuelMenuItem"
  ADD CONSTRAINT "FuelMenuItem_clientId_fkey" FOREIGN KEY ("clientId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "formfuel"."FuelMenuItem"
  ADD CONSTRAINT "FuelMenuItem_coachId_fkey" FOREIGN KEY ("coachId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Carry forward any existing coach MealPicks into the client's Fuel Menu without deleting MealPick.
INSERT INTO "formfuel"."FuelMenuItem" (
    "id",
    "clientId",
    "coachId",
    "slot",
    "dayType",
    "addedBy",
    "name",
    "kcal",
    "proteinG",
    "carbsG",
    "fatG",
    "position",
    "createdAt",
    "updatedAt"
)
SELECT
    "id",
    "clientId",
    "coachId",
    'lunch'::"formfuel"."MealSlot",
    'any'::"formfuel"."MealDayType",
    'coach'::"formfuel"."MealAddedBy",
    "name",
    "kcal",
    "proteinG",
    "carbsG",
    "fatG",
    0,
    "createdAt",
    "createdAt"
FROM "formfuel"."MealPick"
ON CONFLICT ("id") DO NOTHING;

-- Product data is read and written only through the API (PRD §3.6).
ALTER TABLE "formfuel"."FuelMenuItem" ENABLE ROW LEVEL SECURITY;
