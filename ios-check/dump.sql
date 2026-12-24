--
-- PostgreSQL database dump
--


-- Dumped from database version 16.16 (Ubuntu 16.16-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.16 (Ubuntu 16.16-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: formfuel; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA formfuel;


--
-- Name: CheckInResult; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."CheckInResult" AS ENUM (
    'under',
    'on_plan',
    'over'
);


--
-- Name: CoachClientStatus; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."CoachClientStatus" AS ENUM (
    'invited',
    'active',
    'ended'
);


--
-- Name: CoachingFormat; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."CoachingFormat" AS ENUM (
    'online',
    'in_person',
    'both'
);


--
-- Name: DayType; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."DayType" AS ENUM (
    'training',
    'rest'
);


--
-- Name: NoteKind; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."NoteKind" AS ENUM (
    'note',
    'pain',
    'substitution',
    'checkIn'
);


--
-- Name: NoteSubject; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."NoteSubject" AS ENUM (
    'planDay',
    'planExercise',
    'session',
    'loggedExercise'
);


--
-- Name: NutritionLevel; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."NutritionLevel" AS ENUM (
    'check_in',
    'portions',
    'calories_protein',
    'full'
);


--
-- Name: PlanFrequency; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."PlanFrequency" AS ENUM (
    'strict',
    'flexible'
);


--
-- Name: ScheduleMode; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."ScheduleMode" AS ENUM (
    'rotation',
    'calendar'
);


--
-- Name: SetType; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."SetType" AS ENUM (
    'warmup',
    'working',
    'drop'
);


--
-- Name: UnitPreference; Type: TYPE; Schema: formfuel; Owner: -
--

CREATE TYPE formfuel."UnitPreference" AS ENUM (
    'kg',
    'lb'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: Assignment; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."Assignment" (
    id uuid NOT NULL,
    "planId" uuid NOT NULL,
    "clientId" uuid NOT NULL,
    "startedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "endedAt" timestamp(3) with time zone,
    "scheduleMode" formfuel."ScheduleMode" DEFAULT 'rotation'::formfuel."ScheduleMode" NOT NULL,
    queued boolean DEFAULT false NOT NULL,
    "position" smallint DEFAULT 0 NOT NULL,
    "startsOn" date,
    "endedOn" date,
    "lengthWeeks" smallint,
    "lengthSessions" smallint,
    weekdays smallint[] DEFAULT ARRAY[]::smallint[],
    "coachId" uuid NOT NULL,
    CONSTRAINT "Assignment_dates" CHECK ((("endedAt" IS NULL) OR ("endedAt" >= "startedAt")))
);


--
-- Name: CoachClient; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."CoachClient" (
    id uuid NOT NULL,
    "coachId" uuid NOT NULL,
    "clientId" uuid NOT NULL,
    status formfuel."CoachClientStatus" DEFAULT 'invited'::formfuel."CoachClientStatus" NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "endedAt" timestamp(3) with time zone
);


--
-- Name: CoachProfile; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."CoachProfile" (
    "userId" uuid NOT NULL,
    headline text,
    bio text,
    location text,
    format formfuel."CoachingFormat",
    specialties text[],
    "experienceYears" smallint,
    "checkIns" text,
    languages text,
    certifications text,
    "takingClients" boolean DEFAULT true NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    CONSTRAINT "CoachProfile_experience" CHECK ((("experienceYears" IS NULL) OR (("experienceYears" >= 0) AND ("experienceYears" <= 60))))
);


--
-- Name: Exercise; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."Exercise" (
    id uuid NOT NULL,
    name text NOT NULL,
    "primaryMuscles" text[],
    "secondaryMuscles" text[],
    equipment text NOT NULL,
    "imagePath" text,
    "videoUrl" text,
    "defaultCues" text[],
    "ownerCoachId" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "animationClip" text,
    category text DEFAULT 'strength'::text NOT NULL,
    "retiredAt" timestamp(3) with time zone
);


--
-- Name: ExerciseAvailability; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."ExerciseAvailability" (
    "clientId" uuid NOT NULL,
    "exerciseId" uuid NOT NULL,
    text text DEFAULT ''::text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "gymIds" uuid[] DEFAULT ARRAY[]::uuid[] NOT NULL,
    "notGymIds" uuid[] DEFAULT ARRAY[]::uuid[] NOT NULL,
    CONSTRAINT "ExerciseAvailability_text_length" CHECK ((char_length(text) <= 300))
);


--
-- Name: FavoriteMeal; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."FavoriteMeal" (
    id uuid NOT NULL,
    "clientId" uuid NOT NULL,
    name text NOT NULL,
    kcal integer NOT NULL,
    "proteinG" numeric(6,1) NOT NULL,
    "carbsG" numeric(6,1) NOT NULL,
    "fatG" numeric(6,1) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "deletedAt" timestamp(3) with time zone,
    CONSTRAINT "FavoriteMeal_values" CHECK (((kcal >= 0) AND ("proteinG" >= (0)::numeric) AND ("carbsG" >= (0)::numeric) AND ("fatG" >= (0)::numeric)))
);


--
-- Name: FoodEntry; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."FoodEntry" (
    id uuid NOT NULL,
    "clientId" uuid NOT NULL,
    "localDate" date NOT NULL,
    name text,
    "sourceRef" text,
    kcal integer NOT NULL,
    "proteinG" numeric(6,1) NOT NULL,
    "carbsG" numeric(6,1) NOT NULL,
    "fatG" numeric(6,1) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "deletedAt" timestamp(3) with time zone,
    CONSTRAINT "FoodEntry_values" CHECK (((kcal >= 0) AND ("proteinG" >= (0)::numeric) AND ("carbsG" >= (0)::numeric) AND ("fatG" >= (0)::numeric)))
);


--
-- Name: Gym; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."Gym" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    name text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    CONSTRAINT "Gym_name_length" CHECK (((char_length(name) >= 1) AND (char_length(name) <= 60)))
);


--
-- Name: Invite; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."Invite" (
    id uuid NOT NULL,
    "tokenHash" text NOT NULL,
    "coachId" uuid NOT NULL,
    "expiresAt" timestamp(3) with time zone NOT NULL,
    "acceptedByUserId" uuid,
    "acceptedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "clientName" text
);


--
-- Name: LoggedSet; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."LoggedSet" (
    id uuid NOT NULL,
    "sessionId" uuid NOT NULL,
    "exerciseId" uuid NOT NULL,
    "swappedFromExerciseId" uuid,
    "exercisePosition" smallint NOT NULL,
    "position" smallint NOT NULL,
    "setType" formfuel."SetType" NOT NULL,
    reps smallint NOT NULL,
    "loadKg" numeric(7,3) NOT NULL,
    "prescribedRepMin" smallint,
    "prescribedRepMax" smallint,
    "prescribedLoadKg" numeric(7,3),
    "prescribedRir" smallint,
    "completedAt" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "deletedAt" timestamp(3) with time zone,
    "durationSeconds" smallint,
    "prescribedDurationSeconds" smallint,
    CONSTRAINT "LoggedSet_durationSeconds_non_negative" CHECK ((("durationSeconds" IS NULL) OR ("durationSeconds" >= 0))),
    CONSTRAINT "LoggedSet_load" CHECK (("loadKg" >= (0)::numeric)),
    CONSTRAINT "LoggedSet_prescribedDurationSeconds_non_negative" CHECK ((("prescribedDurationSeconds" IS NULL) OR ("prescribedDurationSeconds" >= 0))),
    CONSTRAINT "LoggedSet_prescribed_range" CHECK ((("prescribedRepMax" IS NULL) OR ("prescribedRepMin" IS NULL) OR ("prescribedRepMax" >= "prescribedRepMin"))),
    CONSTRAINT "LoggedSet_reps" CHECK ((reps >= 0))
);


--
-- Name: MealPick; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."MealPick" (
    id uuid NOT NULL,
    "clientId" uuid NOT NULL,
    "coachId" uuid NOT NULL,
    name text NOT NULL,
    kcal integer NOT NULL,
    "proteinG" numeric(6,1) NOT NULL,
    "carbsG" numeric(6,1) NOT NULL,
    "fatG" numeric(6,1) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: Note; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."Note" (
    id uuid NOT NULL,
    "authorId" uuid NOT NULL,
    subject formfuel."NoteSubject" NOT NULL,
    "subjectId" uuid NOT NULL,
    "subjectPosition" smallint,
    kind formfuel."NoteKind" DEFAULT 'note'::formfuel."NoteKind" NOT NULL,
    body text NOT NULL,
    "acknowledgedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "deletedAt" timestamp(3) with time zone,
    "subjectName" text,
    CONSTRAINT "Note_subject_position" CHECK (((subject = 'loggedExercise'::formfuel."NoteSubject") = ("subjectPosition" IS NOT NULL)))
);


--
-- Name: NutritionCheckIn; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."NutritionCheckIn" (
    id uuid NOT NULL,
    "clientId" uuid NOT NULL,
    "localDate" date NOT NULL,
    result formfuel."CheckInResult",
    "proteinHit" boolean,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "deletedAt" timestamp(3) with time zone
);


--
-- Name: NutritionSettings; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."NutritionSettings" (
    id uuid NOT NULL,
    "clientId" uuid NOT NULL,
    "coachId" uuid NOT NULL,
    level formfuel."NutritionLevel" NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL
);


--
-- Name: NutritionTarget; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."NutritionTarget" (
    id uuid NOT NULL,
    "clientId" uuid NOT NULL,
    "setById" uuid,
    "dayType" formfuel."DayType" NOT NULL,
    kcal integer NOT NULL,
    "proteinG" numeric(6,1) NOT NULL,
    "carbsG" numeric(6,1) NOT NULL,
    "fatG" numeric(6,1) NOT NULL,
    "effectiveFrom" date NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "coachId" uuid NOT NULL,
    CONSTRAINT "NutritionTarget_values" CHECK (((kcal >= 0) AND ("proteinG" >= (0)::numeric) AND ("carbsG" >= (0)::numeric) AND ("fatG" >= (0)::numeric)))
);


--
-- Name: Plan; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."Plan" (
    id uuid NOT NULL,
    "ownerId" uuid NOT NULL,
    title text NOT NULL,
    description text,
    "isTemplate" boolean DEFAULT false NOT NULL,
    "weeklyTarget" smallint,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    frequency formfuel."PlanFrequency" DEFAULT 'strict'::formfuel."PlanFrequency" NOT NULL,
    "weeklyTargetMax" smallint,
    "suggestedWeekdays" smallint[] DEFAULT ARRAY[]::smallint[],
    "forClientId" uuid,
    "sourcePlanId" uuid,
    CONSTRAINT "Plan_weekly_target" CHECK ((("weeklyTarget" IS NULL) OR (("weeklyTarget" >= 1) AND ("weeklyTarget" <= 7))))
);


--
-- Name: PlanDay; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."PlanDay" (
    id uuid NOT NULL,
    "planId" uuid NOT NULL,
    "position" smallint NOT NULL,
    title text NOT NULL,
    description text,
    "muscleTagsOverride" text[],
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL
);


--
-- Name: PlanExercise; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."PlanExercise" (
    id uuid NOT NULL,
    "planDayId" uuid NOT NULL,
    "position" smallint NOT NULL,
    "exerciseId" uuid NOT NULL,
    "supersetGroup" smallint,
    "restSeconds" smallint NOT NULL,
    cues text[],
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "trackingMode" text,
    section text,
    "activeRest" boolean DEFAULT false NOT NULL,
    CONSTRAINT "PlanExercise_rest" CHECK (("restSeconds" >= 0)),
    CONSTRAINT "PlanExercise_section_valid" CHECK (((section IS NULL) OR (section = ANY (ARRAY['warmup'::text, 'main'::text, 'cooldown'::text])))),
    CONSTRAINT "PlanExercise_trackingMode_valid" CHECK ((("trackingMode" IS NULL) OR ("trackingMode" = ANY (ARRAY['reps_load'::text, 'reps'::text, 'duration'::text]))))
);


--
-- Name: PlanSet; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."PlanSet" (
    id uuid NOT NULL,
    "planExerciseId" uuid NOT NULL,
    "position" smallint NOT NULL,
    "setType" formfuel."SetType" DEFAULT 'working'::formfuel."SetType" NOT NULL,
    "repMin" smallint NOT NULL,
    "repMax" smallint NOT NULL,
    "targetLoadKg" numeric(7,3),
    "targetRir" smallint,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "targetDurationSeconds" smallint,
    CONSTRAINT "PlanSet_rep_range" CHECK ((("repMin" >= 0) AND ("repMax" >= "repMin"))),
    CONSTRAINT "PlanSet_targetDurationSeconds_positive" CHECK ((("targetDurationSeconds" IS NULL) OR ("targetDurationSeconds" > 0))),
    CONSTRAINT "PlanSet_target_load" CHECK ((("targetLoadKg" IS NULL) OR ("targetLoadKg" >= (0)::numeric))),
    CONSTRAINT "PlanSet_target_rir" CHECK ((("targetRir" IS NULL) OR ("targetRir" >= 0)))
);


--
-- Name: PushDevice; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."PushDevice" (
    token text NOT NULL,
    "userId" uuid NOT NULL,
    "notifiedAt" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "registeredAt" timestamp(3) with time zone NOT NULL
);


--
-- Name: ScheduledWorkout; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."ScheduledWorkout" (
    id uuid NOT NULL,
    "assignmentId" uuid NOT NULL,
    "planDayId" uuid,
    "dayTitle" text NOT NULL,
    "localDate" date NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "originalLocalDate" date
);


--
-- Name: User; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."User" (
    id uuid NOT NULL,
    "displayName" text NOT NULL,
    "unitPreference" formfuel."UnitPreference" DEFAULT 'kg'::formfuel."UnitPreference" NOT NULL,
    locale text DEFAULT 'en'::text NOT NULL,
    "isCoach" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "selfCoached" boolean DEFAULT false NOT NULL,
    "trainingDaysPerWeek" smallint,
    "inboxSeenAt" timestamp(3) with time zone,
    "trainingWithId" uuid
);


--
-- Name: WeeklyTargetChange; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."WeeklyTargetChange" (
    id uuid NOT NULL,
    "clientId" uuid NOT NULL,
    "weeklyTarget" smallint,
    "effectiveFrom" date NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "coachId" uuid NOT NULL
);


--
-- Name: WorkoutSession; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel."WorkoutSession" (
    id uuid NOT NULL,
    "clientId" uuid NOT NULL,
    "assignmentId" uuid,
    "planDayId" uuid,
    "planDayTitle" text,
    "startedAt" timestamp(3) with time zone NOT NULL,
    "completedAt" timestamp(3) with time zone,
    "readinessEnergy" smallint,
    "readinessSoreness" smallint,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) with time zone NOT NULL,
    "deletedAt" timestamp(3) with time zone,
    "localDate" date NOT NULL,
    "scheduledWorkoutId" uuid,
    "completedReceivedAt" timestamp(3) with time zone,
    CONSTRAINT "WorkoutSession_readiness_energy" CHECK ((("readinessEnergy" IS NULL) OR (("readinessEnergy" >= 1) AND ("readinessEnergy" <= 5)))),
    CONSTRAINT "WorkoutSession_readiness_soreness" CHECK ((("readinessSoreness" IS NULL) OR (("readinessSoreness" >= 1) AND ("readinessSoreness" <= 5))))
);


--
-- Name: _prisma_migrations; Type: TABLE; Schema: formfuel; Owner: -
--

CREATE TABLE formfuel._prisma_migrations (
    id character varying(36) NOT NULL,
    checksum character varying(64) NOT NULL,
    finished_at timestamp with time zone,
    migration_name character varying(255) NOT NULL,
    logs text,
    rolled_back_at timestamp with time zone,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    applied_steps_count integer DEFAULT 0 NOT NULL
);


--
-- Data for Name: Assignment; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."Assignment" VALUES ('0193a8f0-0d00-7000-8000-000000000020', '0193a8f0-0d00-7000-8000-000000000100', '0193a8f0-0d00-7000-8000-0000000000c2', '2026-12-24 03:26:11.356+00', '2026-12-24 10:06:14.489+00', 'rotation', false, 0, NULL, '2026-12-23', NULL, NULL, '{}', '0193a8f0-0d00-7000-8000-0000000000c1');
INSERT INTO formfuel."Assignment" VALUES ('01a2a783-fbed-778a-8821-b678c1a0ee07', '01a2a783-fbe4-758c-82bb-990aa38a0315', '0193a8f0-0d00-7000-8000-0000000000c2', '2026-12-24 10:06:14.489+00', NULL, 'calendar', false, 0, '2026-12-24', NULL, NULL, NULL, '{}', '0193a8f0-0d00-7000-8000-0000000000c1');
INSERT INTO formfuel."Assignment" VALUES ('01a2a78b-2d5f-7770-8f1c-71a8fb7bab53', '01a2a78b-2d5d-74a9-8554-bfac5b2214e1', '0193a8f0-0d00-7000-8000-0000000000c1', '2026-12-24 10:14:05.912+00', NULL, 'calendar', false, 0, '2026-12-24', NULL, NULL, NULL, '{}', '0193a8f0-0d00-7000-8000-0000000000c1');


--
-- Data for Name: CoachClient; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."CoachClient" VALUES ('0193a8f0-0d00-7000-8000-000000000013', '0193a8f0-0d00-7000-8000-0000000000c1', '0193a8f0-0d00-7000-8000-0000000000c3', 'active', '2026-12-24 06:55:20.448+00', '2026-12-24 06:55:20.448+00', NULL);
INSERT INTO formfuel."CoachClient" VALUES ('0193a8f0-0d00-7000-8000-000000000014', '0193a8f0-0d00-7000-8000-0000000000c1', '0193a8f0-0d00-7000-8000-0000000000c4', 'active', '2026-12-24 06:55:20.448+00', '2026-12-24 06:55:20.448+00', NULL);
INSERT INTO formfuel."CoachClient" VALUES ('0193a8f0-0d00-7000-8000-000000000010', '0193a8f0-0d00-7000-8000-0000000000c1', '0193a8f0-0d00-7000-8000-0000000000c2', 'active', '2026-12-24 03:26:11.258+00', '2026-12-24 03:26:11.258+00', NULL);


--
-- Data for Name: CoachProfile; Type: TABLE DATA; Schema: formfuel; Owner: -
--



--
-- Data for Name: Exercise; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-7c469ef5c7b6', 'Barbell Bench Press', '{chest}', '{frontDelts,triceps}', 'barbell', NULL, 'https://www.youtube.com/watch?v=ejI1Nlsul9k', '{"Shoulder blades pinched and down","Bar touches mid-chest","Press up and slightly back"}', NULL, '2026-12-24 03:26:10.77+00', '2026-12-24 03:26:10.77+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0a725285a950', 'Incline Barbell Bench Press', '{chest,frontDelts}', '{triceps}', 'barbell', NULL, 'https://www.youtube.com/watch?v=PZ7waXzAzZc', '{"Bench at 30 to 45 degrees","Bar touches upper chest","Elbows slightly tucked"}', NULL, '2026-12-24 03:26:10.812+00', '2026-12-24 03:26:10.812+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-e16eb0c6a81d', 'Dumbbell Bench Press', '{chest}', '{frontDelts,triceps}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=ZaDlbm8E8Tg', '{"Feet planted, shoulder blades back","Lower until a deep stretch","Press up and in"}', NULL, '2026-12-24 03:26:10.817+00', '2026-12-24 03:26:10.817+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-631fa5c0b0ec', 'Incline Dumbbell Press', '{chest,frontDelts}', '{triceps}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=jMQA3XtJSgo', '{"Bench at 30 degrees","Wrists stacked over elbows","Control the lowering"}', NULL, '2026-12-24 03:26:10.822+00', '2026-12-24 03:26:10.822+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-d726435dddd2', 'Machine Chest Press', '{chest}', '{frontDelts,triceps}', 'machine', NULL, 'https://www.youtube.com/watch?v=B-zyH8OTlsg', '{"Handles at mid-chest height","Back flat on the pad","Don''t lock out hard"}', NULL, '2026-12-24 03:26:10.825+00', '2026-12-24 03:26:10.825+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-cbe69d610af2', 'Cable Fly', '{chest}', '{frontDelts}', 'cable', NULL, 'https://www.youtube.com/watch?v=jtkaC-mq1Xk', '{"Slight bend in the elbows","Hug a big tree","Squeeze for a second"}', NULL, '2026-12-24 03:26:10.829+00', '2026-12-24 03:26:10.829+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-05c999dcb761', 'Dumbbell Fly', '{chest}', '{frontDelts}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=Z5tiomY67Mk', '{"Elbows soft and fixed","Lower until a stretch, not pain","Bring the dumbbells together"}', NULL, '2026-12-24 03:26:10.833+00', '2026-12-24 03:26:10.833+00', 'dumbbell-fly.mp4', 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0e1559233b2e', 'Push-up', '{chest}', '{triceps,frontDelts,abs}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=Ql8PKKsDE70', '{"Body in one straight line","Elbows about 45 degrees","Chest to the floor"}', NULL, '2026-12-24 03:26:10.839+00', '2026-12-24 03:26:10.839+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-b6813f3af2d4', 'Dip', '{chest,triceps}', '{frontDelts}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=_YAwqEDgURk', '{"Lean forward slightly","Lower until shoulders reach elbow height","Shoulders down"}', NULL, '2026-12-24 03:26:10.843+00', '2026-12-24 03:26:10.843+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-2a4032d5b9b6', 'Pec Deck Fly', '{chest}', '{frontDelts}', 'machine', NULL, 'https://www.youtube.com/watch?v=X3Nj2ZPwW04', '{"Seat height puts handles at mid-chest","Soft bend in the elbows","Squeeze in front of your chest"}', NULL, '2026-12-24 03:26:10.85+00', '2026-12-24 03:26:10.85+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-f369075ff882', 'Decline Barbell Bench Press', '{chest}', '{triceps,frontDelts}', 'barbell', NULL, 'https://www.youtube.com/watch?v=Qr9dglKXQyQ', '{"Feet hooked firmly under the pads","Lower the bar to the lower chest","Press straight up with control"}', NULL, '2026-12-24 03:26:10.853+00', '2026-12-24 03:26:10.853+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-569c6808a30a', 'Incline Machine Chest Press', '{chest,frontDelts}', '{triceps}', 'machine', NULL, 'https://www.youtube.com/watch?v=LiDArz1R2NU', '{"Handles aligned with upper chest","Keep shoulder blades on the pad","Control the lowering"}', NULL, '2026-12-24 03:26:10.858+00', '2026-12-24 03:26:10.858+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-9d5afd54cb3d', 'Pull-up', '{lats}', '{biceps,upperBack}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=jgFel4wZl3I', '{"Start from a dead hang","Drive elbows to your ribs","Chin over the bar"}', NULL, '2026-12-24 03:26:10.865+00', '2026-12-24 03:26:10.865+00', 'pull-up.mp4', 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-fc4c1f004ed3', 'Chin-up', '{lats,biceps}', '{upperBack}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=ykPUIEj4-W0', '{"Palms facing you","Chest up to the bar","Lower all the way"}', NULL, '2026-12-24 03:26:10.868+00', '2026-12-24 03:26:10.868+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0769ca19e320', 'Lat Pulldown', '{lats}', '{biceps,upperBack}', 'cable', NULL, 'https://www.youtube.com/watch?v=ShqtJk37UPM', '{"Thighs locked under the pad","Pull the bar to your upper chest","Lean back slightly"}', NULL, '2026-12-24 03:26:10.873+00', '2026-12-24 03:26:10.873+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-b4788ed6a5fc', 'Close-Grip Pulldown', '{lats}', '{biceps}', 'cable', NULL, 'https://www.youtube.com/watch?v=gNFMkFL5yPQ', '{"Neutral grip handle","Elbows down and back","Full stretch at the top"}', NULL, '2026-12-24 03:26:10.876+00', '2026-12-24 03:26:10.876+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-5544880647fe', 'Barbell Row', '{upperBack,lats}', '{rearDelts,biceps,lowerBack}', 'barbell', NULL, 'https://www.youtube.com/watch?v=9Gf-Ourup_k', '{"Hinge to about 45 degrees","Pull the bar to your lower ribs","Keep your back flat"}', NULL, '2026-12-24 03:26:10.88+00', '2026-12-24 03:26:10.88+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-54fea7723554', 'One-Arm Dumbbell Row', '{lats,upperBack}', '{rearDelts,biceps}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=_LJQDmOcTbE', '{"Hand and knee on the bench","Pull toward your hip","Don''t twist your torso"}', NULL, '2026-12-24 03:26:10.883+00', '2026-12-24 03:26:10.883+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-fc4b87639ce4', 'Seated Cable Row', '{upperBack,lats}', '{rearDelts,biceps}', 'cable', NULL, 'https://www.youtube.com/watch?v=4ZbqM_gcgAI', '{"Sit tall, chest up","Squeeze shoulder blades together","Let the shoulders reach forward"}', NULL, '2026-12-24 03:26:10.885+00', '2026-12-24 03:26:10.885+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-051fc31fe6c3', 'Chest-Supported Row', '{upperBack}', '{lats,rearDelts,biceps}', 'machine', NULL, 'https://www.youtube.com/watch?v=XynJM1hC5ME', '{"Chest stays on the pad","Drive elbows back","Pause at the top"}', NULL, '2026-12-24 03:26:10.89+00', '2026-12-24 03:26:10.89+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-5e3c7378d7d2', 'T-Bar Row', '{upperBack,lats}', '{rearDelts,biceps,lowerBack}', 'barbell', NULL, 'https://www.youtube.com/watch?v=hYo72r8Ivso', '{"Hips back, back flat","Pull to your chest","Control the way down"}', NULL, '2026-12-24 03:26:10.892+00', '2026-12-24 03:26:10.892+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-017c78ee239a', 'Straight-Arm Pulldown', '{lats}', '{triceps}', 'cable', NULL, 'https://www.youtube.com/watch?v=nAkTIeJ_Aus', '{"Arms nearly straight","Sweep the bar to your thighs","Ribs down"}', NULL, '2026-12-24 03:26:10.894+00', '2026-12-24 03:26:10.894+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0738044874b3', 'Barbell Shrug', '{traps}', '{forearms}', 'barbell', NULL, 'https://www.youtube.com/watch?v=larn3Asl6oM', '{"Shoulders straight up to your ears","Pause at the top","No rolling"}', NULL, '2026-12-24 03:26:10.896+00', '2026-12-24 03:26:10.896+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0077fb0a80ba', 'Assisted Pull-up', '{lats}', '{biceps,upperBack}', 'machine', NULL, 'https://www.youtube.com/watch?v=ZAR5EiNq1rg', '{"Knees or feet centered on the pad","Drive elbows down to your ribs","Lower to a full stretch"}', NULL, '2026-12-24 03:26:10.902+00', '2026-12-24 03:26:10.902+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-d1e951eb19f2', 'Pendlay Row', '{upperBack,lats}', '{rearDelts,biceps,lowerBack}', 'barbell', NULL, 'https://www.youtube.com/watch?v=cosDas3E5ok', '{"Torso nearly parallel to the floor","Pull explosively to your lower chest","Reset the bar on the floor each rep"}', NULL, '2026-12-24 03:26:10.906+00', '2026-12-24 03:26:10.906+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-e9bb8e01a16b', 'Inverted Row', '{upperBack,lats}', '{rearDelts,biceps,abs}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=0AsxBmXeOIo', '{"Body in one straight line","Pull your chest to the bar","Squeeze shoulder blades together"}', NULL, '2026-12-24 03:26:10.909+00', '2026-12-24 03:26:10.909+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-ca71c59ef3be', 'Dumbbell Pullover', '{lats,chest}', '{triceps}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=CSkSflHdC3A', '{"Slight bend in the elbows","Lower behind your head for a lat stretch","Pull back over your chest"}', NULL, '2026-12-24 03:26:10.912+00', '2026-12-24 03:26:10.912+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-f0b238086bac', 'Dumbbell Shrug', '{traps}', '{forearms}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=_t3lrPI6Ns4', '{"Dumbbells at your sides","Lift shoulders straight toward your ears","Pause and lower slowly"}', NULL, '2026-12-24 03:26:10.914+00', '2026-12-24 03:26:10.914+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-aeab9421aeb1', 'Overhead Press', '{frontDelts}', '{sideDelts,triceps,abs}', 'barbell', NULL, 'https://www.youtube.com/watch?v=I7ND5OficOo', '{"Squeeze glutes and brace","Head back, then through","Bar finishes over mid-foot"}', NULL, '2026-12-24 03:26:10.917+00', '2026-12-24 03:26:10.917+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-636177fc41c3', 'Seated Dumbbell Shoulder Press', '{frontDelts}', '{sideDelts,triceps}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=RgkzQ008m3I', '{"Back against the pad","Lower to ear height","Press up without clanking"}', NULL, '2026-12-24 03:26:10.92+00', '2026-12-24 03:26:10.92+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c421dd686f68', 'Machine Shoulder Press', '{frontDelts}', '{sideDelts,triceps}', 'machine', NULL, 'https://www.youtube.com/watch?v=ago256sqP8E', '{"Handles at shoulder height","Press straight up","Keep your back on the pad"}', NULL, '2026-12-24 03:26:10.922+00', '2026-12-24 03:26:10.922+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-14281209392c', 'Dumbbell Lateral Raise', '{sideDelts}', '{traps}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=8aUc9snLOxU', '{"Lead with the elbows","Raise to shoulder height","Lower slowly"}', NULL, '2026-12-24 03:26:10.925+00', '2026-12-24 03:26:10.925+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-2ee61db3c1b6', 'Cable Lateral Raise', '{sideDelts}', '{}', 'cable', NULL, 'https://www.youtube.com/watch?v=dQPTeeqgJqA', '{"Cable behind or in front of you","Arm out to the side, not forward","Slow on the way down"}', NULL, '2026-12-24 03:26:10.928+00', '2026-12-24 03:26:10.928+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-9f3534b10574', 'Rear Delt Fly', '{rearDelts}', '{upperBack}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=MMgl5ZtN278', '{"Hinge forward, back flat","Arms out wide","Keep the shoulder blades still"}', NULL, '2026-12-24 03:26:10.93+00', '2026-12-24 03:26:10.93+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-66b914a1af05', 'Reverse Pec Deck', '{rearDelts}', '{upperBack}', 'machine', NULL, 'https://www.youtube.com/watch?v=v0rJuhEa59c', '{"Chest on the pad","Sweep the arms back wide","Pause at the back"}', NULL, '2026-12-24 03:26:10.934+00', '2026-12-24 03:26:10.934+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-469ab7d5035e', 'Face Pull', '{rearDelts}', '{upperBack,traps}', 'cable', NULL, 'https://www.youtube.com/watch?v=5ZC4LagfDQ4', '{"Rope at face height","Pull to your eyes, elbows high","Rotate the hands back"}', NULL, '2026-12-24 03:26:10.936+00', '2026-12-24 03:26:10.936+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-85852a6a441f', 'Arnold Press', '{frontDelts,sideDelts}', '{triceps}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=pQDrcNoDNVM', '{"Start with palms facing you at chin height","Rotate palms forward as you press","Control the rotation on the way down"}', NULL, '2026-12-24 03:26:10.942+00', '2026-12-24 03:26:10.942+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-5000427c6d69', 'Machine Lateral Raise', '{sideDelts}', '{traps}', 'machine', NULL, 'https://www.youtube.com/watch?v=IropE3iOk2c', '{"Shoulders in line with the pivot","Lift through the elbows to shoulder height","Lower slowly without shrugging"}', NULL, '2026-12-24 03:26:10.945+00', '2026-12-24 03:26:10.945+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c9c489272909', 'EZ-Bar Upright Row', '{sideDelts,traps}', '{frontDelts,biceps}', 'ezBar', NULL, 'https://www.youtube.com/watch?v=uBOXHHniB0Q', '{"Grip about shoulder-width","Lead with the elbows to chest height","Keep the bar close to your body"}', NULL, '2026-12-24 03:26:10.949+00', '2026-12-24 03:26:10.949+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-ba93f6bd0d67', 'Dumbbell Front Raise', '{frontDelts}', '{sideDelts}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=E-E0EqERFBg', '{"Slight bend in the elbows","Raise to shoulder height","Avoid swinging your torso"}', NULL, '2026-12-24 03:26:10.952+00', '2026-12-24 03:26:10.952+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-903d6d3f87de', 'Barbell Curl', '{biceps}', '{forearms}', 'barbell', NULL, 'https://www.youtube.com/watch?v=arUUE_4-boQ', '{"Elbows pinned to your sides","No swinging","Squeeze at the top"}', NULL, '2026-12-24 03:26:10.956+00', '2026-12-24 03:26:10.956+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-4ea62e39d2c5', 'Dumbbell Curl', '{biceps}', '{forearms}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=l1tXK8CzxB4', '{"Turn the palms up as you lift","Elbows still","Lower all the way"}', NULL, '2026-12-24 03:26:10.959+00', '2026-12-24 03:26:10.959+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c76de00fd93b', 'Hammer Curl', '{biceps,forearms}', '{}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=RIEMoYL_h1Y', '{"Thumbs up the whole time","Elbows by your sides","Control the lowering"}', NULL, '2026-12-24 03:26:10.968+00', '2026-12-24 03:26:10.968+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-46d31a8cf5dc', 'Incline Dumbbell Curl', '{biceps}', '{}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=aG7CXiKxepw', '{"Bench at about 60 degrees","Arms hang straight down","Don''t let the elbows drift forward"}', NULL, '2026-12-24 03:26:10.971+00', '2026-12-24 03:26:10.971+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0c730c934097', 'Cable Curl', '{biceps}', '{forearms}', 'cable', NULL, 'https://www.youtube.com/watch?v=h9DPY5pCaGA', '{"Stand tall","Elbows fixed","Squeeze at the top"}', NULL, '2026-12-24 03:26:10.975+00', '2026-12-24 03:26:10.975+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-989a85fd6b09', 'Preacher Curl', '{biceps}', '{}', 'ezBar', NULL, 'https://www.youtube.com/watch?v=dgaJQXa0kbg', '{"Armpits snug on the pad","Lower until nearly straight","No bouncing at the bottom"}', NULL, '2026-12-24 03:26:10.978+00', '2026-12-24 03:26:10.978+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-228a1b110fdf', 'Triceps Pushdown', '{triceps}', '{}', 'cable', NULL, 'https://www.youtube.com/watch?v=y6EdXBdL75A', '{"Elbows pinned to your sides","Push down until the arms are straight","Slow on the way up"}', NULL, '2026-12-24 03:26:10.982+00', '2026-12-24 03:26:10.982+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-45a49516419f', 'Overhead Cable Triceps Extension', '{triceps}', '{}', 'cable', NULL, 'https://www.youtube.com/watch?v=MHZtr8HfLHk', '{"Face away from the cable","Elbows pointing forward","Full stretch behind your head"}', NULL, '2026-12-24 03:26:10.984+00', '2026-12-24 03:26:10.984+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-e14a5083948e', 'Skull Crusher', '{triceps}', '{}', 'ezBar', NULL, 'https://www.youtube.com/watch?v=eluOhtYkm-0', '{"Upper arms angled slightly back","Lower to just behind your head","Only the elbows move"}', NULL, '2026-12-24 03:26:10.986+00', '2026-12-24 03:26:10.986+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-78d1b2532111', 'Close-Grip Bench Press', '{triceps,chest}', '{frontDelts}', 'barbell', NULL, 'https://www.youtube.com/watch?v=CGqKy5wiY8o', '{"Hands shoulder-width apart","Elbows tucked","Bar to the lower chest"}', NULL, '2026-12-24 03:26:10.989+00', '2026-12-24 03:26:10.989+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-17b785d03fbe', 'EZ-Bar Curl', '{biceps}', '{forearms}', 'ezBar', NULL, 'https://www.youtube.com/watch?v=-gSM-kqNlUw', '{"Grip the angled handles comfortably","Keep elbows by your sides","Lower under control"}', NULL, '2026-12-24 03:26:10.991+00', '2026-12-24 03:26:10.991+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-442cb854d7c3', 'Bayesian Cable Curl', '{biceps}', '{}', 'cable', NULL, 'https://www.youtube.com/watch?v=m1wGr3O-nzo', '{"Step forward facing away from a low cable","Keep your elbow slightly behind your torso","Curl without swinging the shoulder"}', NULL, '2026-12-24 03:26:10.994+00', '2026-12-24 03:26:10.994+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-e482ba3ced11', 'Concentration Curl', '{biceps}', '{}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=iJ-FAFeTJ2k', '{"Brace the back of your upper arm against your inner thigh","Curl smoothly to the shoulder","Lower to a full stretch"}', NULL, '2026-12-24 03:26:10.996+00', '2026-12-24 03:26:10.996+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-3a3f723eab73', 'Overhead Dumbbell Triceps Extension', '{triceps}', '{}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=a9oPnZReIRE', '{"Hold one dumbbell overhead with both hands","Keep elbows pointed mostly forward","Lower deep behind your head"}', NULL, '2026-12-24 03:26:10.998+00', '2026-12-24 03:26:10.998+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-92a66b81bcf7', 'Single-Arm Cable Triceps Pushdown', '{triceps}', '{}', 'cable', NULL, 'https://www.youtube.com/watch?v=V6uVYGlpz8E', '{"Pin your elbow to your side","Extend down and slightly back","Control the return without shrugging"}', NULL, '2026-12-24 03:26:11.001+00', '2026-12-24 03:26:11.001+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-1728612f6c07', 'Assisted Dip', '{triceps,chest}', '{frontDelts}', 'machine', NULL, 'https://www.youtube.com/watch?v=zQ9ELqwBgAE', '{"Keep shoulders down away from your ears","Lower until upper arms are parallel to the floor","Press smoothly to the top"}', NULL, '2026-12-24 03:26:11.005+00', '2026-12-24 03:26:11.005+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-daadcf952972', 'Dumbbell Wrist Curl', '{forearms}', '{}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=2wPpcJBe03o', '{"Rest forearms on your thighs or a bench","Let the wrists extend fully","Curl the weights up with the forearms"}', NULL, '2026-12-24 03:26:11.008+00', '2026-12-24 03:26:11.008+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-523cca107576', 'Back Squat', '{quads,glutes}', '{adductors,lowerBack}', 'barbell', NULL, 'https://www.youtube.com/watch?v=j-KDHkRMer0', '{"Brace before you descend","Knees track over your toes","Hip crease below the knee"}', NULL, '2026-12-24 03:26:11.01+00', '2026-12-24 03:26:11.01+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-fda8808f522e', 'Front Squat', '{quads}', '{glutes,abs}', 'barbell', NULL, 'https://www.youtube.com/watch?v=ddJklKFk2yg', '{"Elbows high","Stay upright","Sit straight down"}', NULL, '2026-12-24 03:26:11.012+00', '2026-12-24 03:26:11.012+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-90f85622eb62', 'Goblet Squat', '{quads,glutes}', '{adductors}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=pEGfGwp6IEA', '{"Hold the weight at your chest","Elbows inside the knees","Chest up"}', NULL, '2026-12-24 03:26:11.016+00', '2026-12-24 03:26:11.016+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-cf4fc285a8c3', 'Leg Press', '{quads,glutes}', '{adductors}', 'machine', NULL, 'https://www.youtube.com/watch?v=B8KqmwdomoU', '{"Lower back stays on the pad","Lower until the knees reach about 90 degrees","Don''t lock the knees"}', NULL, '2026-12-24 03:26:11.025+00', '2026-12-24 03:26:11.025+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-241dfb404749', 'Hack Squat', '{quads}', '{glutes}', 'machine', NULL, 'https://www.youtube.com/watch?v=sw-5KcVZVk8', '{"Feet mid-platform","Go deep with control","Drive through the whole foot"}', NULL, '2026-12-24 03:26:11.027+00', '2026-12-24 03:26:11.027+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-8a850ce64c05', 'Bulgarian Split Squat', '{quads,glutes}', '{adductors}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=3fxmRoIE_fk', '{"Back foot laces down on the bench","Front knee tracks over the toes","Drop the back knee straight down"}', NULL, '2026-12-24 03:26:11.029+00', '2026-12-24 03:26:11.029+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-9499ed1ceb3b', 'Walking Lunge', '{quads,glutes}', '{hamstrings,adductors}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=8fZxWTiIJWo', '{"Long steps","Back knee just above the floor","Torso upright"}', NULL, '2026-12-24 03:26:11.031+00', '2026-12-24 03:26:11.031+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-ff07ef0e7478', 'Leg Extension', '{quads}', '{}', 'machine', NULL, 'https://www.youtube.com/watch?v=s1JfTvyWdTs', '{"Knees in line with the pivot","Squeeze at the top","Lower slowly"}', NULL, '2026-12-24 03:26:11.033+00', '2026-12-24 03:26:11.033+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-fab4946ca368', 'Conventional Deadlift', '{glutes,hamstrings,lowerBack}', '{quads,traps,forearms}', 'barbell', NULL, 'https://www.youtube.com/watch?v=TN3DHmd1Fe8', '{"Bar over mid-foot","Pull the slack out first","Push the floor away"}', NULL, '2026-12-24 03:26:11.035+00', '2026-12-24 03:26:11.035+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0084cdae9f27', 'Romanian Deadlift', '{hamstrings,glutes}', '{lowerBack}', 'barbell', NULL, 'https://www.youtube.com/watch?v=bT5OOBgY4bc', '{"Soft knees","Push the hips back","Bar stays close to your legs"}', NULL, '2026-12-24 03:26:11.037+00', '2026-12-24 03:26:11.037+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-53f860b7e36d', 'Trap Bar Deadlift', '{glutes,quads}', '{hamstrings,lowerBack,traps}', 'trapBar', NULL, 'https://www.youtube.com/watch?v=FYx76NSijfU', '{"Stand in the centre","Chest up, back flat","Drive through the floor"}', NULL, '2026-12-24 03:26:11.039+00', '2026-12-24 03:26:11.039+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-be9b94d3dd8f', 'Barbell Hip Thrust', '{glutes}', '{hamstrings}', 'barbell', NULL, 'https://www.youtube.com/watch?v=wnbD-5d8tJM', '{"Upper back on the bench edge","Chin tucked","Squeeze the glutes at the top"}', NULL, '2026-12-24 03:26:11.041+00', '2026-12-24 03:26:11.041+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-6d15f08031ed', 'Lying Leg Curl', '{hamstrings}', '{calves}', 'machine', NULL, 'https://www.youtube.com/watch?v=xKOyGU0AfOE', '{"Hips pressed into the pad","Curl all the way","Lower slowly"}', NULL, '2026-12-24 03:26:11.043+00', '2026-12-24 03:26:11.043+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-db144d777ea4', 'Seated Leg Curl', '{hamstrings}', '{}', 'machine', NULL, 'https://www.youtube.com/watch?v=ceG0f6ntNcw', '{"Thigh pad locked down","Lean forward slightly","Full range"}', NULL, '2026-12-24 03:26:11.045+00', '2026-12-24 03:26:11.045+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-4b0ac7688b5b', 'Hip Adduction Machine', '{adductors}', '{}', 'machine', NULL, 'https://www.youtube.com/watch?v=3DaEZ0Er6cU', '{"Sit tall","Squeeze the knees together","Control the opening"}', NULL, '2026-12-24 03:26:11.047+00', '2026-12-24 03:26:11.047+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-575e3b54c895', 'Hip Abduction Machine', '{abductors}', '{glutes}', 'machine', NULL, 'https://www.youtube.com/watch?v=pVGCaMmxuEg', '{"Lean forward slightly","Push the knees out","Pause at the widest point"}', NULL, '2026-12-24 03:26:11.049+00', '2026-12-24 03:26:11.049+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-91a0c467b833', 'Standing Calf Raise', '{calves}', '{}', 'machine', NULL, 'https://www.youtube.com/watch?v=LnWEIjIls-M', '{"Full stretch at the bottom","Rise onto the big toe","Pause at the top"}', NULL, '2026-12-24 03:26:11.051+00', '2026-12-24 03:26:11.051+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-801d5f9d6a3f', 'Seated Calf Raise', '{calves}', '{}', 'machine', NULL, 'https://www.youtube.com/watch?v=2Q-HQ3mnePg', '{"Pad on the lower thighs","Deep stretch","No bouncing"}', NULL, '2026-12-24 03:26:11.053+00', '2026-12-24 03:26:11.053+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-de837a1a9def', 'Sumo Deadlift', '{glutes,quads,adductors}', '{hamstrings,lowerBack,traps}', 'barbell', NULL, 'https://www.youtube.com/watch?v=OKMDYjnK8m8', '{"Wide stance with toes turned out","Push knees out over your toes","Drive the floor apart as you stand"}', NULL, '2026-12-24 03:26:11.056+00', '2026-12-24 03:26:11.056+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0f0a1a2a147b', 'Dumbbell Romanian Deadlift', '{hamstrings,glutes}', '{lowerBack,forearms}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=6USOovx8pYI', '{"Soft knees, hinge hips straight back","Keep dumbbells close to your legs","Stop when the hamstrings are fully stretched"}', NULL, '2026-12-24 03:26:11.058+00', '2026-12-24 03:26:11.058+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-84c6c34397b1', 'Kettlebell Swing', '{glutes,hamstrings}', '{lowerBack,abs,forearms}', 'kettlebell', NULL, 'https://www.youtube.com/watch?v=8C56NDNZ1i4', '{"Hinge at the hips, not a squat","Snap the hips forward to float the bell","Brace your abs at the top"}', NULL, '2026-12-24 03:26:11.06+00', '2026-12-24 03:26:11.06+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-f0a2469a8d09', 'Kettlebell Goblet Squat', '{quads,glutes}', '{adductors,abs}', 'kettlebell', NULL, 'https://www.youtube.com/watch?v=MWHIs0zxkCU', '{"Hold the bell by the horns at your chest","Sit between your knees with chest tall","Drive through the whole foot"}', NULL, '2026-12-24 03:26:11.062+00', '2026-12-24 03:26:11.062+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-2fef5bae7dc8', 'Reverse Lunge', '{quads,glutes}', '{hamstrings,adductors}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=Q2k3kYbtOcI', '{"Step back softly onto the ball of your foot","Keep most of your weight on the front leg","Drive up through the front heel"}', NULL, '2026-12-24 03:26:11.066+00', '2026-12-24 03:26:11.066+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-a69e62c44e48', 'Dumbbell Step-Up', '{quads,glutes}', '{hamstrings,calves}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=Zp7RG4jFScw', '{"Whole working foot flat on the box","Lean slightly forward and drive through the top leg","Control the step down without pushing off the floor"}', NULL, '2026-12-24 03:26:11.072+00', '2026-12-24 03:26:11.072+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-530e0ad17b7f', 'Single-Leg Press', '{quads,glutes}', '{adductors}', 'machine', NULL, 'https://www.youtube.com/watch?v=gspQiEILqOw', '{"Place the working foot mid-sled","Keep hips and lower back flat on the pad","Control the depth without locking the knee"}', NULL, '2026-12-24 03:26:11.075+00', '2026-12-24 03:26:11.075+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-b0e413187f48', 'Pendulum Squat', '{quads}', '{glutes}', 'machine', NULL, 'https://www.youtube.com/watch?v=BdcZWDiIwXA', '{"Back and shoulders pressed into the pads","Sink into full knee flexion","Drive smoothly out of the bottom"}', NULL, '2026-12-24 03:26:11.077+00', '2026-12-24 03:26:11.077+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-4d9f753d1521', 'Cable Pull-Through', '{glutes,hamstrings}', '{lowerBack}', 'cable', NULL, 'https://www.youtube.com/watch?v=A30YKvpWGu4', '{"Face away from a low cable with rope between your legs","Push hips back with a flat back","Squeeze glutes to stand tall"}', NULL, '2026-12-24 03:26:11.08+00', '2026-12-24 03:26:11.08+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-d720cda5b4fa', 'Cable Glute Kickback', '{glutes}', '{hamstrings}', 'cable', NULL, 'https://www.youtube.com/watch?v=iElJ4Ngx--k', '{"Brace your torso with a slight forward lean","Drive the leg back without arching your lower back","Pause briefly at peak glute contraction"}', NULL, '2026-12-24 03:26:11.082+00', '2026-12-24 03:26:11.082+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0edfd2841ae2', 'Nordic Hamstring Curl', '{hamstrings}', '{glutes,calves}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=Wo746janD2E', '{"Ankles anchored securely","Keep a straight line from knees to shoulders","Lower as slowly as you can and catch with your hands"}', NULL, '2026-12-24 03:26:11.084+00', '2026-12-24 03:26:11.084+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c80bf876dd9e', 'Plank', '{abs}', '{obliques}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=ao5nY7lb088', '{"Elbows under the shoulders","Squeeze the glutes","Ribs down, no sagging"}', NULL, '2026-12-24 03:26:11.087+00', '2026-12-24 03:26:11.087+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-1dd534109ff8', 'Hanging Leg Raise', '{abs}', '{obliques,forearms}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=Yrtvs-nEnk0', '{"No swinging","Curl the pelvis up","Lower slowly"}', NULL, '2026-12-24 03:26:11.089+00', '2026-12-24 03:26:11.089+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-26742c03a1fa', 'Cable Crunch', '{abs}', '{obliques}', 'cable', NULL, 'https://www.youtube.com/watch?v=2ndlUfl5JPo', '{"Kneel, rope by your head","Curl the ribs to the hips","Hips stay still"}', NULL, '2026-12-24 03:26:11.092+00', '2026-12-24 03:26:11.092+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c877c273c9ce', 'Pallof Press', '{obliques,abs}', '{}', 'cable', NULL, 'https://www.youtube.com/watch?v=syYBcVbEAFk', '{"Stand side-on to the cable","Press straight out","Don''t let the cable turn you"}', NULL, '2026-12-24 03:26:11.094+00', '2026-12-24 03:26:11.094+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-b051924a0bb9', 'Back Extension', '{lowerBack,glutes}', '{hamstrings}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=FIqVInU54Rg', '{"Pad just below the hips","Hinge at the hips","Stop when the body is straight"}', NULL, '2026-12-24 03:26:11.097+00', '2026-12-24 03:26:11.097+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-a1ae84649d2a', 'Ab Wheel Rollout', '{abs}', '{obliques,lats}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=4HZCJLM5wBk', '{"Tuck your pelvis and brace your abs","Roll out only as far as your lower back stays neutral","Pull back through your lats and abs"}', NULL, '2026-12-24 03:26:11.1+00', '2026-12-24 03:26:11.1+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-181ce93c87b0', 'Side Plank', '{obliques}', '{abs,abductors}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=tbWPBOgju9g', '{"Elbow stacked directly under your shoulder","Lift hips into one straight line","Don''t let your top shoulder roll forward"}', NULL, '2026-12-24 03:26:11.103+00', '2026-12-24 03:26:11.103+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-5be1db56bb70', 'Cable Woodchopper', '{obliques,abs}', '{frontDelts}', 'cable', NULL, 'https://www.youtube.com/watch?v=iWxTGXIViro', '{"Arms long and brace your core","Rotate through your torso, not just your arms","Control the return slowly"}', NULL, '2026-12-24 03:26:11.105+00', '2026-12-24 03:26:11.105+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-b52c01b6573d', 'Farmer''s Walk', '{forearms,traps}', '{abs,obliques,upperBack,calves}', 'dumbbell', NULL, 'https://www.youtube.com/watch?v=K4R8uc1x_OA', '{"Stand tall with shoulders packed down","Take quick, controlled steps","Keep your ribs stacked over your hips"}', NULL, '2026-12-24 03:26:11.107+00', '2026-12-24 03:26:11.107+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-f3e8460f162e', 'Russian Twist', '{obliques,abs}', '{}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=Hvtxbidjins', '{"Lean back slightly with a tall chest","Rotate your ribcage side to side","Move under control, not momentum"}', NULL, '2026-12-24 03:26:11.11+00', '2026-12-24 03:26:11.11+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-677bfe8da52f', 'Bicycle Crunch', '{abs,obliques}', '{}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=wnuLak2onoA', '{"Press your lower back gently into the floor","Bring opposite armpit toward the raised knee","Extend the other leg long and controlled"}', NULL, '2026-12-24 03:26:11.112+00', '2026-12-24 03:26:11.112+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-7ed1d3e14103', 'Smith Machine Bench Press', '{chest}', '{frontDelts,triceps}', 'smithMachine', NULL, 'https://www.youtube.com/watch?v=1UMDU-HmGYc', '{"Align the bar over your mid-chest","Shoulder blades pinched and down","Lower with control and press straight up"}', NULL, '2026-12-24 03:26:11.115+00', '2026-12-24 03:26:11.115+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-a9c62c7b796d', 'Smith Machine Incline Press', '{chest,frontDelts}', '{triceps}', 'smithMachine', NULL, 'https://www.youtube.com/watch?v=XLP7spQFAdM', '{"Bench at 30 to 45 degrees","Bar touches your upper chest","Elbows slightly tucked"}', NULL, '2026-12-24 03:26:11.118+00', '2026-12-24 03:26:11.118+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-ded6c111a1fb', 'Smith Machine Shoulder Press', '{frontDelts}', '{sideDelts,triceps}', 'smithMachine', NULL, 'https://www.youtube.com/watch?v=oYbWXyEdQkQ', '{"Bench upright with bar just in front of your face","Lower to chin height","Press up without flaring your ribs"}', NULL, '2026-12-24 03:26:11.12+00', '2026-12-24 03:26:11.12+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-04fb4f2803ff', 'Smith Machine Squat', '{quads,glutes}', '{adductors}', 'smithMachine', NULL, 'https://www.youtube.com/watch?v=QcmonZUuumg', '{"Set feet slightly forward of the bar","Brace and descend deep with control","Drive up through the whole foot"}', NULL, '2026-12-24 03:26:11.122+00', '2026-12-24 03:26:11.122+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-5774bef395a6', 'Smith Machine Bulgarian Split Squat', '{quads,glutes}', '{adductors}', 'smithMachine', NULL, 'https://www.youtube.com/watch?v=wmfPdzqwbIY', '{"Back foot resting on a bench behind you","Drop straight down with front knee over toes","Drive through the front foot"}', NULL, '2026-12-24 03:26:11.126+00', '2026-12-24 03:26:11.126+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c12733b5bdc1', 'Smith Machine Romanian Deadlift', '{hamstrings,glutes}', '{lowerBack}', 'smithMachine', NULL, 'https://www.youtube.com/watch?v=G6saqfkdBFQ', '{"Soft knees and flat back","Push hips straight back as the bar glides down","Squeeze glutes to stand tall"}', NULL, '2026-12-24 03:26:11.128+00', '2026-12-24 03:26:11.128+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-88733f3a1f7e', 'Smith Machine Hip Thrust', '{glutes}', '{hamstrings}', 'smithMachine', NULL, 'https://www.youtube.com/watch?v=BakGsAociA4', '{"Upper back against the bench, bar padded over hips","Shins vertical at the top","Chin tucked and squeeze glutes at lockout"}', NULL, '2026-12-24 03:26:11.13+00', '2026-12-24 03:26:11.13+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-9ae08fefedb4', 'Smith Machine Calf Raise', '{calves}', '{}', 'smithMachine', NULL, 'https://www.youtube.com/watch?v=ofEDDXpFgj8', '{"Balls of your feet on a sturdy block","Drop heels for a full stretch","Pause briefly at the top of each rep"}', NULL, '2026-12-24 03:26:11.132+00', '2026-12-24 03:26:11.132+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-f92bf6042424', 'Band Pull-Apart', '{rearDelts,upperBack}', '{traps}', 'band', NULL, 'https://www.youtube.com/watch?v=pASXdGKh-nc', '{"Arms straight out at chest height","Pull the band apart until it touches your chest","Keep shoulders down away from your ears"}', NULL, '2026-12-24 03:26:11.135+00', '2026-12-24 03:26:11.135+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-efb439c9a834', 'Band Shoulder Dislocate', '{frontDelts}', '{chest,sideDelts,upperBack}', 'band', NULL, 'https://www.youtube.com/watch?v=NXm5IBHR_3Q', '{"Wide grip on a light band","Keep elbows straight as you sweep overhead and back","Move slowly without forcing range"}', NULL, '2026-12-24 03:26:11.137+00', '2026-12-24 03:26:11.137+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-3eb9c23041a0', 'Band External Rotation', '{rearDelts}', '{upperBack}', 'band', NULL, 'https://www.youtube.com/watch?v=UyBb2-bP0CU', '{"Pin your elbow to your side at 90 degrees","Rotate your forearm outward with control","Don''t twist your torso"}', NULL, '2026-12-24 03:26:11.139+00', '2026-12-24 03:26:11.139+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-25965d5fec3e', 'Scapular Pull-up', '{lats,upperBack}', '{traps}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=tBg1uk2K964', '{"Hang with straight arms","Pull shoulder blades down and back without bending elbows","Pause briefly and return to a dead hang"}', NULL, '2026-12-24 03:26:11.142+00', '2026-12-24 03:26:11.142+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-8b4cbdd5dbc0', 'Arm Circles', '{sideDelts}', '{frontDelts,rearDelts,upperBack}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=UVMEnIaY8aU', '{"Stand tall with ribs down","Start with small circles and gradually widen","Perform both forward and backward"}', NULL, '2026-12-24 03:26:11.144+00', '2026-12-24 03:26:11.144+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-d588cb21955b', 'Cat-Cow', '{lowerBack,upperBack}', '{abs}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=lmKhCTz0y8w', '{"Hands under shoulders, knees under hips","Exhale as you round your spine toward the ceiling","Inhale as you arch gently and lift your chest"}', NULL, '2026-12-24 03:26:11.147+00', '2026-12-24 03:26:11.147+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-b618690d1ef9', 'Open-Book Thoracic Rotation', '{upperBack}', '{obliques,chest}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=93C-PRmMra0', '{"Lie on your side with top knee pinned to the floor","Sweep your top arm open across your body","Follow your hand with your eyes and exhale"}', NULL, '2026-12-24 03:26:11.15+00', '2026-12-24 03:26:11.15+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-e92363619780', 'World''s Greatest Stretch', '{glutes,hamstrings,upperBack}', '{quads,adductors,obliques}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=kSPS_HIQv8E', '{"Step into a deep lunge with back knee off the floor","Drop inside elbow toward your front ankle","Rotate that arm toward the ceiling and breathe"}', NULL, '2026-12-24 03:26:11.152+00', '2026-12-24 03:26:11.152+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-6439d6c16b1f', 'Leg Swings', '{hamstrings}', '{glutes,quads,adductors,abductors}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=difYoBtZi2s', '{"Hold a wall or rack for balance","Swing smoothly front-to-back or side-to-side","Keep your torso tall without rounding your lower back"}', NULL, '2026-12-24 03:26:11.158+00', '2026-12-24 03:26:11.158+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c8a5bfed32b2', '90/90 Hip Switches', '{glutes,adductors,abductors}', '{hamstrings}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=XnN_68tZfqc', '{"Sit with both knees bent at 90 degrees","Keep your chest tall as you rotate knees to the other side","Move slowly through the full hip range"}', NULL, '2026-12-24 03:26:11.16+00', '2026-12-24 03:26:11.16+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-fa763b4ca99e', 'Glute Bridge', '{glutes}', '{hamstrings,abs}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=L9KZfxT654Y', '{"Feet hip-width apart near your glutes","Drive through your heels to lift hips","Squeeze glutes at the top without arching your lower back"}', NULL, '2026-12-24 03:26:11.163+00', '2026-12-24 03:26:11.163+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-24bdd5400ec4', 'Banded Lateral Walk', '{abductors,glutes}', '{quads}', 'band', NULL, 'https://www.youtube.com/watch?v=pzQ2M_iY0D8', '{"Band just above knees or ankles in a quarter squat","Step sideways while keeping tension on the band","Keep toes pointing forward and torso upright"}', NULL, '2026-12-24 03:26:11.165+00', '2026-12-24 03:26:11.165+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-4f98bf148c69', 'Bodyweight Squat', '{quads,glutes}', '{adductors}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=iiKn5FiVUjI', '{"Feet shoulder-width, chest tall","Knees track over your toes as you sit down","Drive smoothly back to standing"}', NULL, '2026-12-24 03:26:11.168+00', '2026-12-24 03:26:11.168+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-2b9c48131c4e', 'Inchworm', '{hamstrings,abs}', '{frontDelts,chest,calves}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=6y2Gck-RREY', '{"Hinge down with soft knees to place hands on the floor","Walk your hands out to a solid plank","Walk feet or hands back while keeping legs long"}', NULL, '2026-12-24 03:26:11.17+00', '2026-12-24 03:26:11.17+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c86be9443e12', 'Dead Bug', '{abs}', '{obliques}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=ciu7aVuqdgM', '{"Keep your lower back flat against the floor","Extend opposite arm and leg slowly","Exhale and brace before switching sides"}', NULL, '2026-12-24 03:26:11.173+00', '2026-12-24 03:26:11.173+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-aea6aeab4bab', 'Bird-Dog', '{lowerBack}', '{glutes,abs,upperBack}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=FWjz8ozyVq8', '{"Start on hands and knees with a neutral spine","Reach opposite arm and leg straight out","Keep hips level without twisting"}', NULL, '2026-12-24 03:26:11.178+00', '2026-12-24 03:26:11.178+00', NULL, 'warmup', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-ffb3e4aa0591', 'Doorway Chest Stretch', '{chest}', '{frontDelts}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=M850sCj9LHQ', '{"Place forearm against a doorway or rack at shoulder height","Step gently forward until you feel a chest stretch","Keep shoulders relaxed and breathe slowly"}', NULL, '2026-12-24 03:26:11.18+00', '2026-12-24 03:26:11.18+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-ac62674cd105', 'Cross-Body Shoulder Stretch', '{rearDelts}', '{sideDelts,upperBack}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=aIq0fLi8iak', '{"Bring one arm straight across your chest","Use your other forearm to gently hug it closer","Keep the stretched shoulder down away from your ear"}', NULL, '2026-12-24 03:26:11.183+00', '2026-12-24 03:26:11.183+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-8f61f5c4da8b', 'Overhead Triceps Stretch', '{triceps}', '{lats}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=_IOHtPSYGbk', '{"Reach one hand down between your shoulder blades","Gently guide the elbow with your opposite hand","Keep your ribs down and chin neutral"}', NULL, '2026-12-24 03:26:11.185+00', '2026-12-24 03:26:11.185+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-45acb19d8d99', 'Child''s Pose', '{lats,lowerBack}', '{upperBack,glutes}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=RCUdObTyByg', '{"Sit your hips back toward your heels","Reach your hands long in front of you","Take slow, deep breaths into your upper back"}', NULL, '2026-12-24 03:26:11.189+00', '2026-12-24 03:26:11.189+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-886239ac24ad', 'Seated Hamstring Stretch', '{hamstrings}', '{calves,lowerBack}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=HFPbNaMzW3M', '{"Sit tall with one or both legs extended","Hinge forward from the hips with a long spine","Hold at a gentle stretch without bouncing"}', NULL, '2026-12-24 03:26:11.191+00', '2026-12-24 03:26:11.191+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-b8ab848e1223', 'Standing Quad Stretch', '{quads}', '{}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=R7g1POiEoZs', '{"Hold a wall or rack for balance","Pull your heel gently toward your glute","Keep knees close together and pelvis tucked"}', NULL, '2026-12-24 03:26:11.193+00', '2026-12-24 03:26:11.193+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-1a294e781047', 'Kneeling Hip Flexor Stretch', '{quads}', '{glutes,abs}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=vIDzsqJiAIo', '{"Half-kneeling stance with back knee padded","Tuck your tailbone and squeeze the back glute","Shift slightly forward without overarching your back"}', NULL, '2026-12-24 03:26:11.197+00', '2026-12-24 03:26:11.197+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-43118cf06bba', 'Pigeon Stretch', '{glutes,abductors}', '{adductors}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=1o7awuDGzag', '{"Bring one shin forward on the floor with back leg extended","Square your hips toward the floor","Fold forward gently as comfort allows"}', NULL, '2026-12-24 03:26:11.2+00', '2026-12-24 03:26:11.2+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-5673025c3859', 'Butterfly Stretch', '{adductors}', '{glutes}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=cfJcO7gi3zw', '{"Sit tall with the soles of your feet together","Let your knees relax toward the floor","Hinge slightly forward for a deeper inner-thigh stretch"}', NULL, '2026-12-24 03:26:11.201+00', '2026-12-24 03:26:11.201+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-55d921c308ac', 'Figure-Four Glute Stretch', '{glutes,abductors}', '{hamstrings}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=SSbRKbeoFCs', '{"Lie on your back and cross one ankle over the opposite thigh","Draw the bottom thigh gently toward your chest","Keep your head and shoulders relaxed on the floor"}', NULL, '2026-12-24 03:26:11.204+00', '2026-12-24 03:26:11.204+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-9dcfa7f2e06a', 'Wall Calf Stretch', '{calves}', '{hamstrings}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=QOxcg5U7ouA', '{"Hands on a wall with back leg straight and heel down","Lean gently forward until you feel the calf stretch","Bend the back knee slightly to target the lower calf"}', NULL, '2026-12-24 03:26:11.206+00', '2026-12-24 03:26:11.206+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-8e835399bcfb', 'Cobra Stretch', '{abs}', '{chest,lowerBack}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=Nd3j6Avtv6Q', '{"Lie face down with hands under your shoulders","Press your chest gently up while keeping hips on the floor","Keep shoulders relaxed away from your ears"}', NULL, '2026-12-24 03:26:11.209+00', '2026-12-24 03:26:11.209+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-092382f10aeb', 'Supine Spinal Twist', '{obliques,lowerBack}', '{glutes,chest}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=J2MIqEmQJxA', '{"Lie on your back and drop one knee across your body","Keep both shoulders resting toward the floor","Relax into the twist with slow exhales"}', NULL, '2026-12-24 03:26:11.211+00', '2026-12-24 03:26:11.211+00', NULL, 'stretching', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c4f99acff3c8', 'Treadmill Incline Walk', '{calves,glutes}', '{quads,hamstrings}', 'machine', NULL, 'https://www.youtube.com/watch?v=NAsObfFJXvE', '{"Stand tall with shoulders relaxed and eyes forward","Avoid leaning on the handrails so your legs do the work","Land heel-to-toe with a steady, brisk stride"}', NULL, '2026-12-24 03:26:11.214+00', '2026-12-24 03:26:11.214+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-0af43f4c5d54', 'Treadmill Run', '{calves,quads}', '{hamstrings,glutes,abs}', 'machine', NULL, 'https://www.youtube.com/watch?v=8Tk_tvIbjBM', '{"Keep your torso upright with a slight forward lean from the ankles","Land lightly under your hips rather than overstriding","Swing elbows loosely at your sides and breathe rhythmically"}', NULL, '2026-12-24 03:26:11.216+00', '2026-12-24 03:26:11.216+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-dd4dcc386fa0', 'Stationary Bike', '{quads}', '{hamstrings,glutes,calves}', 'machine', NULL, 'https://www.youtube.com/watch?v=o0j8-anPZoc', '{"Set seat height so your knee stays slightly bent at the bottom","Keep shoulders relaxed and core lightly braced","Drive smoothly through the whole pedal stroke"}', NULL, '2026-12-24 03:26:11.219+00', '2026-12-24 03:26:11.219+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c7662b01d48d', 'Air Bike', '{quads}', '{glutes,chest,upperBack,frontDelts,calves}', 'machine', NULL, 'https://www.youtube.com/watch?v=9fQN2SzWWwg', '{"Set seat height around hip level with a slight knee bend at extension","Push and pull the handles in sync with your legs","Keep your chest tall and pace yourself on intervals"}', NULL, '2026-12-24 03:26:11.221+00', '2026-12-24 03:26:11.221+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-4e9d7f4dc7d8', 'Rowing Machine', '{lats,quads}', '{upperBack,hamstrings,glutes,biceps,abs}', 'machine', NULL, 'https://www.youtube.com/watch?v=AiRsxDVbymw', '{"Drive legs first, then lean back slightly, then pull to lower ribs","Return in reverse order: arms, torso, then knees","Keep the chain level and back flat throughout each stroke"}', NULL, '2026-12-24 03:26:11.223+00', '2026-12-24 03:26:11.223+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-1184a25c45ca', 'Stair Climber', '{glutes,quads}', '{calves,hamstrings}', 'machine', NULL, 'https://www.youtube.com/watch?v=V2EQYdMw4Do', '{"Place your full foot on each step and drive through the heel","Stay upright and use handrails lightly for balance only","Keep a steady, controlled cadence"}', NULL, '2026-12-24 03:26:11.225+00', '2026-12-24 03:26:11.225+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-806322197ff8', 'Elliptical Trainer', '{quads}', '{glutes,hamstrings,calves,frontDelts}', 'machine', NULL, 'https://www.youtube.com/watch?v=psRxzg77gos', '{"Stand tall with core braced and heels grounded on the pedals","Push and pull the moving handles smoothly with your arms","Add enough resistance so the pedals feel controlled, not spinning free"}', NULL, '2026-12-24 03:26:11.227+00', '2026-12-24 03:26:11.227+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-c01ca6223ca8', 'SkiErg', '{lats,abs}', '{triceps,glutes,hamstrings}', 'machine', NULL, 'https://www.youtube.com/watch?v=W94kmOmBGCE', '{"Start tall with arms raised and hinge hips back as you pull down","Keep arms long and drive handles past your thighs","Stand tall smoothly on the return to reset your rhythm"}', NULL, '2026-12-24 03:26:11.229+00', '2026-12-24 03:26:11.229+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-8c604cc63743', 'Jumping Jacks', '{calves}', '{sideDelts,quads,abductors,adductors}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=4QcSLaqUJBo', '{"Land softly on the balls of your feet with knees slightly bent","Sweep arms smoothly overhead as your feet jump wide","Keep a steady, relaxed breathing rhythm"}', NULL, '2026-12-24 03:26:11.231+00', '2026-12-24 03:26:11.231+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-b11862a558f5', 'High Knees', '{quads,calves}', '{abs,glutes}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=sTvekaq6vOU', '{"Drive knees up toward hip height one at a time","Stay light on the balls of your feet","Pump opposite arms and keep your torso tall"}', NULL, '2026-12-24 03:26:11.233+00', '2026-12-24 03:26:11.233+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-a47e045df56c', 'Mountain Climbers', '{abs}', '{quads,frontDelts,chest}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=CQk4MHY2_Tc', '{"Start in a strong high plank with hands under shoulders","Drive one knee toward your chest without letting hips bounce","Keep your core braced and alternate legs briskly"}', NULL, '2026-12-24 03:26:11.235+00', '2026-12-24 03:26:11.235+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-866cce6b2d00', 'Burpee', '{quads}', '{chest,abs,frontDelts,glutes,calves}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=Ozqwsv3kggA', '{"Place hands on the floor and step or jump back into a plank","Keep your core tight as you bring feet back under your hips","Stand tall or add a soft vertical jump at the top"}', NULL, '2026-12-24 03:26:11.237+00', '2026-12-24 03:26:11.237+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-d593628b4007', 'Jump Rope', '{calves}', '{quads,forearms,abs}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=FDwiTmxE_Qo', '{"Keep elbows tucked close to your sides and turn the rope with your wrists","Jump just high enough to clear the rope and land softly on the balls of your feet","Stay tall with eyes looking forward"}', NULL, '2026-12-24 03:26:11.239+00', '2026-12-24 03:26:11.239+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-a408ba5db518', 'Box Jump', '{quads,glutes}', '{calves,hamstrings}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=W5QzqIbEWvk', '{"Swing your arms and drive hips explosively onto the box","Land softly with both feet flat and knees tracking over toes","Stand tall at the top and step down one foot at a time"}', NULL, '2026-12-24 03:26:11.241+00', '2026-12-24 03:26:11.241+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-315e028b36a1', 'Jump Squat', '{quads,glutes}', '{calves,hamstrings}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=vwvJSL7iLSA', '{"Sit into a controlled squat with chest upright","Explode up through the full foot into a vertical jump","Absorb the landing softly straight into the next rep"}', NULL, '2026-12-24 03:26:11.243+00', '2026-12-24 03:26:11.243+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-dbf0015d8e89', 'Butt Kicks', '{hamstrings,calves}', '{quads,glutes}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=FE8oRNknhLs', '{"Jog in place while snapping your heels up toward your glutes","Keep thighs mostly vertical rather than swinging knees forward","Land lightly on the balls of your feet"}', NULL, '2026-12-24 03:26:11.245+00', '2026-12-24 03:26:11.245+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-f10f5585527a', 'Skater Jumps', '{glutes,abductors}', '{quads,calves,adductors}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=Xz27DudBfSs', '{"Push off laterally from one foot to land softly on the other","Hinge slightly at the hips and sweep the trailing leg behind","Stabilize your landing knee before bounding back"}', NULL, '2026-12-24 03:26:11.248+00', '2026-12-24 03:26:11.248+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('0193a8f0-0e00-7000-8000-1ca28b1cd445', 'Bear Crawl', '{abs}', '{quads,frontDelts,chest,triceps}', 'bodyweight', NULL, 'https://www.youtube.com/watch?v=UszhoL7vhZs', '{"Hover your knees an inch off the floor with a flat back","Move opposite hand and foot forward in small, controlled steps","Keep your hips level without swaying side to side"}', NULL, '2026-12-24 03:26:11.25+00', '2026-12-24 03:26:11.25+00', NULL, 'cardio', NULL);
INSERT INTO formfuel."Exercise" VALUES ('01a2a797-f9ce-765f-84c5-9170409275e2', 'Zottman Twist', '{biceps}', '{}', 'dumbbell', NULL, NULL, '{}', '0193a8f0-0d00-7000-8000-0000000000c1', '2026-12-24 10:28:04.686+00', '2026-12-24 10:28:04.686+00', NULL, 'strength', NULL);
INSERT INTO formfuel."Exercise" VALUES ('01a2a799-ea15-7127-927a-528efb1ff50b', 'Zottman Twist', '{biceps}', '{}', 'dumbbell', NULL, NULL, '{}', '0193a8f0-0d00-7000-8000-0000000000c1', '2026-12-24 10:30:11.733+00', '2026-12-24 10:30:11.733+00', NULL, 'strength', NULL);


--
-- Data for Name: ExerciseAvailability; Type: TABLE DATA; Schema: formfuel; Owner: -
--



--
-- Data for Name: FavoriteMeal; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."FavoriteMeal" VALUES ('01a2a62f-54f1-7317-893d-80054ea2659e', '0193a8f0-0d00-7000-8000-0000000000c2', 'Big lunch', 1250, 80.5, 0.0, 0.0, '2026-12-24 03:54:09.556+00', '2026-12-24 03:54:09.521+00', NULL);


--
-- Data for Name: FoodEntry; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."FoodEntry" VALUES ('01a2a62f-3306-7ae3-bd37-8f08202a3c4a', '0193a8f0-0d00-7000-8000-0000000000c2', '2026-12-24', 'White rice × 1½', NULL, 308, 6.8, 67.5, 0.8, '2026-12-24 03:54:00.879+00', '2026-12-24 03:54:02.454+00', '2026-12-24 03:54:02.454+00');
INSERT INTO formfuel."FoodEntry" VALUES ('01a2a62f-4284-7ac1-8cec-10735501d2b4', '0193a8f0-0d00-7000-8000-0000000000c2', '2026-12-24', 'Meal by hand portions', NULL, 265, 50.0, 9.0, 4.0, '2026-12-24 03:54:04.834+00', '2026-12-24 03:54:04.804+00', NULL);
INSERT INTO formfuel."FoodEntry" VALUES ('01a2a62f-4ab7-7548-a8bc-c31f350b2253', '0193a8f0-0d00-7000-8000-0000000000c2', '2026-12-24', 'Big lunch', NULL, 1250, 80.5, 0.0, 0.0, '2026-12-24 03:54:06.938+00', '2026-12-24 03:54:06.903+00', NULL);
INSERT INTO formfuel."FoodEntry" VALUES ('01a2a62f-58e8-77fa-a5ce-3bb816cdea3c', '0193a8f0-0d00-7000-8000-0000000000c2', '2026-12-24', 'Big lunch', NULL, 1250, 80.5, 0.0, 0.0, '2026-12-24 03:54:10.566+00', '2026-12-24 03:54:13.838+00', NULL);
INSERT INTO formfuel."FoodEntry" VALUES ('01a2a62f-6dcf-7ebb-8517-be2b89782f69', '0193a8f0-0d00-7000-8000-0000000000c2', '2026-12-24', 'Big lunch', NULL, 1250, 80.5, 0.0, 0.0, '2026-12-24 03:54:16.712+00', '2026-12-24 03:54:15.887+00', NULL);
INSERT INTO formfuel."FoodEntry" VALUES ('01a2a8c7-fadf-7cc0-aadd-8c276727b174', '0193a8f0-0d00-7000-8000-0000000000c2', '2026-12-25', 'Fried rice', NULL, 520, 15.0, 70.0, 18.0, '2026-12-24 03:59:27.794+00', '2026-12-24 16:00:07.903+00', NULL);


--
-- Data for Name: Gym; Type: TABLE DATA; Schema: formfuel; Owner: -
--



--
-- Data for Name: Invite; Type: TABLE DATA; Schema: formfuel; Owner: -
--



--
-- Data for Name: LoggedSet; Type: TABLE DATA; Schema: formfuel; Owner: -
--



--
-- Data for Name: MealPick; Type: TABLE DATA; Schema: formfuel; Owner: -
--



--
-- Data for Name: Note; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."Note" VALUES ('0193a8f0-0d00-7000-8000-5302df5c86de', '0193a8f0-0d00-7000-8000-0000000000c2', 'session', '0193a8f0-0d00-7000-8000-01a2a8fa7c79', NULL, 'pain', 'knee', NULL, '2026-12-24 16:55:19.583+00', '2026-12-24 16:55:17.881+00', NULL, NULL);


--
-- Data for Name: NutritionCheckIn; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."NutritionCheckIn" VALUES ('01a2a62a-1532-7a83-a62b-70804f611a6f', '0193a8f0-0d00-7000-8000-0000000000c2', '2026-12-24', 'under', true, '2026-12-24 03:48:25.554+00', '2026-12-24 03:48:25.585+00', NULL);


--
-- Data for Name: NutritionSettings; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."NutritionSettings" VALUES ('c8a51939-5c9a-4c7f-a962-2a49411bc150', '0193a8f0-0d00-7000-8000-0000000000c2', '0193a8f0-0d00-7000-8000-0000000000c1', 'full', '2026-12-24 03:48:33.479+00', '2026-12-24 03:48:33.479+00');


--
-- Data for Name: NutritionTarget; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."NutritionTarget" VALUES ('ff969c97-0ff9-433d-bb93-2d9a5e92055d', '0193a8f0-0d00-7000-8000-0000000000c2', '0193a8f0-0d00-7000-8000-0000000000c1', 'training', 2600, 170.0, 300.0, 80.0, '2026-01-01', '2026-12-24 03:48:14.787+00', '0193a8f0-0d00-7000-8000-0000000000c1');
INSERT INTO formfuel."NutritionTarget" VALUES ('a490767b-c130-4fb0-b455-cc6fd9ec7dde', '0193a8f0-0d00-7000-8000-0000000000c2', '0193a8f0-0d00-7000-8000-0000000000c1', 'rest', 2200, 170.0, 200.0, 75.0, '2026-01-01', '2026-12-24 03:48:14.787+00', '0193a8f0-0d00-7000-8000-0000000000c1');


--
-- Data for Name: Plan; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."Plan" VALUES ('01a2a7ad-d5e2-736c-9a52-25753cef6962', '0193a8f0-0d00-7000-8000-0000000000c1', 'Strength base', NULL, false, 2, '2026-12-24 10:51:57.282+00', '2026-12-24 10:52:09.435+00', 'strict', NULL, '{2}', NULL, NULL);
INSERT INTO formfuel."Plan" VALUES ('01a2a783-fbe4-758c-82bb-990aa38a0315', '0193a8f0-0d00-7000-8000-0000000000c1', 'Demo Client''s training', NULL, false, NULL, '2026-12-24 10:06:14.5+00', '2026-12-24 12:06:11.863+00', 'strict', NULL, '{}', '0193a8f0-0d00-7000-8000-0000000000c2', '01a2a7ad-d5e2-736c-9a52-25753cef6962');
INSERT INTO formfuel."Plan" VALUES ('01a2a78b-2d5d-74a9-8554-bfac5b2214e1', '0193a8f0-0d00-7000-8000-0000000000c1', 'My training', NULL, false, NULL, '2026-12-24 10:14:05.917+00', '2026-12-24 10:14:05.912+00', 'strict', NULL, '{}', '0193a8f0-0d00-7000-8000-0000000000c1', NULL);
INSERT INTO formfuel."Plan" VALUES ('0193a8f0-0d00-7000-8000-000000000100', '0193a8f0-0d00-7000-8000-0000000000c1', 'Upper / Lower, 4 days', 'Two upper and two lower days. Add a rep before adding load.', false, 4, '2026-12-24 03:26:11.261+00', '2026-12-24 10:51:48.274+00', 'strict', NULL, '{}', NULL, NULL);


--
-- Data for Name: PlanDay; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."PlanDay" VALUES ('01a2a7f1-ceae-7786-852c-ff34c767869a', '01a2a783-fbe4-758c-82bb-990aa38a0315', 63, 'Mobility', NULL, '{}', '2026-12-24 12:06:11.889+00', '2026-12-24 12:06:11.889+00');
INSERT INTO formfuel."PlanDay" VALUES ('0193a8f0-0d00-7000-8000-000000000200', '0193a8f0-0d00-7000-8000-000000000100', 0, 'Upper A', 'Heavy press and row.', NULL, '2026-12-24 03:26:11.263+00', '2026-12-24 10:51:48.278+00');
INSERT INTO formfuel."PlanDay" VALUES ('0193a8f0-0d00-7000-8000-000000000201', '0193a8f0-0d00-7000-8000-000000000100', 1, 'Lower A', 'Squat focus.', NULL, '2026-12-24 03:26:11.291+00', '2026-12-24 10:51:48.286+00');
INSERT INTO formfuel."PlanDay" VALUES ('0193a8f0-0d00-7000-8000-000000000202', '0193a8f0-0d00-7000-8000-000000000100', 2, 'Upper B', 'Vertical pull and incline press.', NULL, '2026-12-24 03:26:11.31+00', '2026-12-24 10:51:48.295+00');
INSERT INTO formfuel."PlanDay" VALUES ('01a2a7ad-b2d5-723c-9c13-270e7a1bfebb', '0193a8f0-0d00-7000-8000-000000000100', 3, 'Lower B', 'Hinge focus.', NULL, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00');
INSERT INTO formfuel."PlanDay" VALUES ('01a2a78b-2d67-7b09-93ab-dad05f822bc6', '01a2a78b-2d5d-74a9-8554-bfac5b2214e1', 0, 'Solo legs', NULL, '{}', '2026-12-24 10:14:05.928+00', '2026-12-24 10:14:05.928+00');
INSERT INTO formfuel."PlanDay" VALUES ('01a2a7ad-ed00-7491-b2ad-356b921bc15f', '01a2a7ad-d5e2-736c-9a52-25753cef6962', 0, 'Pull', NULL, NULL, '2026-12-24 10:52:03.2+00', '2026-12-24 10:52:09.44+00');
INSERT INTO formfuel."PlanDay" VALUES ('01a2a7ad-de79-7577-9ca2-e54bbda101d2', '01a2a7ad-d5e2-736c-9a52-25753cef6962', 1, 'Push', NULL, NULL, '2026-12-24 10:51:59.481+00', '2026-12-24 10:52:09.442+00');
INSERT INTO formfuel."PlanDay" VALUES ('01a2a7ae-0567-752b-b683-7f2150cc6581', '01a2a7ad-d5e2-736c-9a52-25753cef6962', 2, 'Pull (Copy)', NULL, NULL, '2026-12-24 10:52:09.447+00', '2026-12-24 10:52:09.447+00');
INSERT INTO formfuel."PlanDay" VALUES ('01a2a7ae-1407-745b-8169-06d37ae10c1d', '01a2a783-fbe4-758c-82bb-990aa38a0315', 60, 'Pull', NULL, '{}', '2026-12-24 10:52:13.192+00', '2026-12-24 10:52:13.192+00');
INSERT INTO formfuel."PlanDay" VALUES ('01a2a7ae-1407-7e72-b0d2-5a51bac7514e', '01a2a783-fbe4-758c-82bb-990aa38a0315', 61, 'Push', NULL, '{}', '2026-12-24 10:52:13.192+00', '2026-12-24 10:52:13.192+00');
INSERT INTO formfuel."PlanDay" VALUES ('01a2a7ae-1407-7694-b10b-86a90d82a345', '01a2a783-fbe4-758c-82bb-990aa38a0315', 62, 'Pull (Copy)', NULL, '{}', '2026-12-24 10:52:13.192+00', '2026-12-24 10:52:13.192+00');


--
-- Data for Name: PlanExercise; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ae-1407-7803-abd7-30d355b8ca6f', '01a2a7ae-1407-7e72-b0d2-5a51bac7514e', 0, '0193a8f0-0e00-7000-8000-7c469ef5c7b6', NULL, 90, '{"Shoulder blades pinched and down","Bar touches mid-chest","Press up and slightly back"}', '2026-12-24 10:52:13.194+00', '2026-12-24 10:52:13.194+00', 'duration', 'main', false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2b7-768a-9ce1-07f541d4f9d6', '0193a8f0-0d00-7000-8000-000000000200', 0, '0193a8f0-0e00-7000-8000-7c469ef5c7b6', NULL, 150, '{}', '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2b8-71dd-9c61-32e181b35e57', '0193a8f0-0d00-7000-8000-000000000200', 1, '0193a8f0-0e00-7000-8000-5544880647fe', NULL, 150, '{}', '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2b9-720d-aa30-30f126396db4', '0193a8f0-0d00-7000-8000-000000000200', 2, '0193a8f0-0e00-7000-8000-636177fc41c3', NULL, 90, '{}', '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2bb-76df-829c-ec9ddfb6d2f7', '0193a8f0-0d00-7000-8000-000000000200', 3, '0193a8f0-0e00-7000-8000-0769ca19e320', NULL, 90, '{}', '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2bc-73cc-9443-409417583018', '0193a8f0-0d00-7000-8000-000000000200', 4, '0193a8f0-0e00-7000-8000-228a1b110fdf', NULL, 90, '{}', '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2bf-72ba-b6aa-976ac8c03ed2', '0193a8f0-0d00-7000-8000-000000000201', 0, '0193a8f0-0e00-7000-8000-523cca107576', NULL, 150, '{}', '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2c1-705e-88dd-a75b17fc300d', '0193a8f0-0d00-7000-8000-000000000201', 1, '0193a8f0-0e00-7000-8000-0084cdae9f27', NULL, 150, '{}', '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2c2-779f-a7cb-a8d289501cd7', '0193a8f0-0d00-7000-8000-000000000201', 2, '0193a8f0-0e00-7000-8000-cf4fc285a8c3', NULL, 90, '{}', '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2c3-7245-9e06-117b431164d9', '0193a8f0-0d00-7000-8000-000000000201', 3, '0193a8f0-0e00-7000-8000-6d15f08031ed', NULL, 90, '{}', '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2c5-72a6-b559-acaf38cff009', '0193a8f0-0d00-7000-8000-000000000201', 4, '0193a8f0-0e00-7000-8000-91a0c467b833', NULL, 90, '{}', '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2c7-76df-8853-03006c4f8c81', '0193a8f0-0d00-7000-8000-000000000202', 0, '0193a8f0-0e00-7000-8000-9d5afd54cb3d', NULL, 150, '{}', '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2c9-735a-89f5-01db09a55a33', '0193a8f0-0d00-7000-8000-000000000202', 1, '0193a8f0-0e00-7000-8000-631fa5c0b0ec', NULL, 150, '{}', '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2ca-72ae-a8db-43d14aae9a5d', '0193a8f0-0d00-7000-8000-000000000202', 2, '0193a8f0-0e00-7000-8000-fc4b87639ce4', NULL, 90, '{}', '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2cc-77f9-9714-8f19d9bbb202', '0193a8f0-0d00-7000-8000-000000000202', 3, '0193a8f0-0e00-7000-8000-14281209392c', NULL, 90, '{}', '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2ce-7610-9f2b-7d0f1bcd48cc', '0193a8f0-0d00-7000-8000-000000000202', 4, '0193a8f0-0e00-7000-8000-4ea62e39d2c5', NULL, 90, '{}', '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2d6-777b-a863-eddf1f1c0aa4', '01a2a7ad-b2d5-723c-9c13-270e7a1bfebb', 0, '0193a8f0-0e00-7000-8000-fab4946ca368', NULL, 150, '{}', '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2d9-734d-9653-5b032471ef84', '01a2a7ad-b2d5-723c-9c13-270e7a1bfebb', 1, '0193a8f0-0e00-7000-8000-8a850ce64c05', NULL, 150, '{}', '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2da-71d5-a5c6-d6ce82344e1a', '01a2a7ad-b2d5-723c-9c13-270e7a1bfebb', 2, '0193a8f0-0e00-7000-8000-be9b94d3dd8f', NULL, 90, '{}', '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2db-73c2-9352-885bc9adf7d7', '01a2a7ad-b2d5-723c-9c13-270e7a1bfebb', 3, '0193a8f0-0e00-7000-8000-ff07ef0e7478', NULL, 90, '{}', '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ad-b2dc-723c-b632-9e3960185e2e', '01a2a7ad-b2d5-723c-9c13-270e7a1bfebb', 4, '0193a8f0-0e00-7000-8000-1dd534109ff8', NULL, 90, '{}', '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL, NULL, false);
INSERT INTO formfuel."PlanExercise" VALUES ('01a2a7ae-0562-7656-8910-eaf14447a8c8', '01a2a7ad-de79-7577-9ca2-e54bbda101d2', 0, '0193a8f0-0e00-7000-8000-7c469ef5c7b6', NULL, 90, '{"Shoulder blades pinched and down","Bar touches mid-chest","Press up and slightly back"}', '2026-12-24 10:52:09.442+00', '2026-12-24 10:52:09.442+00', 'reps_load', 'main', false);


--
-- Data for Name: PlanSet; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2b7-768a-9ce1-0a5acde0c71c', '01a2a7ad-b2b7-768a-9ce1-07f541d4f9d6', 0, 'warmup', 8, 8, NULL, NULL, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2b7-768a-9ce1-0f341801aa4b', '01a2a7ad-b2b7-768a-9ce1-07f541d4f9d6', 1, 'working', 5, 8, NULL, 2, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2b7-768a-9ce1-12e2fd5a13a8', '01a2a7ad-b2b7-768a-9ce1-07f541d4f9d6', 2, 'working', 5, 8, NULL, 2, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2b7-768a-9ce1-174574c3afc5', '01a2a7ad-b2b7-768a-9ce1-07f541d4f9d6', 3, 'working', 5, 8, NULL, 2, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2b8-71dd-9c61-36b1dc85c35a', '01a2a7ad-b2b8-71dd-9c61-32e181b35e57', 0, 'warmup', 8, 8, NULL, NULL, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2b8-71dd-9c61-39bb9da529be', '01a2a7ad-b2b8-71dd-9c61-32e181b35e57', 1, 'working', 6, 10, NULL, 2, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2b8-71dd-9c61-3e140f64ccb9', '01a2a7ad-b2b8-71dd-9c61-32e181b35e57', 2, 'working', 6, 10, NULL, 2, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2b8-71dd-9c61-43ad0d51822d', '01a2a7ad-b2b8-71dd-9c61-32e181b35e57', 3, 'working', 6, 10, NULL, 2, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2ba-7707-adbd-2378048c7be4', '01a2a7ad-b2b9-720d-aa30-30f126396db4', 0, 'working', 8, 12, NULL, 1, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2ba-7707-adbd-24c299de449c', '01a2a7ad-b2b9-720d-aa30-30f126396db4', 1, 'working', 8, 12, NULL, 1, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2ba-7707-adbd-294d6cf0bf1f', '01a2a7ad-b2b9-720d-aa30-30f126396db4', 2, 'working', 8, 12, NULL, 1, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2bb-76df-829c-f337c54f93a9', '01a2a7ad-b2bb-76df-829c-ec9ddfb6d2f7', 0, 'working', 10, 12, NULL, 1, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2bb-76df-829c-f71530dc2024', '01a2a7ad-b2bb-76df-829c-ec9ddfb6d2f7', 1, 'working', 10, 12, NULL, 1, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2bb-76df-829c-f8970c076e3c', '01a2a7ad-b2bb-76df-829c-ec9ddfb6d2f7', 2, 'working', 10, 12, NULL, 1, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2bc-73cc-9443-443964e3e87b', '01a2a7ad-b2bc-73cc-9443-409417583018', 0, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2bc-73cc-9443-4bfdced9c313', '01a2a7ad-b2bc-73cc-9443-409417583018', 1, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2bc-73cc-9443-4cbee0e29741', '01a2a7ad-b2bc-73cc-9443-409417583018', 2, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.278+00', '2026-12-24 10:51:48.278+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c0-717e-84a0-46f1490f9c24', '01a2a7ad-b2bf-72ba-b6aa-976ac8c03ed2', 0, 'warmup', 8, 8, NULL, NULL, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c0-717e-84a0-49ab09e399f3', '01a2a7ad-b2bf-72ba-b6aa-976ac8c03ed2', 1, 'working', 5, 8, NULL, 2, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c0-717e-84a0-4c7e2360b6f2', '01a2a7ad-b2bf-72ba-b6aa-976ac8c03ed2', 2, 'working', 5, 8, NULL, 2, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c0-717e-84a0-5047252dd3cc', '01a2a7ad-b2bf-72ba-b6aa-976ac8c03ed2', 3, 'working', 5, 8, NULL, 2, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c2-779f-a7cb-9819c8ac1a82', '01a2a7ad-b2c1-705e-88dd-a75b17fc300d', 0, 'warmup', 8, 8, NULL, NULL, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c2-779f-a7cb-9fe6bf10352e', '01a2a7ad-b2c1-705e-88dd-a75b17fc300d', 1, 'working', 6, 10, NULL, 2, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c2-779f-a7cb-a2adf0db0496', '01a2a7ad-b2c1-705e-88dd-a75b17fc300d', 2, 'working', 6, 10, NULL, 2, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c2-779f-a7cb-a67d567d6655', '01a2a7ad-b2c1-705e-88dd-a75b17fc300d', 3, 'working', 6, 10, NULL, 2, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c3-7245-9e06-0451bafe3452', '01a2a7ad-b2c2-779f-a7cb-a8d289501cd7', 0, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c3-7245-9e06-08601a3b6e82', '01a2a7ad-b2c2-779f-a7cb-a8d289501cd7', 1, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c3-7245-9e06-0f86a15bcd5e', '01a2a7ad-b2c2-779f-a7cb-a8d289501cd7', 2, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c4-73b0-bb0c-5434b15edea9', '01a2a7ad-b2c3-7245-9e06-117b431164d9', 0, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c4-73b0-bb0c-5bb00e16b34f', '01a2a7ad-b2c3-7245-9e06-117b431164d9', 1, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c4-73b0-bb0c-5f0af5b7cc23', '01a2a7ad-b2c3-7245-9e06-117b431164d9', 2, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c5-72a6-b559-b156c532d67b', '01a2a7ad-b2c5-72a6-b559-acaf38cff009', 0, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c5-72a6-b559-b6323e74b6de', '01a2a7ad-b2c5-72a6-b559-acaf38cff009', 1, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c5-72a6-b559-b9fcd965494f', '01a2a7ad-b2c5-72a6-b559-acaf38cff009', 2, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.286+00', '2026-12-24 10:51:48.286+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c8-739a-8931-6f7da00a8308', '01a2a7ad-b2c7-76df-8853-03006c4f8c81', 0, 'warmup', 8, 8, NULL, NULL, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c8-739a-8931-72e232bbabeb', '01a2a7ad-b2c7-76df-8853-03006c4f8c81', 1, 'working', 6, 10, NULL, 2, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c8-739a-8931-766114f1b61a', '01a2a7ad-b2c7-76df-8853-03006c4f8c81', 2, 'working', 6, 10, NULL, 2, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c8-739a-8931-7a69fd84f5e9', '01a2a7ad-b2c7-76df-8853-03006c4f8c81', 3, 'working', 6, 10, NULL, 2, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c9-735a-89f5-04235faf6be0', '01a2a7ad-b2c9-735a-89f5-01db09a55a33', 0, 'warmup', 8, 8, NULL, NULL, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c9-735a-89f5-084692f3715a', '01a2a7ad-b2c9-735a-89f5-01db09a55a33', 1, 'working', 8, 12, NULL, 2, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c9-735a-89f5-0c94b21016a9', '01a2a7ad-b2c9-735a-89f5-01db09a55a33', 2, 'working', 8, 12, NULL, 2, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2c9-735a-89f5-10dd4745dc30', '01a2a7ad-b2c9-735a-89f5-01db09a55a33', 3, 'working', 8, 12, NULL, 2, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2cb-7348-ad29-db3e20689d4e', '01a2a7ad-b2ca-72ae-a8db-43d14aae9a5d', 0, 'working', 10, 12, NULL, 1, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2cb-7348-ad29-dca2e112edc4', '01a2a7ad-b2ca-72ae-a8db-43d14aae9a5d', 1, 'working', 10, 12, NULL, 1, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2cb-7348-ad29-e0c3b936e991', '01a2a7ad-b2ca-72ae-a8db-43d14aae9a5d', 2, 'working', 10, 12, NULL, 1, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2cd-735f-804f-03aab338fc23', '01a2a7ad-b2cc-77f9-9714-8f19d9bbb202', 0, 'working', 12, 20, NULL, 1, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2cd-735f-804f-04bc40f51078', '01a2a7ad-b2cc-77f9-9714-8f19d9bbb202', 1, 'working', 12, 20, NULL, 1, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2cd-735f-804f-08beec8c26dc', '01a2a7ad-b2cc-77f9-9714-8f19d9bbb202', 2, 'working', 12, 20, NULL, 1, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2ce-7610-9f2b-83ab0a03f896', '01a2a7ad-b2ce-7610-9f2b-7d0f1bcd48cc', 0, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2ce-7610-9f2b-869a356f419f', '01a2a7ad-b2ce-7610-9f2b-7d0f1bcd48cc', 1, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2ce-7610-9f2b-8bcb7c3bfa5e', '01a2a7ad-b2ce-7610-9f2b-7d0f1bcd48cc', 2, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.295+00', '2026-12-24 10:51:48.295+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2d8-76e8-aa8f-f1088d84f8f2', '01a2a7ad-b2d6-777b-a863-eddf1f1c0aa4', 0, 'warmup', 8, 8, NULL, NULL, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2d8-76e8-aa8f-f7684257dd8a', '01a2a7ad-b2d6-777b-a863-eddf1f1c0aa4', 1, 'working', 3, 6, NULL, 2, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2d8-76e8-aa8f-fbe1ad337c17', '01a2a7ad-b2d6-777b-a863-eddf1f1c0aa4', 2, 'working', 3, 6, NULL, 2, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2d8-76e8-aa8f-fd393981e6a7', '01a2a7ad-b2d6-777b-a863-eddf1f1c0aa4', 3, 'working', 3, 6, NULL, 2, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2d9-734d-9653-5cb248565b1a', '01a2a7ad-b2d9-734d-9653-5b032471ef84', 0, 'warmup', 8, 8, NULL, NULL, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2d9-734d-9653-63d67d320677', '01a2a7ad-b2d9-734d-9653-5b032471ef84', 1, 'working', 8, 12, NULL, 2, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2d9-734d-9653-66e10799f2ed', '01a2a7ad-b2d9-734d-9653-5b032471ef84', 2, 'working', 8, 12, NULL, 2, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2d9-734d-9653-686f3b2fda1b', '01a2a7ad-b2d9-734d-9653-5b032471ef84', 3, 'working', 8, 12, NULL, 2, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2da-71d5-a5c6-daeebfad2d6f', '01a2a7ad-b2da-71d5-a5c6-d6ce82344e1a', 0, 'working', 8, 12, NULL, 1, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2da-71d5-a5c6-de5e97696366', '01a2a7ad-b2da-71d5-a5c6-d6ce82344e1a', 1, 'working', 8, 12, NULL, 1, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2da-71d5-a5c6-e1a714f2f046', '01a2a7ad-b2da-71d5-a5c6-d6ce82344e1a', 2, 'working', 8, 12, NULL, 1, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2db-73c2-9352-8f98cc94ac75', '01a2a7ad-b2db-73c2-9352-885bc9adf7d7', 0, 'working', 12, 15, NULL, 1, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2db-73c2-9352-9066369fa3b9', '01a2a7ad-b2db-73c2-9352-885bc9adf7d7', 1, 'working', 12, 15, NULL, 1, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2db-73c2-9352-96c4647212ca', '01a2a7ad-b2db-73c2-9352-885bc9adf7d7', 2, 'working', 12, 15, NULL, 1, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2dd-74b7-b8c0-494a4205dd7e', '01a2a7ad-b2dc-723c-b632-9e3960185e2e', 0, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2dd-74b7-b8c0-4f5e526ee72a', '01a2a7ad-b2dc-723c-b632-9e3960185e2e', 1, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ad-b2dd-74b7-b8c0-5029f33480a8', '01a2a7ad-b2dc-723c-b632-9e3960185e2e', 2, 'working', 10, 15, NULL, 1, '2026-12-24 10:51:48.309+00', '2026-12-24 10:51:48.309+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ae-140b-73e9-bcfa-39a7d53b9366', '01a2a7ae-1407-7803-abd7-30d355b8ca6f', 0, 'working', 6, 8, NULL, NULL, '2026-12-24 10:52:13.195+00', '2026-12-24 10:52:13.195+00', 3540);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ae-140b-73e9-bcfa-3f9a8d3c300b', '01a2a7ae-1407-7803-abd7-30d355b8ca6f', 1, 'working', 6, 8, NULL, NULL, '2026-12-24 10:52:13.195+00', '2026-12-24 10:52:13.195+00', 3540);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ae-140b-73e9-bcfa-42a0a277a6e6', '01a2a7ae-1407-7803-abd7-30d355b8ca6f', 2, 'working', 6, 8, NULL, NULL, '2026-12-24 10:52:13.195+00', '2026-12-24 10:52:13.195+00', 3540);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ae-140b-73e9-bcfa-447793d089bd', '01a2a7ae-1407-7803-abd7-30d355b8ca6f', 3, 'working', 6, 8, NULL, NULL, '2026-12-24 10:52:13.195+00', '2026-12-24 10:52:13.195+00', 3540);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ae-0565-72bf-8aa7-e125fcf8a181', '01a2a7ae-0562-7656-8910-eaf14447a8c8', 0, 'working', 6, 8, NULL, NULL, '2026-12-24 10:52:09.442+00', '2026-12-24 10:52:09.442+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ae-0566-72b7-8d7f-7d0905554b65', '01a2a7ae-0562-7656-8910-eaf14447a8c8', 1, 'working', 6, 8, NULL, NULL, '2026-12-24 10:52:09.442+00', '2026-12-24 10:52:09.442+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ae-0566-72b7-8d7f-80d1e70da74c', '01a2a7ae-0562-7656-8910-eaf14447a8c8', 2, 'working', 6, 8, NULL, NULL, '2026-12-24 10:52:09.442+00', '2026-12-24 10:52:09.442+00', NULL);
INSERT INTO formfuel."PlanSet" VALUES ('01a2a7ae-0566-72b7-8d7f-8689aab927b7', '01a2a7ae-0562-7656-8910-eaf14447a8c8', 3, 'working', 6, 8, NULL, NULL, '2026-12-24 10:52:09.442+00', '2026-12-24 10:52:09.442+00', NULL);


