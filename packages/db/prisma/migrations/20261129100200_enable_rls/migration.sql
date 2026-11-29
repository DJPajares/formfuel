-- Row-level security on every FormFuel table, with no policies for the anon and authenticated
-- roles, so Supabase's REST and GraphQL endpoints can't read or write product data (PRD §3.6).
-- The API connects as the table owner through Prisma, which RLS doesn't restrict.
-- This also covers Prisma's _prisma_migrations table, which lives in this schema because
-- DIRECT_URL sets `schema=formfuel`. Every later migration that creates a table must enable RLS
-- on it too.

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'formfuel' LOOP
    EXECUTE format('ALTER TABLE formfuel.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END
$$;

-- The project is shared with other apps. Keep Supabase's client roles out of this schema
-- entirely, in case it's ever added to the exposed API schemas by mistake.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA formfuel FROM anon;
    REVOKE ALL ON ALL TABLES IN SCHEMA formfuel FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA formfuel FROM authenticated;
    REVOKE ALL ON ALL TABLES IN SCHEMA formfuel FROM authenticated;
  END IF;
END
$$;
