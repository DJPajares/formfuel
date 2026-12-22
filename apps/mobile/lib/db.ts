import { uuidv7 } from "@formfuel/shared";
import { openDatabaseSync } from "expo-sqlite";

// The trial's own data. It never leaves the phone.

const db = openDatabaseSync("trial.db");
db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS sets (
    id TEXT PRIMARY KEY NOT NULL,
    reps INTEGER NOT NULL,
    loadKg REAL NOT NULL,
    completedAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS rests (
    id TEXT PRIMARY KEY NOT NULL,
    seconds INTEGER NOT NULL,
    endsAt INTEGER NOT NULL,
    mode TEXT NOT NULL,
    alertedAt INTEGER
  );
`);

export type LoggedSet = { id: string; reps: number; loadKg: number; completedAt: number };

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

export function listSets(): LoggedSet[] {
  return db.getAllSync<LoggedSet>("SELECT * FROM sets ORDER BY id DESC");
}

export function logSet(reps: number, loadKg: number): void {
  const now = Date.now();
  db.runSync(
    "INSERT INTO sets (id, reps, loadKg, completedAt) VALUES (?, ?, ?, ?)",
    uuidv7(now),
    reps,
    loadKg,
    now,
  );
}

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

export function clearAll(): void {
  db.execSync("DELETE FROM sets; DELETE FROM rests;");
}
