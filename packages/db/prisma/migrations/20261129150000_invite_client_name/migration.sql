-- A coach can label an invite with the client's name (PRD §14.1). Optional, so existing rows stay valid.
ALTER TABLE "formfuel"."Invite" ADD COLUMN "clientName" TEXT;