--
-- Data for Name: PushDevice; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."PushDevice" VALUES ('ExponentPushToken[web-test]', '0193a8f0-0d00-7000-8000-0000000000c1', '2026-12-24 16:55:31.817+00', '2026-12-24 16:55:31.818+00', '2026-12-24 16:55:31.817+00');


--
-- Data for Name: ScheduledWorkout; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."ScheduledWorkout" VALUES ('01a2a7ae-13ec-7967-88a4-1e999fb0b35e', '01a2a783-fbed-778a-8821-b678c1a0ee07', '01a2a7ae-1407-7e72-b0d2-5a51bac7514e', 'Push', '2026-12-25', '2026-12-24 10:52:13.197+00', NULL);
INSERT INTO formfuel."ScheduledWorkout" VALUES ('01a2a7ae-13ec-7a40-a6bb-f2b6529bed99', '01a2a783-fbed-778a-8821-b678c1a0ee07', '01a2a7ae-1407-745b-8169-06d37ae10c1d', 'Pull', '2026-12-29', '2026-12-24 10:52:13.197+00', NULL);
INSERT INTO formfuel."ScheduledWorkout" VALUES ('01a2a7ae-13ec-7901-8a5f-0432c334dc00', '01a2a783-fbed-778a-8821-b678c1a0ee07', '01a2a7ae-1407-7694-b10b-86a90d82a345', 'Pull (Copy)', '2027-01-12', '2026-12-24 10:52:13.197+00', NULL);


