import { openDatabaseSync } from "expo-sqlite";
import { createGymSets } from "./gym-sets";
import { createMeals } from "./meals";
import { createOutbox, type LocalDb } from "./outbox";
import { createWorkouts } from "./workouts";

// The phone's own data: workouts and food, and which of their records are waiting to sync. The file keeps
// the name it had in the trial, so nothing saved then is lost.

const db = openDatabaseSync("trial.db");
db.execSync("PRAGMA journal_mode = WAL; DROP TABLE IF EXISTS rests;");

const local: LocalDb = {
  run: (sql, ...params) => void db.runSync(sql, ...params),
  all: (sql, ...params) => db.getAllSync(sql, ...params),
  transaction: (work) => db.withTransactionSync(work),
};

export const outbox = createOutbox(local);
export const workouts = createWorkouts(local, outbox);
export const meals = createMeals(local, outbox);
export const gymSets = createGymSets(local, outbox);

/** Removes everything a person logged on this phone, also what still waits to be sent. */
export function forgetPerson(clientId: string): void {
  local.transaction(() => {
    local.run("DELETE FROM records WHERE clientId = ?", clientId);
    local.run("DELETE FROM places WHERE sessionId NOT IN (SELECT id FROM records)");
  });
}
