import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export * from "./generated/prisma/client";

let client: PrismaClient | undefined;

/**
 * The process-wide Prisma client. It connects through the pooled DATABASE_URL (Supabase
 * transaction pooler, port 6543) with a small pool, which suits serverless functions.
 */
export function getDb(): PrismaClient {
  if (!client) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    client = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 3 }) });
  }
  return client;
}
