import {
  copyEntriesToDate,
  entryFromFavorite,
  type FavoriteMealRecord,
  favoriteFromEntries,
  type FoodEntryRecord,
  type NutritionMacros,
  roundGrams,
  uuidv7,
} from "@formfuel/shared";
import { api } from "@/lib/api";
import { db, type LocalFavoriteMeal, type LocalFoodEntry, outboxKey, type SyncKind } from "./db";
import { requestSync, syncUser } from "./sync";

// Food logging on the device (PRD §12, §20.1): each change is written to IndexedDB and queued in
// one transaction, then synced in the background. The screen reads only the local store.

export interface FoodInput extends NutritionMacros {
  name: string | null;
}

function queue(kind: SyncKind, id: string, clientId: string) {
  return db.outbox.put({
    key: outboxKey(kind, id),
    kind,
    id,
    clientId,
    queuedAt: Date.now(),
    rev: uuidv7(),
  });
}

function cleanInput(input: FoodInput): FoodInput {
  return {
    name: input.name?.trim() || null,
    kcal: Math.round(input.kcal),
    proteinG: roundGrams(input.proteinG),
    carbsG: roundGrams(input.carbsG),
    fatG: roundGrams(input.fatG),
  };
}

async function writeEntries(clientId: string, entries: FoodEntryRecord[]) {
  await db.transaction("rw", db.foodEntries, db.outbox, async () => {
    await db.foodEntries.bulkPut(entries.map((entry) => ({ ...entry, clientId })));
    for (const entry of entries) await queue("foodEntry", entry.id, clientId);
  });
  requestSync();
}

export function addFoodEntry(clientId: string, localDate: string, input: FoodInput) {
  const now = new Date();
  return writeEntries(clientId, [
    {
      id: uuidv7(now.getTime()),
      localDate,
      ...cleanInput(input),
      updatedAt: now.toISOString(),
      deletedAt: null,
    },
  ]);
}

export function updateFoodEntry(clientId: string, entry: FoodEntryRecord, input: FoodInput) {
  return writeEntries(clientId, [
    { ...entry, ...cleanInput(input), updatedAt: new Date().toISOString() },
  ]);
}

/** Soft delete: the entry is hidden at once and the delete syncs like any change. */
export function deleteFoodEntry(clientId: string, entry: FoodEntryRecord) {
  const now = new Date().toISOString();
  return writeEntries(clientId, [{ ...entry, updatedAt: now, deletedAt: now }]);
}

/** Undoes a delete: the entry comes back as a newer change, so it wins on every device. */
export function restoreFoodEntry(clientId: string, entry: FoodEntryRecord) {
  return writeEntries(clientId, [
    { ...entry, updatedAt: new Date().toISOString(), deletedAt: null },
  ]);
}

/** Copies a day's entries to `localDate` (copy yesterday). */
export function copyEntries(clientId: string, source: FoodEntryRecord[], localDate: string) {
  return writeEntries(clientId, copyEntriesToDate(source, localDate, new Date()));
}

export function logFavorite(clientId: string, favorite: FavoriteMealRecord, localDate: string) {
  return writeEntries(clientId, [entryFromFavorite(favorite, localDate, new Date())]);
}

async function writeFavorite(clientId: string, favorite: FavoriteMealRecord) {
  await db.transaction("rw", db.favoriteMeals, db.outbox, async () => {
    await db.favoriteMeals.put({ ...favorite, clientId });
    await queue("favoriteMeal", favorite.id, clientId);
  });
  requestSync();
}

/** Saves one entry, or a whole day's entries, as one favorite meal with their totals. */
export function saveFavorite(clientId: string, name: string, entries: NutritionMacros[]) {
  return writeFavorite(clientId, favoriteFromEntries(name, entries, new Date()));
}

export function deleteFavorite(clientId: string, favorite: FavoriteMealRecord) {
  const now = new Date().toISOString();
  return writeFavorite(clientId, { ...favorite, updatedAt: now, deletedAt: now });
}

export function restoreFavorite(clientId: string, favorite: FavoriteMealRecord) {
  return writeFavorite(clientId, {
    ...favorite,
    updatedAt: new Date().toISOString(),
    deletedAt: null,
  });
}

const withoutClient = <T extends { clientId: string }>({ clientId: _c, ...rest }: T) => rest;

