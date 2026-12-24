import type { DatabaseSync } from "node:sqlite";
import type { LocalDb } from "./outbox";

/** The phone's storage on Node's SQLite, for tests. */
export const memoryDb = (db: DatabaseSync): LocalDb => ({
  run: (sql, ...params) => void db.prepare(sql).run(...params),
  all: <T>(sql: string, ...params: (string | number)[]) => db.prepare(sql).all(...params) as T[],
  transaction(work) {
    db.exec("BEGIN");
    work();
    db.exec("COMMIT");
  },
});
