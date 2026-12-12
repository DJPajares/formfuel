-- Low-effort food logging (PRD §12.3): a tracking level and meal picks per coach and client, and
-- a daily check-in for clients who don't log food.
CREATE TYPE "formfuel"."NutritionLevel" AS ENUM ('check_in', 'portions', 'calories_protein', 'full');

CREATE TYPE "formfuel"."CheckInResult" AS ENUM ('under', 'on_plan', 'over');

CREATE TABLE "formfuel"."NutritionSettings" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "level" "formfuel"."NutritionLevel" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "NutritionSettings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "NutritionSettings_clientId_coachId_key" ON "formfuel"."NutritionSettings"("clientId", "coachId");
CREATE INDEX "NutritionSettings_coachId_idx" ON "formfuel"."NutritionSettings"("coachId");

CREATE TABLE "formfuel"."MealPick" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kcal" INTEGER NOT NULL,
    "proteinG" DECIMAL(6,1) NOT NULL,
    "carbsG" DECIMAL(6,1) NOT NULL,
    "fatG" DECIMAL(6,1) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MealPick_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MealPick_clientId_coachId_idx" ON "formfuel"."MealPick"("clientId", "coachId");
CREATE INDEX "MealPick_coachId_idx" ON "formfuel"."MealPick"("coachId");

CREATE TABLE "formfuel"."NutritionCheckIn" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "localDate" DATE NOT NULL,
    "result" "formfuel"."CheckInResult",
    "proteinHit" BOOLEAN,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "NutritionCheckIn_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "NutritionCheckIn_clientId_localDate_idx" ON "formfuel"."NutritionCheckIn"("clientId", "localDate");

ALTER TABLE "formfuel"."NutritionSettings"
  ADD CONSTRAINT "NutritionSettings_clientId_fkey" FOREIGN KEY ("clientId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "formfuel"."NutritionSettings"
  ADD CONSTRAINT "NutritionSettings_coachId_fkey" FOREIGN KEY ("coachId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "formfuel"."MealPick"
  ADD CONSTRAINT "MealPick_clientId_fkey" FOREIGN KEY ("clientId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "formfuel"."MealPick"
  ADD CONSTRAINT "MealPick_coachId_fkey" FOREIGN KEY ("coachId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "formfuel"."NutritionCheckIn"
  ADD CONSTRAINT "NutritionCheckIn_clientId_fkey" FOREIGN KEY ("clientId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Product data is read and written only through the API (PRD §3.6).
ALTER TABLE "formfuel"."NutritionSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "formfuel"."MealPick" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "formfuel"."NutritionCheckIn" ENABLE ROW LEVEL SECURITY;