--
-- Data for Name: User; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."User" VALUES ('0193a8f0-0d00-7000-8000-0000000000c2', 'Demo Client', 'kg', 'en', false, '2026-12-24 03:25:48.151+00', '2026-12-24 03:26:11.256+00', false, NULL, NULL, NULL);
INSERT INTO formfuel."User" VALUES ('0193a8f0-0d00-7000-8000-0000000000c3', 'Maria de la Cruz-Santos Villanueva', 'kg', 'en', false, '2026-12-24 06:55:20.445+00', '2026-12-24 06:55:20.445+00', false, NULL, NULL, NULL);
INSERT INTO formfuel."User" VALUES ('0193a8f0-0d00-7000-8000-0000000000c4', '', 'kg', 'en', false, '2026-12-24 06:55:20.445+00', '2026-12-24 06:55:20.445+00', false, NULL, NULL, NULL);
INSERT INTO formfuel."User" VALUES ('0193a8f0-0d00-7000-8000-0000000000c1', 'Demo Coach', 'kg', 'en', true, '2026-12-24 03:26:11.255+00', '2026-12-24 16:55:21.408+00', true, NULL, '2026-12-24 16:55:19.583+00', '0193a8f0-0d00-7000-8000-0000000000c1');


--
-- Data for Name: WeeklyTargetChange; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."WeeklyTargetChange" VALUES ('01a2a783-fbf2-71fb-88ff-bc006aad0923', '0193a8f0-0d00-7000-8000-0000000000c2', NULL, '2026-12-24', '2026-12-24 10:06:14.514+00', '0193a8f0-0d00-7000-8000-0000000000c1');
INSERT INTO formfuel."WeeklyTargetChange" VALUES ('01a2a78b-2d62-71ca-8ab7-c31a420d7d0a', '0193a8f0-0d00-7000-8000-0000000000c1', NULL, '2026-12-24', '2026-12-24 10:14:05.922+00', '0193a8f0-0d00-7000-8000-0000000000c1');


