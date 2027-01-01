import {
  type FavoriteMealRecord,
  type FoodEntryRecord,
  type FuelMenuItemRecord,
  type GymFinding,
  type LoggedSetRecord,
  type NutritionCheckInRecord,
  type PersonalRecord,
  type SwapOption,
  uuidv7,
  type WorkoutNoteRecord,
  type WorkoutSessionRecord,
} from "@formfuel/shared";
import { Dexie, type EntityTable } from "dexie";

// The device's offline store (PRD §20.1). Every client write lands here first and the outbox
// sends it to `POST /sync` later, so a tap never waits on the network. Rows carry the user they
// belong to, so a second account on the same device never sees or sends them.

/** Record kinds the sync endpoint accepts. */
export type SyncKind =
  | "foodEntry"
  | "favoriteMeal"
  | "fuelMenuItem"
  | "workoutSession"
  | "loggedSet"
  | "note"
  | "exerciseAvailability"
  | "nutritionCheckIn";

export type LocalFoodEntry = FoodEntryRecord & { clientId: string };
export type LocalFavoriteMeal = FavoriteMealRecord & { clientId: string };
/** A modular meal-plan option in the client's Fuel Menu (PRD §12.4). */
export type LocalFuelMenuItem = FuelMenuItemRecord & { clientId: string };
/** A day's nutrition check-in (PRD §12.3). */
export type LocalCheckIn = NutritionCheckInRecord & { clientId: string };
/** The rest timer: computed from its end time (epoch ms), so a locked screen never drifts it. */
export interface RestTimer {
  endsAt: number;
  /** The full rest, for the progress bar. */
  seconds: number;
  /**
   * The exercise to do after this rest, picked when the rest started, so looking at another
   * exercise while resting doesn't change what the alarm names. Absent on older builds' rests.
   */
  upNext?: { exercisePosition: number } | null;
  /** Kept moving at an easy pace, as in intervals. Absent on older builds' rests. */
  active?: boolean;
}

/**
 * Live mode's place on this device, never synced: `focus` is the exercise shown, `rest` the timer,
 * `swaps` the exercises swapped in for this session, by exercise position, and `prs` its PRs.
 */
export type LocalWorkoutSession = WorkoutSessionRecord & {
  clientId: string;
  focus: number;
  rest?: RestTimer | null;
  swaps?: Record<number, SwapOption | null>;
  /** The PRs set, worked out once at finish so the summary reads the same after a reload (when
   *  the server's best sets already include this session). null when they couldn't be. */
  prs?: PersonalRecord[] | null;
  /** Workout milestone hit when finishing this session (snapshotted so sync never clears it). */
  milestone?: number | null;
  /** The gym picked for this workout, null for somewhere else. Not there: not picked. */
  gymId?: string | null;
  /** What this workout found out about its gym, to correct it when another gym is picked. */
  gymFindings?: readonly GymFinding[];
  /** It was started on another device. */
  takenOver?: boolean;
};
export type LocalLoggedSet = LoggedSetRecord & { clientId: string };
/** A note or pain flag on a session or one of its exercises (PRD §15). */
export type LocalWorkoutNote = WorkoutNoteRecord & { clientId: string; createdAt: string };

/**
 * Where the client can do one exercise, by gym, keyed `${clientId}:${exerciseId}` (one per person
 * and exercise). The exercise's name and muscles come with the server's list, so the Settings
 * list opens offline. `updatedAt` is null for an exercise never set. Rows saved before gyms
 * (2026-12-12) carry `text` and no gym lists until the next read from the server.
 */
export interface LocalAvailability {
  key: string;
  clientId: string;
  exerciseId: string;
  name: string | null;
  primaryMuscles: string[];
  gymIds?: string[];
  notGymIds?: string[];
  updatedAt: string | null;
}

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
  fuelMenuItems: EntityTable<LocalFuelMenuItem, "id">;
  workoutSessions: EntityTable<LocalWorkoutSession, "id">;
  loggedSets: EntityTable<LocalLoggedSet, "id">;
  notes: EntityTable<LocalWorkoutNote, "id">;
  availability: EntityTable<LocalAvailability, "key">;
  checkIns: EntityTable<LocalCheckIn, "id">;
  outbox: EntityTable<OutboxItem, "key">;
  cache: EntityTable<CachedRead, "key">;
};

db.version(1).stores({
  foodEntries: "id, [clientId+localDate]",
  favoriteMeals: "id, clientId",
  outbox: "key, clientId, queuedAt",
  cache: "key, clientId",
});

// Live workout logging (PRD §9).
db.version(2).stores({
  workoutSessions: "id, clientId",
  loggedSets: "id, sessionId, [clientId+exerciseId]",
});

// Notes and pain flags (PRD §15).
db.version(3).stores({
  notes: "id, subjectId",
});

// Exercise availability (2026-12-08; by gym since 2026-12-12).
db.version(4).stores({
  availability: "key, clientId",
});

// Daily nutrition check-ins (2026-12-12).
db.version(5).stores({
  checkIns: "id, [clientId+localDate]",
});

// Modular Fuel Menu (PRD §12.4, 2026-12-31).
db.version(6).stores({
  fuelMenuItems: "id, clientId, [clientId+slot]",
});

/** The session's own fields. What live mode keeps on this device only isn't part of the record. */
export const syncedSession = (row: LocalWorkoutSession): WorkoutSessionRecord => ({
  id: row.id,
  localDate: row.localDate,
  assignmentId: row.assignmentId,
  planDayId: row.planDayId,
  planDayTitle: row.planDayTitle,
  ...(row.scheduledWorkoutId !== undefined && { scheduledWorkoutId: row.scheduledWorkoutId }),
  startedAt: row.startedAt,
  completedAt: row.completedAt,
  // Sessions saved before the readiness pulse existed have no readiness fields.
  readinessEnergy: row.readinessEnergy ?? null,
  readinessSoreness: row.readinessSoreness ?? null,
  updatedAt: row.updatedAt,
  deletedAt: row.deletedAt,
});

export const outboxKey = (kind: SyncKind, id: string) => `${kind}:${id}`;

/**
 * Queues a record to sync. Call it in the same transaction as the write. A record queued again
 * keeps its place in line, so a session always syncs before the sets logged after it started.
 */
export async function enqueue(kind: SyncKind, id: string, clientId: string): Promise<void> {
  const key = outboxKey(kind, id);
  const existing = await db.outbox.get(key);
  await db.outbox.put({
    key,
    kind,
    id,
    clientId,
    queuedAt: existing?.queuedAt ?? Date.now(),
    rev: uuidv7(),
  });
}
