import Dexie, { type EntityTable } from "dexie";

// Throwaway IndexedDB store for the PWA spike (#6). Not the real offline store (#18).
export interface SpikeSet {
  id: string; // UUIDv7, generated on the client
  exercise: string;
  reps: number;
  loadKg: number;
  completedAt: number;
}

export interface SpikeEvent {
  id: string;
  at: number;
  kind: string;
  detail: string;
}

export const spikeDb = new Dexie("formfuel-spike") as Dexie & {
  sets: EntityTable<SpikeSet, "id">;
  events: EntityTable<SpikeEvent, "id">;
};

spikeDb.version(1).stores({
  sets: "id, completedAt",
  events: "id, at",
});