/** The user's live entries for one local date, oldest first. */
export async function entriesOn(clientId: string, localDate: string): Promise<FoodEntryRecord[]> {
  const rows = await db.foodEntries.where({ clientId, localDate }).toArray();
  return rows
    .filter((row) => row.deletedAt === null)
    .toSorted((a, b) => a.id.localeCompare(b.id))
    .map(withoutClient);
}

export async function favoritesOf(clientId: string): Promise<FavoriteMealRecord[]> {
  const rows = await db.favoriteMeals.where({ clientId }).toArray();
  return rows
    .filter((row) => row.deletedAt === null)
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map(withoutClient);
}

async function pendingKeys(clientId: string): Promise<string[]> {
  return (await db.outbox.where({ clientId }).toArray()).map((item) => item.key);
}

/**
 * Replaces the local copy of `localDates` and the favorites with the server's, keeping every
 * record that still waits to sync (it is newer than what the server has). Rows missing from the
 * server were deleted on another device, so they go.
 */
export async function refreshFood(clientId: string, localDates: string[]): Promise<boolean> {
  const sorted = [...localDates].toSorted();
  const from = sorted[0];
  const to = sorted.at(-1);
  if (!from || !to) return true;
  // A change pending or made while the fetch runs may be missing from its answer even once it
  // has synced, so remember what was pending before, and when the fetch started.
  const startedAt = new Date().toISOString();
  try {
    const pendingBefore = await pendingKeys(clientId);
    const [entriesRes, favoritesRes] = await Promise.all([
      api.clients[":clientId"].nutrition.entries.$get({
        param: { clientId },
        query: { from, to },
      }),
      api.clients[":clientId"].nutrition.favorites.$get({ param: { clientId } }),
    ]);
    if (!entriesRes.ok || !favoritesRes.ok) return false;
    const { entries } = await entriesRes.json();
    const { favorites } = await favoritesRes.json();

    // Signed out (or another user signed in) meanwhile: don't put this user's data back.
    if (syncUser() !== clientId) return false;

    await db.transaction("rw", db.foodEntries, db.favoriteMeals, db.outbox, async () => {
      const pending = new Set([...pendingBefore, ...(await pendingKeys(clientId))]);
      // Rows changed during the fetch, but not ones stamped later than now by a clock ahead.
      const now = new Date().toISOString();
      const keepIds = new Set<string>();
      const decide = (kind: SyncKind, row: { id: string; updatedAt: string }) => {
        const keep =
          pending.has(outboxKey(kind, row.id)) ||
          (row.updatedAt >= startedAt && row.updatedAt <= now);
        if (keep) keepIds.add(row.id);
        return !keep;
      };

      const localEntries: LocalFoodEntry[] = [];
      for (const localDate of sorted) {
        localEntries.push(...(await db.foodEntries.where({ clientId, localDate }).toArray()));
      }
      await db.foodEntries.bulkDelete(
        localEntries.filter((row) => decide("foodEntry", row)).map((row) => row.id),
      );
      await db.foodEntries.bulkPut(
        entries
          .filter(
            (entry) => !keepIds.has(entry.id) && !pending.has(outboxKey("foodEntry", entry.id)),
          )
          .map((entry) => ({ ...entry, clientId })),
      );

      const localFavorites: LocalFavoriteMeal[] = await db.favoriteMeals
        .where({ clientId })
        .toArray();
      await db.favoriteMeals.bulkDelete(
        localFavorites.filter((row) => decide("favoriteMeal", row)).map((row) => row.id),
      );
      await db.favoriteMeals.bulkPut(
        favorites
          .filter(
            (favorite) =>
              !keepIds.has(favorite.id) && !pending.has(outboxKey("favoriteMeal", favorite.id)),
          )
          .map((favorite) => ({ ...favorite, clientId })),
      );
    });
    return true;
  } catch {
    return false;
  }
}

/** Reads a cached server response saved for this user. */
export async function readCache<T>(clientId: string, key: string): Promise<T | undefined> {
  const row = await db.cache.get(`${clientId}:${key}`);
  return row && row.clientId === clientId ? (row.value as T) : undefined;
}

export async function writeCache(clientId: string, key: string, value: unknown): Promise<void> {
  await db.cache.put({ key: `${clientId}:${key}`, clientId, value, savedAt: Date.now() });
}
