import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { createOutbox, type LocalDb, type OutboxRecord, type Send } from "./outbox";

const ME = "me";

function memoryDb(): LocalDb {
  const db = new DatabaseSync(":memory:");
  return {
    run: (sql, ...params) => void db.prepare(sql).run(...params),
    all: <T>(sql: string, ...params: (string | number)[]) => db.prepare(sql).all(...params) as T[],
    transaction(work) {
      db.exec("BEGIN");
      work();
      db.exec("COMMIT");
    },
  };
}

const session = (id: string, over: Partial<OutboxRecord> = {}) =>
  ({
    kind: "workoutSession",
    id,
    updatedAt: "2026-12-23T00:00:00.000Z",
    deletedAt: null,
    ...over,
  }) as OutboxRecord;

/** A server that keeps one row per id, as `POST /sync` does. */
function server() {
  const rows = new Map<string, OutboxRecord>();
  const send: Send = async (records) =>
    records.map((record) => {
      const stored = rows.get(record.id);
      if (stored && stored.updatedAt >= record.updatedAt) return { id: record.id, status: "stale" };
      rows.set(record.id, record);
      return { id: record.id, status: "applied" };
    });
  return { rows, send };
}

const retry: Send = async (records) => records.map(({ id }) => ({ id, status: "retry" }));

describe("outbox", () => {
  it("keeps a record queued when the answer is lost, and sends it again without a second copy", async () => {
    const outbox = createOutbox(memoryDb());
    const { rows, send } = server();
    outbox.save(ME, [session("a"), session("b")]);
    const lost: Send = async (records) => {
      await send(records);
      throw new Error("offline");
    };
    await expect(outbox.flush(ME, lost)).rejects.toThrow("offline");
    expect(outbox.pendingCount(ME)).toBe(2);
    await outbox.flush(ME, send);
    expect(outbox.pendingCount(ME)).toBe(0);
    expect(rows.size).toBe(2);
  });

  it("sends a change made while its batch was on the way", async () => {
    const outbox = createOutbox(memoryDb());
    const { rows, send } = server();
    outbox.save(ME, [session("a")]);
    let changed = false;
    await outbox.flush(ME, async (records) => {
      const results = await send(records);
      if (!changed) {
        changed = true;
        outbox.save(ME, [session("a", { updatedAt: "2026-12-23T00:00:01.000Z" })]);
      }
      return results;
    });
    expect(rows.get("a")?.updatedAt).toBe("2026-12-23T00:00:01.000Z");
    expect(outbox.pendingCount(ME)).toBe(0);
  });

  it("stops, still queued, when the server asks to retry", async () => {
    const outbox = createOutbox(memoryDb());
    outbox.save(ME, [session("a")]);
    await expect(outbox.flush(ME, retry)).rejects.toThrow("sync_waiting");
    expect(outbox.pendingCount(ME)).toBe(1);
  });

  it("counts a refused record instead of sending it forever", async () => {
    const outbox = createOutbox(memoryDb());
    outbox.save(ME, [session("a")]);
    await outbox.flush(ME, async () => [{ id: "a", status: "forbidden" }]);
    expect(outbox.pendingCount(ME)).toBe(0);
    expect(outbox.refusedCount(ME)).toBe(1);
  });

  it("never sends or overwrites another person's records", async () => {
    const outbox = createOutbox(memoryDb());
    outbox.save("someone-else", [session("a")]);
    outbox.save(ME, [session("a", { deletedAt: "2026-12-23T00:00:00.000Z" })]);
    await outbox.flush(ME, () => Promise.reject(new Error("nothing to send")));
    expect(outbox.list("someone-else")[0]?.deletedAt).toBeNull();
    expect(outbox.list(ME)).toEqual([]);
  });

  it("drops a deleted record only after the server has it", async () => {
    const outbox = createOutbox(memoryDb());
    const { send } = server();
    outbox.save(ME, [session("a", { deletedAt: "2026-12-23T00:00:00.000Z" })]);
    outbox.dropDeleted(ME);
    expect(outbox.list(ME)).toHaveLength(1);
    await outbox.flush(ME, send);
    outbox.dropDeleted(ME);
    expect(outbox.list(ME)).toEqual([]);
  });
});
