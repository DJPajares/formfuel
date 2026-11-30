-- Solo mode (PRD §19): the user coaches themselves. Defaults to false, so existing rows stay valid.
ALTER TABLE "formfuel"."User" ADD COLUMN "selfCoached" BOOLEAN NOT NULL DEFAULT false;
