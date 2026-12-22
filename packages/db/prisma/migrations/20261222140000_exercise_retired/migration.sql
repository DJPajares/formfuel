-- Account deletion (PRD §20.3): when a coach deletes their account, a custom exercise their clients
-- were given stays, without an owner and hidden from every library, so logged history keeps its
-- name. Expand only: null means in use, as every exercise is today.
ALTER TABLE "formfuel"."Exercise" ADD COLUMN "retiredAt" TIMESTAMPTZ(3);
