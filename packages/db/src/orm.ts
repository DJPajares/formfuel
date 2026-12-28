import postgres from "@prisma/orm-postgres/runtime";
import type { ModelAccessor } from "@prisma/orm-postgres/orm-client";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "./generated/prisma8/contract";
import contractJson from "./generated/prisma8/contract.json" with { type: "json" };

const contract = contractFromJson<Contract>(contractJson);

/** What Prisma 8 logs, by its code or name only: an event may hold a query's values. */
const logged = (event: unknown): string => {
  if (typeof event !== "object" || event === null) return "unknown";
  if ("code" in event) return String(event.code);
  return event instanceof Error ? event.name : "unknown";
};
const log = {
  info: () => {},
  warn: (event: unknown) => {
    // The database carries no Prisma 8 signature while Prisma 7 owns the migrations (ADR 0005), and
    // each new process would warn about that.
    if (logged(event) !== "CONTRACT.SIGNATURE_MISSING") console.warn("Prisma:", logged(event));
  },
  error: (event: unknown) => console.error("Prisma:", logged(event)),
};

/** A Prisma 8 client on the given database. Close it in scripts and tests; the API never does. */
export function createOrm(url: string) {
  return postgres({ contract, url, poolOptions: { max: 3 }, log });
}

export type Orm = ReturnType<typeof createOrm>;

/** A model's row as a `where` callback gets it, to name a condition that several queries use. */
export type RowOf<Model extends keyof Orm["orm"]["formfuel"] & string> = ModelAccessor<
  Contract,
  Model,
  "formfuel"
>;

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

/** Postgres refused a write because of a foreign key, such as a delete of a row still in use. */
export const isForeignKeyViolation = (err: unknown): boolean => {
  const state = sqlStateOf(err);
  // `ON DELETE RESTRICT` raises 23001 from Postgres 18 on.
  return state === "23503" || state === "23001";
};
