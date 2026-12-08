-- A client's "Available at" per exercise: where they can do it (gyms, branches, places).
CREATE TABLE "formfuel"."ExerciseAvailability" (
    "clientId" UUID NOT NULL,
    "exerciseId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ExerciseAvailability_pkey" PRIMARY KEY ("clientId", "exerciseId"),
    CONSTRAINT "ExerciseAvailability_text_length" CHECK (char_length("text") <= 300)
);

CREATE INDEX "ExerciseAvailability_exerciseId_idx" ON "formfuel"."ExerciseAvailability"("exerciseId");

ALTER TABLE "formfuel"."ExerciseAvailability"
  ADD CONSTRAINT "ExerciseAvailability_clientId_fkey" FOREIGN KEY ("clientId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "formfuel"."ExerciseAvailability"
  ADD CONSTRAINT "ExerciseAvailability_exerciseId_fkey" FOREIGN KEY ("exerciseId")
  REFERENCES "formfuel"."Exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Product data is read and written only through the API (PRD §3.6).
ALTER TABLE "formfuel"."ExerciseAvailability" ENABLE ROW LEVEL SECURITY;
