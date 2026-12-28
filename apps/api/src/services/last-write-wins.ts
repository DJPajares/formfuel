import { isUniqueViolation } from "@formfuel/db/orm";
import { incomingWins } from "@formfuel/shared";

/** The outcome of one synced record (PRD §20.1). */
export type SyncStatus = "applied" | "stale" | "forbidden" | "retry";

/** When the device changed or deleted its record. */
export const syncTimes = (record: { updatedAt: string; deletedAt: string | null }) => ({
  updatedAt: new Date(record.updatedAt),
  deletedAt: record.deletedAt === null ? null : new Date(record.deletedAt),
});

/**
 * Stores a device's record when it is newer than the stored one, without a read-then-write race: a
 * guarded update applies only when the stored row is the caller's and older; otherwise the row is
 * created, or the outcome is `stale` (the caller's, not newer) or `forbidden` (someone else's).
 */
export async function lastWriteWins(
  clientId: string,
  updatedAt: string,
  row: {
    /** Updates the caller's row if it is older than `updatedAt`; how many rows changed. */
    updateIfOlder: () => Promise<number>;
    find: () => Promise<{ clientId: string; updatedAt: Date } | null>;
    create: () => Promise<unknown>;
  },
): Promise<SyncStatus> {
  // Twice: a row another request writes in between is compared again.
  for (let attempt = 0; attempt < 2; attempt++) {
    if ((await row.updateIfOlder()) > 0) return "applied";
    const existing = await row.find();
    if (existing) {
      if (existing.clientId !== clientId) return "forbidden";
      if (!incomingWins({ updatedAt: existing.updatedAt.toISOString() }, updatedAt)) return "stale";
      continue;
    }
    try {
      await row.create();
      return "applied";
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  return "stale";
}
