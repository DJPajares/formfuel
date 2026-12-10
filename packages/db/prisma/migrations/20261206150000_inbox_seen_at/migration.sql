-- When the user last opened their notifications inbox; newer activity shows as new.
ALTER TABLE "formfuel"."User"
  ADD COLUMN "inboxSeenAt" TIMESTAMPTZ(3);

-- When the server first stored a session's completion. The device's completedAt can arrive late
-- (offline), so the inbox orders and marks new by this. Past completions take their own time.
ALTER TABLE "formfuel"."WorkoutSession"
  ADD COLUMN "completedReceivedAt" TIMESTAMPTZ(3);
UPDATE "formfuel"."WorkoutSession"
  SET "completedReceivedAt" = "completedAt"
  WHERE "completedAt" IS NOT NULL;
CREATE INDEX "WorkoutSession_clientId_completedReceivedAt_idx"
  ON "formfuel"."WorkoutSession"("clientId", "completedReceivedAt");
