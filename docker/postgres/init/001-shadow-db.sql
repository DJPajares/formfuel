-- Runs once, on a fresh volume. A separate shadow database for `prisma7 migrate dev`.
SELECT 'CREATE DATABASE formfuel_shadow OWNER formfuel'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'formfuel_shadow')\gexec
