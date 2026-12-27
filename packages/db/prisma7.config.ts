import { existsSync } from "node:fs";
import { defineConfig } from "@prisma/prisma7/config";

// Prisma 7 CLI settings (`prisma7`). It owns the schema and migrations until the API has moved to
// Prisma 8 (ADR 0005). Migrations use the direct connection (port 5432); the app connects at
// runtime through the pooled DATABASE_URL in src/index.ts. `prisma7 generate` needs no database,
// so an empty URL is fine in CI.
const envFile = process.env.PRISMA_ENV_FILE;
if (envFile) {
  const candidates = [
    new URL(`./${envFile}`, import.meta.url),
    new URL(`../../${envFile}`, import.meta.url),
  ];
  const found = candidates.find((url) => existsSync(url));
  if (!found) {
    throw new Error(`Missing ${envFile} (checked packages/db/${envFile} and ${envFile}).`);
  }
  process.loadEnvFile(found);
} else {
  try {
    process.loadEnvFile(new URL("./.env", import.meta.url));
  } catch {
    // No local .env (CI, Vercel): variables come from the environment.
  }
}

// Prisma keeps its _prisma_migrations table in the connection's schema. Force `formfuel` so it
// never lands in Supabase's exposed `public` schema, even if DIRECT_URL lacks the parameter.
function migrationUrl(raw: string | undefined): string {
  if (!raw) return "";
  const url = new URL(raw);
  url.searchParams.set("schema", "formfuel");
  return url.toString();
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: migrationUrl(process.env.DIRECT_URL),
    // Only `prisma7 migrate dev` uses it. Local only (docker-compose.yml): Prisma wipes it.
    ...(process.env.SHADOW_DATABASE_URL && {
      shadowDatabaseUrl: migrationUrl(process.env.SHADOW_DATABASE_URL),
    }),
  },
});