--
-- Data for Name: WorkoutSession; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel."WorkoutSession" VALUES ('0193a8f0-0d00-7000-8000-01a2a8fa7c79', '0193a8f0-0d00-7000-8000-0000000000c2', NULL, NULL, 'Push', '2026-12-24 16:55:17.881+00', '2026-12-24 16:55:17.881+00', NULL, NULL, '2026-12-24 16:55:19.573+00', '2026-12-24 16:55:17.881+00', NULL, '2026-12-25', NULL, '2026-12-24 16:55:19.575+00');


--
-- Data for Name: _prisma_migrations; Type: TABLE DATA; Schema: formfuel; Owner: -
--

INSERT INTO formfuel._prisma_migrations VALUES ('7f6b568c-7992-42e9-8767-bbcb21ba4d91', '6020bb3838b677fcc95240cc5a9698c1a822581aa4b1c377efe09f157e61fa8b', '2026-12-24 03:25:20.247302+00', '20261206060000_set_duration', NULL, NULL, '2026-12-24 03:25:20.240025+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('315ddcc3-8652-4595-bf61-a14ead79692a', 'b649774f57228ce3ef083b50c4f7920c3f71552aa7c80d6e5868ab62e3998c64', '2026-12-24 03:25:20.158788+00', '20261129100000_init', NULL, NULL, '2026-12-24 03:25:20.06859+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('de2735eb-5760-41b8-9f83-4ba483e01ae6', 'e98d8d48f1512628169e2a8aafe3352303a202d8ee43abd4d65e27b1f3778c0b', '2026-12-24 03:25:20.16834+00', '20261129100100_checks', NULL, NULL, '2026-12-24 03:25:20.159434+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('add4c4be-5663-4eee-97f6-7de12b9130c6', 'e57d3d8fe1fc7a0caa983a22d507baa6f23d804b518d291e836f8a9af7587f59', '2026-12-24 03:25:20.176976+00', '20261129100200_enable_rls', NULL, NULL, '2026-12-24 03:25:20.168966+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('468c925a-1130-4dcc-ab99-c6971a54c0f0', 'f6ce1db211c074bd9dabfa5a0a59ef8a90efb37268865e0b17ae9dd528041952', '2026-12-24 03:25:20.250784+00', '20261206090000_plan_exercise_section', NULL, NULL, '2026-12-24 03:25:20.248215+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('c5b52436-200b-4ca3-9f44-eb8eef6c4f80', '286c027595ec137c644ef3277a97f2e8813d37986b4ac42f0492724f5ec8f8da', '2026-12-24 03:25:20.184557+00', '20261129110000_local_dates', NULL, NULL, '2026-12-24 03:25:20.177801+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('deae0287-0a0e-496f-afa6-95c4ace34a95', 'b94eedeea56b885158611cfe09dd85e4b3ceed98fe8693d7f475bd33c79e0c31', '2026-12-24 03:25:20.187143+00', '20261129150000_invite_client_name', NULL, NULL, '2026-12-24 03:25:20.185205+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('3eb93404-e6af-46e8-90bc-b05bc0d95b39', '298170918aa15bd6d011e4b5014a8e337931d2d4ea37fb371182ee500c7e1efa', '2026-12-24 03:25:20.328042+00', '20261212150000_gyms', NULL, NULL, '2026-12-24 03:25:20.317799+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('31a77a6b-a0ae-43eb-93e6-c9d819c9069a', '17f5d766fb2ea013f5e60ae6c14092bca43ac7e2bee886aeeb0880c83396e58f', '2026-12-24 03:25:20.190017+00', '20261130010000_favorite_meal_sync', NULL, NULL, '2026-12-24 03:25:20.187514+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('f51b162c-7981-42ab-9e49-80f33d3268c6', '81044923d32fb18ea32ba09245df2de4bc9185ab5d745ec8ec19162ea70b18fa', '2026-12-24 03:25:20.25321+00', '20261206120000_scheduled_original_date', NULL, NULL, '2026-12-24 03:25:20.251306+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('065dd023-9680-4fba-b0f7-85f6a7c80f55', '3861e33ec8a54321178624277da0d837656364947ebe86cf97010dc4dbf9b84e', '2026-12-24 03:25:20.192827+00', '20261130060000_self_coached', NULL, NULL, '2026-12-24 03:25:20.190712+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('25931208-4e5d-42b1-991e-ccce15bcb82e', '4062c24d7f0984b271b7ac8ba2bd008e1d87e2dc8a16ec4db9f252f1c29e6f6d', '2026-12-24 03:25:20.195168+00', '20261201120000_note_subject_name', NULL, NULL, '2026-12-24 03:25:20.193265+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('7ae665c7-593e-4b15-af76-85d85e59edf9', '6a725204476b3fb2f0aaedd14aed89a8ccb7e9ede1d87bf4d8105a1c84ba43e8', '2026-12-24 03:25:20.20377+00', '20261201180000_weekly_target_history', NULL, NULL, '2026-12-24 03:25:20.196283+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('0b84b879-ef7a-4fc6-9fc6-f679332bc5aa', '5d507f0e787d28fad5660cba44baf698132740fe5d903adb2371566bd17a7144', '2026-12-24 03:25:20.258559+00', '20261206150000_inbox_seen_at', NULL, NULL, '2026-12-24 03:25:20.253654+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('ea0f203f-8016-4d5f-b7d8-69fd3ea728b2', '8d8e6cd027a4cf7de46399dbc567a34d8f0e247bcd4a24931857f15d721511d5', '2026-12-24 03:25:20.217904+00', '20261202060000_calendar_schedule', NULL, NULL, '2026-12-24 03:25:20.204525+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('79247341-4419-4a71-bde7-07dbde39024a', '6c786f739af861c9234bf41050f27a0b7a523ff10a1ba5035631d3f8a3c18b4c', '2026-12-24 03:25:20.234169+00', '20261202120000_program_blocks', NULL, NULL, '2026-12-24 03:25:20.218563+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('8d4e4b3f-e6e1-4a4a-a844-e3d511fa1e8f', '160e1808964cbc2ed037cba68f38432fbf59fa1e05fec3eb03def5016e9fa8a9', '2026-12-24 03:25:20.236601+00', '20261205150000_exercise_animation_clip', NULL, NULL, '2026-12-24 03:25:20.234684+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('44cc9e57-98f4-4726-9975-0edc863e83ea', 'ad0fabc33e522b423badeee089101c52249f7ba3f34b6e07dbbdef854eee324c', '2026-12-24 03:25:20.266671+00', '20261207090000_coach_profile', NULL, NULL, '2026-12-24 03:25:20.259244+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('55946d9b-51e9-46e5-a1fc-7a0dda8e5974', 'f9ea9f6857917a99fcdfb1d00af8e5f7f0f04f69cbbe7d24cc2a34c2bacacd17', '2026-12-24 03:25:20.23919+00', '20261206050000_exercise_category', NULL, NULL, '2026-12-24 03:25:20.237224+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('f2cea6a5-47ef-42bb-b204-f1967eaece62', 'e741ba34eaac0b7dfc933ea2ec70fa629bbbbd84a33636a1163d74ca13ae354a', '2026-12-24 03:25:20.331563+00', '20261222140000_exercise_retired', NULL, NULL, '2026-12-24 03:25:20.329077+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('23e9c2b9-4a0b-4faa-9be9-90192a4ceb8b', '748e9939f6cab2fe4aa86f3882774197f4de77f1bdac2b6e591336fdc5b6a63b', '2026-12-24 03:25:20.276431+00', '20261208140000_exercise_availability', NULL, NULL, '2026-12-24 03:25:20.267709+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('04f9f7ab-3ffb-4f61-9db0-e70441871d8f', '51921bd0fdc9614c707d27c89ac65bb7ffbc67f0acf98316e92623bbbbc44fef', '2026-12-24 03:25:20.279672+00', '20261208160000_plan_exercise_active_rest', NULL, NULL, '2026-12-24 03:25:20.277402+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('240b46f5-6d63-42f6-9699-01e9f7dc4919', '749e2c133a1d7bc82e0a4fe0e64e0bfa3e5020a11af832a78dcf1c489928b558', '2026-12-24 16:48:52.640893+00', '20261225090000_push_devices', NULL, NULL, '2026-12-24 16:48:52.613679+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('6260ebd8-5475-4737-ac2f-63e4d6e57342', '7a5315d1e7bb7e08d9ec89a9491374b0e7742efd4b6b36ee777d1322b76b9ae7', '2026-12-24 03:25:20.299645+00', '20261209020000_coach_switch', NULL, NULL, '2026-12-24 03:25:20.280329+00', 1);
INSERT INTO formfuel._prisma_migrations VALUES ('fb91465f-0830-4261-a52a-a02b1026d826', '3e9a49065e758b28b7fdc441cc62f3c9ad652a74960514213aa07307e030cf61', '2026-12-24 03:25:20.317237+00', '20261212130000_effortless_nutrition', NULL, NULL, '2026-12-24 03:25:20.300098+00', 1);


--
-- Name: Assignment Assignment_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Assignment"
    ADD CONSTRAINT "Assignment_pkey" PRIMARY KEY (id);


--
-- Name: CoachClient CoachClient_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."CoachClient"
    ADD CONSTRAINT "CoachClient_pkey" PRIMARY KEY (id);


--
-- Name: CoachProfile CoachProfile_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."CoachProfile"
    ADD CONSTRAINT "CoachProfile_pkey" PRIMARY KEY ("userId");


--
-- Name: ExerciseAvailability ExerciseAvailability_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."ExerciseAvailability"
    ADD CONSTRAINT "ExerciseAvailability_pkey" PRIMARY KEY ("clientId", "exerciseId");


--
-- Name: Exercise Exercise_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Exercise"
    ADD CONSTRAINT "Exercise_pkey" PRIMARY KEY (id);


--
-- Name: FavoriteMeal FavoriteMeal_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."FavoriteMeal"
    ADD CONSTRAINT "FavoriteMeal_pkey" PRIMARY KEY (id);


--
-- Name: FoodEntry FoodEntry_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."FoodEntry"
    ADD CONSTRAINT "FoodEntry_pkey" PRIMARY KEY (id);


--
-- Name: Gym Gym_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Gym"
    ADD CONSTRAINT "Gym_pkey" PRIMARY KEY (id);


--
-- Name: Invite Invite_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Invite"
    ADD CONSTRAINT "Invite_pkey" PRIMARY KEY (id);


--
-- Name: LoggedSet LoggedSet_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."LoggedSet"
    ADD CONSTRAINT "LoggedSet_pkey" PRIMARY KEY (id);


--
-- Name: MealPick MealPick_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."MealPick"
    ADD CONSTRAINT "MealPick_pkey" PRIMARY KEY (id);


--
-- Name: Note Note_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Note"
    ADD CONSTRAINT "Note_pkey" PRIMARY KEY (id);


--
-- Name: NutritionCheckIn NutritionCheckIn_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."NutritionCheckIn"
    ADD CONSTRAINT "NutritionCheckIn_pkey" PRIMARY KEY (id);


--
-- Name: NutritionSettings NutritionSettings_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."NutritionSettings"
    ADD CONSTRAINT "NutritionSettings_pkey" PRIMARY KEY (id);


--
-- Name: NutritionTarget NutritionTarget_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."NutritionTarget"
    ADD CONSTRAINT "NutritionTarget_pkey" PRIMARY KEY (id);


--
-- Name: PlanDay PlanDay_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."PlanDay"
    ADD CONSTRAINT "PlanDay_pkey" PRIMARY KEY (id);


--
-- Name: PlanExercise PlanExercise_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."PlanExercise"
    ADD CONSTRAINT "PlanExercise_pkey" PRIMARY KEY (id);


--
-- Name: PlanSet PlanSet_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."PlanSet"
    ADD CONSTRAINT "PlanSet_pkey" PRIMARY KEY (id);


--
-- Name: Plan Plan_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Plan"
    ADD CONSTRAINT "Plan_pkey" PRIMARY KEY (id);


--
-- Name: PushDevice PushDevice_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."PushDevice"
    ADD CONSTRAINT "PushDevice_pkey" PRIMARY KEY (token);


--
-- Name: ScheduledWorkout ScheduledWorkout_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."ScheduledWorkout"
    ADD CONSTRAINT "ScheduledWorkout_pkey" PRIMARY KEY (id);


--
-- Name: User User_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."User"
    ADD CONSTRAINT "User_pkey" PRIMARY KEY (id);


--
-- Name: WeeklyTargetChange WeeklyTargetChange_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."WeeklyTargetChange"
    ADD CONSTRAINT "WeeklyTargetChange_pkey" PRIMARY KEY (id);


--
-- Name: WorkoutSession WorkoutSession_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."WorkoutSession"
    ADD CONSTRAINT "WorkoutSession_pkey" PRIMARY KEY (id);


--
-- Name: _prisma_migrations _prisma_migrations_pkey; Type: CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel._prisma_migrations
    ADD CONSTRAINT _prisma_migrations_pkey PRIMARY KEY (id);


--
-- Name: Assignment_clientId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Assignment_clientId_idx" ON formfuel."Assignment" USING btree ("clientId");


--
-- Name: Assignment_coachId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Assignment_coachId_idx" ON formfuel."Assignment" USING btree ("coachId");


--
-- Name: Assignment_one_active_per_coach; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE UNIQUE INDEX "Assignment_one_active_per_coach" ON formfuel."Assignment" USING btree ("clientId", "coachId") WHERE (("endedAt" IS NULL) AND (NOT queued));


--
-- Name: Assignment_planId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Assignment_planId_idx" ON formfuel."Assignment" USING btree ("planId");


--
-- Name: CoachClient_clientId_status_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "CoachClient_clientId_status_idx" ON formfuel."CoachClient" USING btree ("clientId", status);


--
-- Name: CoachClient_coachId_status_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "CoachClient_coachId_status_idx" ON formfuel."CoachClient" USING btree ("coachId", status);


--
-- Name: CoachClient_one_active_link; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE UNIQUE INDEX "CoachClient_one_active_link" ON formfuel."CoachClient" USING btree ("coachId", "clientId") WHERE (status = 'active'::formfuel."CoachClientStatus");


--
-- Name: ExerciseAvailability_exerciseId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "ExerciseAvailability_exerciseId_idx" ON formfuel."ExerciseAvailability" USING btree ("exerciseId");


--
-- Name: Exercise_ownerCoachId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Exercise_ownerCoachId_idx" ON formfuel."Exercise" USING btree ("ownerCoachId");


--
-- Name: FavoriteMeal_clientId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "FavoriteMeal_clientId_idx" ON formfuel."FavoriteMeal" USING btree ("clientId");


--
-- Name: FoodEntry_clientId_localDate_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "FoodEntry_clientId_localDate_idx" ON formfuel."FoodEntry" USING btree ("clientId", "localDate");


--
-- Name: Gym_userId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Gym_userId_idx" ON formfuel."Gym" USING btree ("userId");


--
-- Name: Invite_coachId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Invite_coachId_idx" ON formfuel."Invite" USING btree ("coachId");


--
-- Name: Invite_tokenHash_key; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE UNIQUE INDEX "Invite_tokenHash_key" ON formfuel."Invite" USING btree ("tokenHash");


--
-- Name: LoggedSet_exerciseId_completedAt_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "LoggedSet_exerciseId_completedAt_idx" ON formfuel."LoggedSet" USING btree ("exerciseId", "completedAt");


--
-- Name: LoggedSet_sessionId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "LoggedSet_sessionId_idx" ON formfuel."LoggedSet" USING btree ("sessionId");


--
-- Name: LoggedSet_swappedFromExerciseId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "LoggedSet_swappedFromExerciseId_idx" ON formfuel."LoggedSet" USING btree ("swappedFromExerciseId");


--
-- Name: MealPick_clientId_coachId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "MealPick_clientId_coachId_idx" ON formfuel."MealPick" USING btree ("clientId", "coachId");


--
-- Name: MealPick_coachId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "MealPick_coachId_idx" ON formfuel."MealPick" USING btree ("coachId");


--
-- Name: Note_authorId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Note_authorId_idx" ON formfuel."Note" USING btree ("authorId");


--
-- Name: Note_subject_subjectId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Note_subject_subjectId_idx" ON formfuel."Note" USING btree (subject, "subjectId");


--
-- Name: NutritionCheckIn_clientId_localDate_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "NutritionCheckIn_clientId_localDate_idx" ON formfuel."NutritionCheckIn" USING btree ("clientId", "localDate");


--
-- Name: NutritionSettings_clientId_coachId_key; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE UNIQUE INDEX "NutritionSettings_clientId_coachId_key" ON formfuel."NutritionSettings" USING btree ("clientId", "coachId");


--
-- Name: NutritionSettings_coachId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "NutritionSettings_coachId_idx" ON formfuel."NutritionSettings" USING btree ("coachId");


--
-- Name: NutritionTarget_clientId_coachId_dayType_effectiveFrom_key; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE UNIQUE INDEX "NutritionTarget_clientId_coachId_dayType_effectiveFrom_key" ON formfuel."NutritionTarget" USING btree ("clientId", "coachId", "dayType", "effectiveFrom");


--
-- Name: NutritionTarget_coachId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "NutritionTarget_coachId_idx" ON formfuel."NutritionTarget" USING btree ("coachId");


--
-- Name: NutritionTarget_setById_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "NutritionTarget_setById_idx" ON formfuel."NutritionTarget" USING btree ("setById");


--
-- Name: PlanDay_planId_position_key; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE UNIQUE INDEX "PlanDay_planId_position_key" ON formfuel."PlanDay" USING btree ("planId", "position");


--
-- Name: PlanExercise_exerciseId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "PlanExercise_exerciseId_idx" ON formfuel."PlanExercise" USING btree ("exerciseId");


--
-- Name: PlanExercise_planDayId_position_key; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE UNIQUE INDEX "PlanExercise_planDayId_position_key" ON formfuel."PlanExercise" USING btree ("planDayId", "position");


--
-- Name: PlanSet_planExerciseId_position_key; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE UNIQUE INDEX "PlanSet_planExerciseId_position_key" ON formfuel."PlanSet" USING btree ("planExerciseId", "position");


--
-- Name: Plan_ownerId_isTemplate_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Plan_ownerId_isTemplate_idx" ON formfuel."Plan" USING btree ("ownerId", "isTemplate");


--
-- Name: Plan_sourcePlanId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "Plan_sourcePlanId_idx" ON formfuel."Plan" USING btree ("sourcePlanId");


--
-- Name: PushDevice_userId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "PushDevice_userId_idx" ON formfuel."PushDevice" USING btree ("userId");


--
-- Name: ScheduledWorkout_assignmentId_localDate_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "ScheduledWorkout_assignmentId_localDate_idx" ON formfuel."ScheduledWorkout" USING btree ("assignmentId", "localDate");


--
-- Name: ScheduledWorkout_planDayId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "ScheduledWorkout_planDayId_idx" ON formfuel."ScheduledWorkout" USING btree ("planDayId");


--
-- Name: User_trainingWithId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "User_trainingWithId_idx" ON formfuel."User" USING btree ("trainingWithId");


--
-- Name: WeeklyTargetChange_clientId_coachId_effectiveFrom_key; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE UNIQUE INDEX "WeeklyTargetChange_clientId_coachId_effectiveFrom_key" ON formfuel."WeeklyTargetChange" USING btree ("clientId", "coachId", "effectiveFrom");


--
-- Name: WeeklyTargetChange_coachId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "WeeklyTargetChange_coachId_idx" ON formfuel."WeeklyTargetChange" USING btree ("coachId");


--
-- Name: WorkoutSession_assignmentId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "WorkoutSession_assignmentId_idx" ON formfuel."WorkoutSession" USING btree ("assignmentId");


--
-- Name: WorkoutSession_clientId_completedReceivedAt_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "WorkoutSession_clientId_completedReceivedAt_idx" ON formfuel."WorkoutSession" USING btree ("clientId", "completedReceivedAt");


--
-- Name: WorkoutSession_clientId_localDate_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "WorkoutSession_clientId_localDate_idx" ON formfuel."WorkoutSession" USING btree ("clientId", "localDate");


--
-- Name: WorkoutSession_clientId_startedAt_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "WorkoutSession_clientId_startedAt_idx" ON formfuel."WorkoutSession" USING btree ("clientId", "startedAt");


--
-- Name: WorkoutSession_planDayId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "WorkoutSession_planDayId_idx" ON formfuel."WorkoutSession" USING btree ("planDayId");


--
-- Name: WorkoutSession_scheduledWorkoutId_idx; Type: INDEX; Schema: formfuel; Owner: -
--

CREATE INDEX "WorkoutSession_scheduledWorkoutId_idx" ON formfuel."WorkoutSession" USING btree ("scheduledWorkoutId");


--
-- Name: Assignment Assignment_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Assignment"
    ADD CONSTRAINT "Assignment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Assignment Assignment_coachId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Assignment"
    ADD CONSTRAINT "Assignment_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Assignment Assignment_planId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Assignment"
    ADD CONSTRAINT "Assignment_planId_fkey" FOREIGN KEY ("planId") REFERENCES formfuel."Plan"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: CoachClient CoachClient_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."CoachClient"
    ADD CONSTRAINT "CoachClient_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: CoachClient CoachClient_coachId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."CoachClient"
    ADD CONSTRAINT "CoachClient_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: CoachProfile CoachProfile_userId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."CoachProfile"
    ADD CONSTRAINT "CoachProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ExerciseAvailability ExerciseAvailability_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."ExerciseAvailability"
    ADD CONSTRAINT "ExerciseAvailability_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ExerciseAvailability ExerciseAvailability_exerciseId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."ExerciseAvailability"
    ADD CONSTRAINT "ExerciseAvailability_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES formfuel."Exercise"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Exercise Exercise_ownerCoachId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Exercise"
    ADD CONSTRAINT "Exercise_ownerCoachId_fkey" FOREIGN KEY ("ownerCoachId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: FavoriteMeal FavoriteMeal_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."FavoriteMeal"
    ADD CONSTRAINT "FavoriteMeal_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: FoodEntry FoodEntry_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."FoodEntry"
    ADD CONSTRAINT "FoodEntry_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Gym Gym_userId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Gym"
    ADD CONSTRAINT "Gym_userId_fkey" FOREIGN KEY ("userId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Invite Invite_acceptedByUserId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Invite"
    ADD CONSTRAINT "Invite_acceptedByUserId_fkey" FOREIGN KEY ("acceptedByUserId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Invite Invite_coachId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Invite"
    ADD CONSTRAINT "Invite_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: LoggedSet LoggedSet_exerciseId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."LoggedSet"
    ADD CONSTRAINT "LoggedSet_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES formfuel."Exercise"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: LoggedSet LoggedSet_sessionId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."LoggedSet"
    ADD CONSTRAINT "LoggedSet_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES formfuel."WorkoutSession"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: LoggedSet LoggedSet_swappedFromExerciseId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."LoggedSet"
    ADD CONSTRAINT "LoggedSet_swappedFromExerciseId_fkey" FOREIGN KEY ("swappedFromExerciseId") REFERENCES formfuel."Exercise"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: MealPick MealPick_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."MealPick"
    ADD CONSTRAINT "MealPick_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: MealPick MealPick_coachId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."MealPick"
    ADD CONSTRAINT "MealPick_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Note Note_authorId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Note"
    ADD CONSTRAINT "Note_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: NutritionCheckIn NutritionCheckIn_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."NutritionCheckIn"
    ADD CONSTRAINT "NutritionCheckIn_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: NutritionSettings NutritionSettings_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."NutritionSettings"
    ADD CONSTRAINT "NutritionSettings_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: NutritionSettings NutritionSettings_coachId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."NutritionSettings"
    ADD CONSTRAINT "NutritionSettings_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: NutritionTarget NutritionTarget_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."NutritionTarget"
    ADD CONSTRAINT "NutritionTarget_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: NutritionTarget NutritionTarget_coachId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."NutritionTarget"
    ADD CONSTRAINT "NutritionTarget_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: NutritionTarget NutritionTarget_setById_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."NutritionTarget"
    ADD CONSTRAINT "NutritionTarget_setById_fkey" FOREIGN KEY ("setById") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: PlanDay PlanDay_planId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."PlanDay"
    ADD CONSTRAINT "PlanDay_planId_fkey" FOREIGN KEY ("planId") REFERENCES formfuel."Plan"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: PlanExercise PlanExercise_exerciseId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."PlanExercise"
    ADD CONSTRAINT "PlanExercise_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES formfuel."Exercise"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: PlanExercise PlanExercise_planDayId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."PlanExercise"
    ADD CONSTRAINT "PlanExercise_planDayId_fkey" FOREIGN KEY ("planDayId") REFERENCES formfuel."PlanDay"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: PlanSet PlanSet_planExerciseId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."PlanSet"
    ADD CONSTRAINT "PlanSet_planExerciseId_fkey" FOREIGN KEY ("planExerciseId") REFERENCES formfuel."PlanExercise"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Plan Plan_forClientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Plan"
    ADD CONSTRAINT "Plan_forClientId_fkey" FOREIGN KEY ("forClientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Plan Plan_ownerId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Plan"
    ADD CONSTRAINT "Plan_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Plan Plan_sourcePlanId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."Plan"
    ADD CONSTRAINT "Plan_sourcePlanId_fkey" FOREIGN KEY ("sourcePlanId") REFERENCES formfuel."Plan"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: PushDevice PushDevice_userId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."PushDevice"
    ADD CONSTRAINT "PushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ScheduledWorkout ScheduledWorkout_assignmentId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."ScheduledWorkout"
    ADD CONSTRAINT "ScheduledWorkout_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES formfuel."Assignment"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ScheduledWorkout ScheduledWorkout_planDayId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."ScheduledWorkout"
    ADD CONSTRAINT "ScheduledWorkout_planDayId_fkey" FOREIGN KEY ("planDayId") REFERENCES formfuel."PlanDay"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: User User_trainingWithId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."User"
    ADD CONSTRAINT "User_trainingWithId_fkey" FOREIGN KEY ("trainingWithId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: WeeklyTargetChange WeeklyTargetChange_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."WeeklyTargetChange"
    ADD CONSTRAINT "WeeklyTargetChange_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: WeeklyTargetChange WeeklyTargetChange_coachId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."WeeklyTargetChange"
    ADD CONSTRAINT "WeeklyTargetChange_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: WorkoutSession WorkoutSession_assignmentId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."WorkoutSession"
    ADD CONSTRAINT "WorkoutSession_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES formfuel."Assignment"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: WorkoutSession WorkoutSession_clientId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."WorkoutSession"
    ADD CONSTRAINT "WorkoutSession_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES formfuel."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: WorkoutSession WorkoutSession_planDayId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."WorkoutSession"
    ADD CONSTRAINT "WorkoutSession_planDayId_fkey" FOREIGN KEY ("planDayId") REFERENCES formfuel."PlanDay"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: WorkoutSession WorkoutSession_scheduledWorkoutId_fkey; Type: FK CONSTRAINT; Schema: formfuel; Owner: -
--

ALTER TABLE ONLY formfuel."WorkoutSession"
    ADD CONSTRAINT "WorkoutSession_scheduledWorkoutId_fkey" FOREIGN KEY ("scheduledWorkoutId") REFERENCES formfuel."ScheduledWorkout"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Assignment; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."Assignment" ENABLE ROW LEVEL SECURITY;

--
-- Name: CoachClient; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."CoachClient" ENABLE ROW LEVEL SECURITY;

--
-- Name: CoachProfile; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."CoachProfile" ENABLE ROW LEVEL SECURITY;

--
-- Name: Exercise; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."Exercise" ENABLE ROW LEVEL SECURITY;

--
-- Name: ExerciseAvailability; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."ExerciseAvailability" ENABLE ROW LEVEL SECURITY;

--
-- Name: FavoriteMeal; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."FavoriteMeal" ENABLE ROW LEVEL SECURITY;

--
-- Name: FoodEntry; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."FoodEntry" ENABLE ROW LEVEL SECURITY;

--
-- Name: Gym; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."Gym" ENABLE ROW LEVEL SECURITY;

--
-- Name: Invite; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."Invite" ENABLE ROW LEVEL SECURITY;

--
-- Name: LoggedSet; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."LoggedSet" ENABLE ROW LEVEL SECURITY;

--
-- Name: MealPick; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."MealPick" ENABLE ROW LEVEL SECURITY;

--
-- Name: Note; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."Note" ENABLE ROW LEVEL SECURITY;

--
-- Name: NutritionCheckIn; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."NutritionCheckIn" ENABLE ROW LEVEL SECURITY;

--
-- Name: NutritionSettings; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."NutritionSettings" ENABLE ROW LEVEL SECURITY;

--
-- Name: NutritionTarget; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."NutritionTarget" ENABLE ROW LEVEL SECURITY;

--
-- Name: Plan; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."Plan" ENABLE ROW LEVEL SECURITY;

--
-- Name: PlanDay; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."PlanDay" ENABLE ROW LEVEL SECURITY;

--
-- Name: PlanExercise; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."PlanExercise" ENABLE ROW LEVEL SECURITY;

--
-- Name: PlanSet; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."PlanSet" ENABLE ROW LEVEL SECURITY;

--
-- Name: PushDevice; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."PushDevice" ENABLE ROW LEVEL SECURITY;

--
-- Name: ScheduledWorkout; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."ScheduledWorkout" ENABLE ROW LEVEL SECURITY;

--
-- Name: User; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."User" ENABLE ROW LEVEL SECURITY;

--
-- Name: WeeklyTargetChange; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."WeeklyTargetChange" ENABLE ROW LEVEL SECURITY;

--
-- Name: WorkoutSession; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel."WorkoutSession" ENABLE ROW LEVEL SECURITY;

--
-- Name: _prisma_migrations; Type: ROW SECURITY; Schema: formfuel; Owner: -
--

ALTER TABLE formfuel._prisma_migrations ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--


