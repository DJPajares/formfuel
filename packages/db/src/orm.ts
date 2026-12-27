import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "./generated/prisma8/contract";
import contractJson from "./generated/prisma8/contract.json" with { type: "json" };

const contract = contractFromJson<Contract>(contractJson);

// The database carries no Prisma 8 signature while Prisma 7 owns the migrations (ADR 0005), and each
// new process would warn about that.
const log = {
  info: () => {},
  warn: (event: unknown) => {
    const code = typeof event === "object" && event && "code" in event ? event.code : undefined;
    if (code !== "CONTRACT.SIGNATURE_MISSING") console.warn(event);
  },
  error: (event: unknown) => console.error(event),
};

/** A Prisma 8 client on the given database. Close it in scripts and tests; the API never does. */
export function createOrm(url: string) {
  return postgres({ contract, url, poolOptions: { max: 3 }, log });
}

export type Orm = ReturnType<typeof createOrm>;

let client: Orm | undefined;

/**
 * The process-wide Prisma 8 client, for the API areas that have moved off Prisma 7 (ADR 0005).
 * Models are under `getOrm().orm.formfuel`. Same pooled DATABASE_URL as getDb().
 */
export function getOrm(): Orm {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    client = createOrm(url);
  }
  return client;
}

/** The Postgres error code of a failed Prisma 8 query, such as `23505`. */
export const sqlStateOf = (err: unknown): string | undefined =>
  err instanceof Error && "sqlState" in err && typeof err.sqlState === "string"
    ? err.sqlState
    : undefined;

/** Postgres refused a write because a unique index already has the value. */
export const isUniqueViolation = (err: unknown): boolean => sqlStateOf(err) === "23505";
