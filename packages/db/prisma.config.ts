import { defineConfig } from "prisma/config";

// Prisma CLI settings. Migrations use the direct connection (port 5432); the app connects at
// runtime through the pooled DATABASE_URL in src/index.ts. `prisma generate` needs no database,
// so an empty URL is fine in CI.
try {
  process.loadEnvFile(new URL("../../.env", import.meta.url));
} catch {
  // No local .env (CI, Vercel): variables come from the environment.
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? "",
  },
});
