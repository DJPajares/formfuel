import type {
  ExerciseAvailabilityRecord,
  FavoriteMealRecord,
  FoodEntryRecord,
  LoggedSetRecord,
  NutritionCheckInRecord,
  WorkoutNoteRecord,
  WorkoutSessionRecord,
} from "@formfuel/shared";

// The phone's copy of a person's records and which of them still have to be sent (PRD §20.1).
// Every write lands here first; `lib/sync.ts` sends it. Storage is passed in, so tests can run
// it on Node's SQLite.

export interface LocalDb {
  run(sql: string, ...params: (string | number)[]): void;
  all<T>(sql: string, ...params: (string | number)[]): T[];
  transaction(work: () => void): void;
}

export type OutboxRecord =
  | ({ kind: "workoutSession" } & WorkoutSessionRecord)
  | ({ kind: "loggedSet" } & LoggedSetRecord)
  | ({ kind: "note" } & WorkoutNoteRecord)
  | ({ kind: "foodEntry" } & FoodEntryRecord)
  | ({ kind: "favoriteMeal" } & FavoriteMealRecord)
  | ({ kind: "nutritionCheckIn" } & NutritionCheckInRecord)
  // Its id is the exercise's.
  | ({ kind: "exerciseAvailability"; id: string } & Omit<ExerciseAvailabilityRecord, "exerciseId">);

/** Where a record is kept. Two people on one phone can both have an exercise from the library. */
const rowId = (clientId: string, { kind, id }: OutboxRecord) =>
  kind === "exerciseAvailability" ? `${clientId}:${id}` : id;

/** A change's time: always after the record's last one, so the server never drops it as stale. */
export const after = (updatedAt: string) =>
  new Date(Math.max(Date.now(), Date.parse(updatedAt) + 1)).toISOString();

type RecordStatus = "applied" | "stale" | "forbidden" | "retry";

/** Sends one batch and returns the server's answer for each record. Throws when it can't. */
export type Send = (records: OutboxRecord[]) => Promise<{ id: string; status: RecordStatus }[]>;

const BATCH_SIZE = 100;

export type Outbox = ReturnType<typeof createOutbox>;

type Row = { id: string; body: string; rev: number };

export function createOutbox(db: LocalDb) {
  db.run(`CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY NOT NULL,
    clientId TEXT NOT NULL,
    body TEXT NOT NULL,
    rev INTEGER NOT NULL,
    pending INTEGER NOT NULL,
    refused INTEGER NOT NULL DEFAULT 0
  )`);

  const count = (where: string, clientId: string, ...params: string[]) =>
    db.all<{ n: number }>(
      `SELECT COUNT(*) AS n FROM records WHERE clientId = ? AND ${where}`,
      clientId,
      ...params,
    )[0]?.n ?? 0;

  return {
    /** Saves records and queues them. `rev` tells a later change apart from the one being sent. */
    save(clientId: string, records: OutboxRecord[]): void {
      db.transaction(() => {
        for (const record of records) {
          db.run(
            `INSERT INTO records (id, clientId, body, rev, pending) VALUES (?, ?, ?, 1, 1)
             ON CONFLICT (id) DO UPDATE SET body = excluded.body, rev = rev + 1, pending = 1,
             refused = 0 WHERE clientId = excluded.clientId`,
            rowId(clientId, record),
            clientId,
            JSON.stringify(record),
          );
        }
      });
    },

    /** Saves records as the server has them: nothing to send. */
    receive(clientId: string, records: OutboxRecord[]): void {
      db.transaction(() => {
        for (const record of records) {
          db.run(
            `INSERT INTO records (id, clientId, body, rev, pending) VALUES (?, ?, ?, 1, 0)
             ON CONFLICT (id) DO UPDATE SET body = excluded.body, rev = rev + 1, pending = 0,
             refused = 0 WHERE clientId = excluded.clientId`,
            rowId(clientId, record),
            clientId,
            JSON.stringify(record),
          );
        }
      });
    },

    /** Forgets records the server no longer has. One still waiting to be sent stays. */
    forget(clientId: string, ids: readonly string[]): void {
      db.transaction(() => {
        for (const id of ids) {
          db.run("DELETE FROM records WHERE clientId = ? AND id = ? AND pending = 0", clientId, id);
        }
      });
    },

    /** The person's records, oldest first. */
    list(clientId: string): OutboxRecord[] {
      return db
        .all<Row>("SELECT id, body, rev FROM records WHERE clientId = ? ORDER BY id", clientId)
        .map((row) => JSON.parse(row.body) as OutboxRecord);
    },

    pendingCount: (clientId: string) => count("pending = 1", clientId),
    /** Whether the server refused a workout, one of its sets or a note on it. */
    refused: (clientId: string, sessionId: string) =>
      count(
        `refused = 1 AND
         ? IN (id, json_extract(body, '$.sessionId'), json_extract(body, '$.subjectId'))`,
        clientId,
        sessionId,
      ) > 0,

    /** Drops deleted records once the server has deleted them too. */
    dropDeleted(clientId: string): void {
      db.run(
        `DELETE FROM records WHERE clientId = ? AND pending = 0 AND refused = 0
         AND json_extract(body, '$.deletedAt') IS NOT NULL`,
        clientId,
      );
    },

    /**
     * Sends what is pending, batch by batch. A record leaves the queue only once the server has
     * answered for it, and stays if it changed while the batch was on its way.
     */
    async flush(clientId: string, send: Send): Promise<void> {
      for (;;) {
        const rows = db.all<Row>(
          // Workouts before their sets and notes: ids made in the same millisecond come in any order.
          `SELECT id, body, rev FROM records WHERE clientId = ? AND pending = 1
           ORDER BY json_extract(body, '$.kind') IN ('loggedSet', 'note'), id LIMIT ${BATCH_SIZE}`,
          clientId,
        );
        if (rows.length === 0) return;
        const records = rows.map((row) => JSON.parse(row.body) as OutboxRecord);
        const results = await send(records);
        const statuses = new Map(results.map((result) => [result.id, result.status]));
        let answered = 0;
        db.transaction(() => {
          for (const [index, { id, rev }] of rows.entries()) {
            const status = statuses.get(records[index]!.id);
            if (status === undefined || status === "retry") continue;
            answered += 1;
            db.run(
              "UPDATE records SET pending = 0, refused = ? WHERE id = ? AND rev = ?",
              status === "forbidden" ? 1 : 0,
              id,
              rev,
            );
          }
        });
        // Nothing moved: let the caller wait instead of sending the same batch at once.
        if (answered === 0) throw new Error("sync_waiting");
      }
    },
  };
}
