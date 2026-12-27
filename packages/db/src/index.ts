import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export * from "./generated/prisma/client";

/** A Prisma 7 client on the given database. */
export const createDb = (connectionString: string) =>
  new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 3 }) });

let client: PrismaClient | undefined;

/**
 * The process-wide Prisma client. It connects through the pooled DATABASE_URL (Supabase
 * transaction pooler, port 6543) with a small pool, which suits serverless functions.
 */
export function getDb(): PrismaClient {
  if (!client) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    client = createDb(connectionString);
  }
  return client;
}
