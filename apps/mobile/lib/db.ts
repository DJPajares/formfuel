import { uuidv7 } from "@formfuel/shared";
import { openDatabaseSync } from "expo-sqlite";
import { createOutbox } from "./outbox";

// The phone's own data: rest alert results, and the workout records waiting to sync.

const db = openDatabaseSync("trial.db");
db.execSync(`
  PRAGMA journal_mode = WAL;
  DROP TABLE IF EXISTS sets;
  CREATE TABLE IF NOT EXISTS rests (
    id TEXT PRIMARY KEY NOT NULL,
    seconds INTEGER NOT NULL,
    endsAt INTEGER NOT NULL,
    mode TEXT NOT NULL,
    alertedAt INTEGER
  );
`);

export const outbox = createOutbox({
  run: (sql, ...params) => void db.runSync(sql, ...params),
  all: (sql, ...params) => db.getAllSync(sql, ...params),
  transaction: (work) => db.withTransactionSync(work),
});

/** How Android times the alert: roughly (no permission), exactly, or like an alarm clock. */
export type AlertMode = "rough" | "exact" | "alarm";

export type Rest = {
  id: string;
  seconds: number;
  endsAt: number;
  mode: AlertMode;
  /** When the phone raised the alert; null until known. */
  alertedAt: number | null;
};

export function listRests(): Rest[] {
  return db.getAllSync<Rest>("SELECT * FROM rests ORDER BY id DESC");
}

export function runningRest(): Rest | null {
  return db.getFirstSync<Rest>(
    "SELECT * FROM rests WHERE alertedAt IS NULL AND endsAt > ? ORDER BY id DESC",
    Date.now(),
  );
}

export function saveRest(seconds: number, endsAt: number, mode: AlertMode): string {
  const id = uuidv7();
  db.runSync(
    "INSERT INTO rests (id, seconds, endsAt, mode) VALUES (?, ?, ?, ?)",
    id,
    seconds,
    endsAt,
    mode,
  );
  return id;
}

/** Keeps the first time only, so opening the app later can't change it. */
export function saveAlertTime(id: string, alertedAt: number): void {
  db.runSync("UPDATE rests SET alertedAt = ? WHERE id = ? AND alertedAt IS NULL", alertedAt, id);
}

export function deleteRest(id: string): void {
  db.runSync("DELETE FROM rests WHERE id = ?", id);
}

export function clearRests(): void {
  db.runSync("DELETE FROM rests");
}
