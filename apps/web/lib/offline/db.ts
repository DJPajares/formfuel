import type { FavoriteMealRecord, FoodEntryRecord } from "@formfuel/shared";
import { Dexie, type EntityTable } from "dexie";

// The device's offline store (PRD §20.1). Every client write lands here first and the outbox
// sends it to `POST /sync` later, so a tap never waits on the network. Rows carry the user they
// belong to, so a second account on the same device never sees or sends them. Live workout
// logging (#18) adds its tables in a new `version()`.

/** Record kinds the sync endpoint accepts. */
export type SyncKind = "foodEntry" | "favoriteMeal";

export type LocalFoodEntry = FoodEntryRecord & { clientId: string };
export type LocalFavoriteMeal = FavoriteMealRecord & { clientId: string };

/** One record waiting to sync. The latest local copy is read when the batch is sent. */
export interface OutboxItem {
  /** `${kind}:${id}`, so changing a record again replaces its pending item instead of adding one. */
  key: string;
  kind: SyncKind;
  id: string;
  clientId: string;
  queuedAt: number;
  /** Changes on every enqueue, so a sync can tell whether the record changed while in flight. */
  rev: string;
}

/** Small cached server reads (for example nutrition targets), so screens open offline. */
export interface CachedRead {
  key: string;
  clientId: string;
  value: unknown;
  savedAt: number;
}

export const DB_NAME = "formfuel";

export const db = new Dexie(DB_NAME) as Dexie & {
  foodEntries: EntityTable<LocalFoodEntry, "id">;
  favoriteMeals: EntityTable<LocalFavoriteMeal, "id">;
  outbox: EntityTable<OutboxItem, "key">;
  cache: EntityTable<CachedRead, "key">;
};

db.version(1).stores({
  foodEntries: "id, [clientId+localDate]",
  favoriteMeals: "id, clientId",
  outbox: "key, clientId, queuedAt",
  cache: "key, clientId",
});

export const outboxKey = (kind: SyncKind, id: string) => `${kind}:${id}`;
