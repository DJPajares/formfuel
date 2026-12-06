-- Categorize exercises (strength, cardio, warmup, stretching) for calmer filtering and swaps.
ALTER TABLE "formfuel"."Exercise" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'strength';
