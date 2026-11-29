-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "formfuel";

-- CreateEnum
CREATE TYPE "formfuel"."UnitPreference" AS ENUM ('kg', 'lb');

-- CreateEnum
CREATE TYPE "formfuel"."CoachClientStatus" AS ENUM ('invited', 'active', 'ended');

-- CreateEnum
CREATE TYPE "formfuel"."SetType" AS ENUM ('warmup', 'working', 'drop');

-- CreateEnum
CREATE TYPE "formfuel"."NoteSubject" AS ENUM ('planDay', 'planExercise', 'session', 'loggedExercise');

-- CreateEnum
CREATE TYPE "formfuel"."NoteKind" AS ENUM ('note', 'pain', 'substitution', 'checkIn');

-- CreateEnum
CREATE TYPE "formfuel"."DayType" AS ENUM ('training', 'rest');

-- CreateTable
CREATE TABLE "formfuel"."User" (
    "id" UUID NOT NULL,
    "displayName" TEXT NOT NULL,
    "unitPreference" "formfuel"."UnitPreference" NOT NULL DEFAULT 'kg',
    "timezone" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'en',
    "isCoach" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."CoachClient" (
    "id" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "status" "formfuel"."CoachClientStatus" NOT NULL DEFAULT 'invited',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CoachClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."Invite" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "coachId" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "acceptedByUserId" UUID,
    "acceptedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."Exercise" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "primaryMuscles" TEXT[],
    "secondaryMuscles" TEXT[],
    "equipment" TEXT NOT NULL,
    "imagePath" TEXT,
    "videoUrl" TEXT,
    "defaultCues" TEXT[],
    "ownerCoachId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Exercise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."Plan" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "weeklyTarget" SMALLINT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."PlanDay" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "muscleTagsOverride" TEXT[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PlanDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."PlanExercise" (
    "id" UUID NOT NULL,
    "planDayId" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "exerciseId" UUID NOT NULL,
    "supersetGroup" SMALLINT,
    "restSeconds" SMALLINT NOT NULL,
    "cues" TEXT[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PlanExercise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."PlanSet" (
    "id" UUID NOT NULL,
    "planExerciseId" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "setType" "formfuel"."SetType" NOT NULL DEFAULT 'working',
    "repMin" SMALLINT NOT NULL,
    "repMax" SMALLINT NOT NULL,
    "targetLoadKg" DECIMAL(7,3),
    "targetRir" SMALLINT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PlanSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."Assignment" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."WorkoutSession" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "assignmentId" UUID,
    "planDayId" UUID,
    "planDayTitle" TEXT,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "completedAt" TIMESTAMPTZ(3),
    "readinessEnergy" SMALLINT,
    "readinessSoreness" SMALLINT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "WorkoutSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."LoggedSet" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "exerciseId" UUID NOT NULL,
    "swappedFromExerciseId" UUID,
    "exercisePosition" SMALLINT NOT NULL,
    "position" SMALLINT NOT NULL,
    "setType" "formfuel"."SetType" NOT NULL,
    "reps" SMALLINT NOT NULL,
    "loadKg" DECIMAL(7,3) NOT NULL,
    "prescribedRepMin" SMALLINT,
    "prescribedRepMax" SMALLINT,
    "prescribedLoadKg" DECIMAL(7,3),
    "prescribedRir" SMALLINT,
    "completedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "LoggedSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."Note" (
    "id" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "subject" "formfuel"."NoteSubject" NOT NULL,
    "subjectId" UUID NOT NULL,
    "subjectPosition" SMALLINT,
    "kind" "formfuel"."NoteKind" NOT NULL DEFAULT 'note',
    "body" TEXT NOT NULL,
    "acknowledgedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."NutritionTarget" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "setById" UUID,
    "dayType" "formfuel"."DayType" NOT NULL,
    "kcal" INTEGER NOT NULL,
    "proteinG" DECIMAL(6,1) NOT NULL,
    "carbsG" DECIMAL(6,1) NOT NULL,
    "fatG" DECIMAL(6,1) NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NutritionTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."FoodEntry" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "localDate" DATE NOT NULL,
    "name" TEXT,
    "sourceRef" TEXT,
    "kcal" INTEGER NOT NULL,
    "proteinG" DECIMAL(6,1) NOT NULL,
    "carbsG" DECIMAL(6,1) NOT NULL,
    "fatG" DECIMAL(6,1) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "FoodEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formfuel"."FavoriteMeal" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kcal" INTEGER NOT NULL,
    "proteinG" DECIMAL(6,1) NOT NULL,
    "carbsG" DECIMAL(6,1) NOT NULL,
    "fatG" DECIMAL(6,1) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FavoriteMeal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachClient_coachId_status_idx" ON "formfuel"."CoachClient"("coachId", "status");

-- CreateIndex
CREATE INDEX "CoachClient_clientId_status_idx" ON "formfuel"."CoachClient"("clientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CoachClient_one_active_coach_per_client" ON "formfuel"."CoachClient"("clientId") WHERE (status = 'active');

-- CreateIndex
CREATE UNIQUE INDEX "Invite_tokenHash_key" ON "formfuel"."Invite"("tokenHash");

-- CreateIndex
CREATE INDEX "Invite_coachId_idx" ON "formfuel"."Invite"("coachId");

-- CreateIndex
CREATE INDEX "Exercise_ownerCoachId_idx" ON "formfuel"."Exercise"("ownerCoachId");

-- CreateIndex
CREATE INDEX "Plan_ownerId_isTemplate_idx" ON "formfuel"."Plan"("ownerId", "isTemplate");

-- CreateIndex
CREATE UNIQUE INDEX "PlanDay_planId_position_key" ON "formfuel"."PlanDay"("planId", "position");

-- CreateIndex
CREATE INDEX "PlanExercise_exerciseId_idx" ON "formfuel"."PlanExercise"("exerciseId");

-- CreateIndex
CREATE UNIQUE INDEX "PlanExercise_planDayId_position_key" ON "formfuel"."PlanExercise"("planDayId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "PlanSet_planExerciseId_position_key" ON "formfuel"."PlanSet"("planExerciseId", "position");

-- CreateIndex
CREATE INDEX "Assignment_clientId_idx" ON "formfuel"."Assignment"("clientId");

-- CreateIndex
CREATE INDEX "Assignment_planId_idx" ON "formfuel"."Assignment"("planId");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_one_active_per_client" ON "formfuel"."Assignment"("clientId") WHERE ("endedAt" IS NULL);

-- CreateIndex
CREATE INDEX "WorkoutSession_clientId_startedAt_idx" ON "formfuel"."WorkoutSession"("clientId", "startedAt");

-- CreateIndex
CREATE INDEX "WorkoutSession_assignmentId_idx" ON "formfuel"."WorkoutSession"("assignmentId");

-- CreateIndex
CREATE INDEX "WorkoutSession_planDayId_idx" ON "formfuel"."WorkoutSession"("planDayId");

-- CreateIndex
CREATE INDEX "LoggedSet_sessionId_idx" ON "formfuel"."LoggedSet"("sessionId");

-- CreateIndex
CREATE INDEX "LoggedSet_exerciseId_completedAt_idx" ON "formfuel"."LoggedSet"("exerciseId", "completedAt");

-- CreateIndex
CREATE INDEX "LoggedSet_swappedFromExerciseId_idx" ON "formfuel"."LoggedSet"("swappedFromExerciseId");

-- CreateIndex
CREATE INDEX "Note_subject_subjectId_idx" ON "formfuel"."Note"("subject", "subjectId");

-- CreateIndex
CREATE INDEX "Note_authorId_idx" ON "formfuel"."Note"("authorId");

-- CreateIndex
CREATE INDEX "NutritionTarget_setById_idx" ON "formfuel"."NutritionTarget"("setById");

-- CreateIndex
CREATE UNIQUE INDEX "NutritionTarget_clientId_dayType_effectiveFrom_key" ON "formfuel"."NutritionTarget"("clientId", "dayType", "effectiveFrom");

-- CreateIndex
CREATE INDEX "FoodEntry_clientId_localDate_idx" ON "formfuel"."FoodEntry"("clientId", "localDate");

-- CreateIndex
CREATE INDEX "FavoriteMeal_clientId_idx" ON "formfuel"."FavoriteMeal"("clientId");

-- AddForeignKey
ALTER TABLE "formfuel"."CoachClient" ADD CONSTRAINT "CoachClient_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."CoachClient" ADD CONSTRAINT "CoachClient_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."Invite" ADD CONSTRAINT "Invite_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."Invite" ADD CONSTRAINT "Invite_acceptedByUserId_fkey" FOREIGN KEY ("acceptedByUserId") REFERENCES "formfuel"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."Exercise" ADD CONSTRAINT "Exercise_ownerCoachId_fkey" FOREIGN KEY ("ownerCoachId") REFERENCES "formfuel"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."Plan" ADD CONSTRAINT "Plan_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."PlanDay" ADD CONSTRAINT "PlanDay_planId_fkey" FOREIGN KEY ("planId") REFERENCES "formfuel"."Plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."PlanExercise" ADD CONSTRAINT "PlanExercise_planDayId_fkey" FOREIGN KEY ("planDayId") REFERENCES "formfuel"."PlanDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."PlanExercise" ADD CONSTRAINT "PlanExercise_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "formfuel"."Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."PlanSet" ADD CONSTRAINT "PlanSet_planExerciseId_fkey" FOREIGN KEY ("planExerciseId") REFERENCES "formfuel"."PlanExercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."Assignment" ADD CONSTRAINT "Assignment_planId_fkey" FOREIGN KEY ("planId") REFERENCES "formfuel"."Plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."Assignment" ADD CONSTRAINT "Assignment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."WorkoutSession" ADD CONSTRAINT "WorkoutSession_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."WorkoutSession" ADD CONSTRAINT "WorkoutSession_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "formfuel"."Assignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."WorkoutSession" ADD CONSTRAINT "WorkoutSession_planDayId_fkey" FOREIGN KEY ("planDayId") REFERENCES "formfuel"."PlanDay"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."LoggedSet" ADD CONSTRAINT "LoggedSet_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "formfuel"."WorkoutSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."LoggedSet" ADD CONSTRAINT "LoggedSet_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "formfuel"."Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."LoggedSet" ADD CONSTRAINT "LoggedSet_swappedFromExerciseId_fkey" FOREIGN KEY ("swappedFromExerciseId") REFERENCES "formfuel"."Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."Note" ADD CONSTRAINT "Note_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."NutritionTarget" ADD CONSTRAINT "NutritionTarget_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."NutritionTarget" ADD CONSTRAINT "NutritionTarget_setById_fkey" FOREIGN KEY ("setById") REFERENCES "formfuel"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."FoodEntry" ADD CONSTRAINT "FoodEntry_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formfuel"."FavoriteMeal" ADD CONSTRAINT "FavoriteMeal_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

