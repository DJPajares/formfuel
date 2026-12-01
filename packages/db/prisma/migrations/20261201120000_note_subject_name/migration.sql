-- Notes keep the name of what they are about as the client saw it (the exercise, or the workout's
-- day), so history reads the same after plan edits (PRD §5) and a pain flag on an exercise with no
-- logged sets still names it. Nullable, so existing rows stay valid.
ALTER TABLE "formfuel"."Note" ADD COLUMN "subjectName" TEXT;
