-- Exercise availability by gym (2026-12-12): a person names their gyms once, and each exercise
-- records which of them have it, instead of a free-text "Available at".
CREATE TABLE "formfuel"."Gym" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Gym_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Gym_name_length" CHECK (char_length("name") BETWEEN 1 AND 60)
);

CREATE INDEX "Gym_userId_idx" ON "formfuel"."Gym"("userId");

ALTER TABLE "formfuel"."Gym"
  ADD CONSTRAINT "Gym_userId_fkey" FOREIGN KEY ("userId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Product data is read and written only through the API (PRD §3.6).
ALTER TABLE "formfuel"."Gym" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "formfuel"."ExerciseAvailability"
  ADD COLUMN "gymIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  ADD COLUMN "notGymIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];

-- Each distinct text a client saved becomes one of their gyms (they can rename or remove it),
-- and the exercises that had that text are marked available there.
INSERT INTO "formfuel"."Gym" ("id", "userId", "name", "updatedAt")
SELECT gen_random_uuid(), t."clientId", t."name", CURRENT_TIMESTAMP
FROM (
  SELECT DISTINCT "clientId", left(btrim("text"), 60) AS "name"
  FROM "formfuel"."ExerciseAvailability"
  WHERE btrim("text") <> ''
) t;

UPDATE "formfuel"."ExerciseAvailability" a
SET "gymIds" = ARRAY[g."id"]
FROM "formfuel"."Gym" g
WHERE g."userId" = a."clientId" AND g."name" = left(btrim(a."text"), 60);

ALTER TABLE "formfuel"."ExerciseAvailability" DROP CONSTRAINT "ExerciseAvailability_text_length";
ALTER TABLE "formfuel"."ExerciseAvailability" DROP COLUMN "text";
