-- A coach's Profile: what people they invite and their clients see about them.
CREATE TYPE "formfuel"."CoachingFormat" AS ENUM ('online', 'in_person', 'both');

CREATE TABLE "formfuel"."CoachProfile" (
    "userId" UUID NOT NULL,
    "headline" TEXT,
    "bio" TEXT,
    "location" TEXT,
    "format" "formfuel"."CoachingFormat",
    "specialties" TEXT[],
    "experienceYears" SMALLINT,
    "checkIns" TEXT,
    "languages" TEXT,
    "certifications" TEXT,
    "takingClients" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CoachProfile_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "CoachProfile_experience" CHECK ("experienceYears" IS NULL OR "experienceYears" BETWEEN 0 AND 60)
);

ALTER TABLE "formfuel"."CoachProfile"
  ADD CONSTRAINT "CoachProfile_userId_fkey" FOREIGN KEY ("userId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Product data is read and written only through the API (PRD §3.6).
ALTER TABLE "formfuel"."CoachProfile" ENABLE ROW LEVEL SECURITY;
