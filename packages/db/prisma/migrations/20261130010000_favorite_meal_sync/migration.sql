-- Favorite meals sync from the device like food entries (PRD §12, §20.1): ids come from the
-- client (Prisma generated the old default, so the column has none), `updatedAt` is the device
-- clock, and deletes are soft until synced.
ALTER TABLE "formfuel"."FavoriteMeal" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
