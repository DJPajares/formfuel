-- Exercise availability by gym (2026-12-12): a person names their gyms once, and each exercise
-- records which of them have it, instead of a free-text "Available at".
--
-- Expand only: "text" stays (with a default, so new rows insert without it) so the API running
-- before this release keeps working against this schema. A later migration drops it.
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
  ADD COLUMN "notGymIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  ALTER COLUMN "text" SET DEFAULT '';

-- Each distinct text a client saved becomes one of their gyms (they can rename or remove it),
-- named as the API names gyms: one line, at most 60 characters, one gym per name in any letter
-- case, at most 12 per client (the most used first). Its exercises are marked available there.
INSERT INTO "formfuel"."Gym" ("id", "userId", "name", "updatedAt")
WITH "gym_names" AS (
  SELECT "clientId", btrim(left(regexp_replace(btrim("text"), '\s+', ' ', 'g'), 60)) AS "name"
  FROM "formfuel"."ExerciseAvailability"
  WHERE btrim("text") <> ''
), "distinct_names" AS (
  SELECT DISTINCT ON ("clientId", lower("name")) "clientId", "name",
         count(*) OVER (PARTITION BY "clientId", lower("name")) AS "uses"
  FROM "gym_names"
  ORDER BY "clientId", lower("name"), "name"
), "ranked" AS (
  SELECT "clientId", "name",
         row_number() OVER (PARTITION BY "clientId" ORDER BY "uses" DESC, "name") AS "rank"
  FROM "distinct_names"
)
SELECT gen_random_uuid(), "clientId", "name", CURRENT_TIMESTAMP
FROM "ranked"
WHERE "rank" <= 12;

UPDATE "formfuel"."ExerciseAvailability" a
SET "gymIds" = ARRAY[g."id"]
FROM "formfuel"."Gym" g
WHERE g."userId" = a."clientId"
  AND btrim(a."text") <> ''
  AND lower(g."name") = lower(btrim(left(regexp_replace(btrim(a."text"), '\s+', ' ', 'g'), 60)));
