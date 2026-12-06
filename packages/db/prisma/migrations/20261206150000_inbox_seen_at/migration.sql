-- When the user last opened their notifications inbox; newer activity shows as new.
ALTER TABLE "formfuel"."User"
  ADD COLUMN "inboxSeenAt" TIMESTAMPTZ(3);
