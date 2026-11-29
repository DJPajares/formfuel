-- Row-level security on every table in the public schema, with no policies for the anon and
-- authenticated roles, so Supabase's REST and GraphQL endpoints can't read or write product data
-- (PRD §3.6). The API connects as the table owner through Prisma, which RLS doesn't restrict.
-- This also covers Prisma's _prisma_migrations table. Every later migration that creates a
-- table must enable RLS on it too.

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END
$$;
