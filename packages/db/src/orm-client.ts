// Query helpers, so apps/api doesn't depend on Prisma's packages itself.
/** What Prisma 8 reads and writes in a Decimal column. */
export { BigNumber } from "@prisma/orm-postgres/runtime";
export { and, not, or } from "@prisma/orm-postgres/orm-client";

/**
 * A list column's values. Postgres lets these columns, and their items, be null (Prisma 7 made them
 * that way and never writes one), so Prisma 8 types them so.
 */
export const listOf = <T>(value: readonly (T | null)[] | null): T[] =>
  (value ?? []).filter((item) => item !== null);
