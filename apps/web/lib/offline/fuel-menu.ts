import {
  cleanFood,
  cleanFuelMenuText,
  entryFromFuelMenuItem,
  type FoodEntryRecord,
  FUEL_MENU_LIMITS,
  type FuelMenuItemInput,
  type FuelMenuItemRecord,
  uuidv7,
} from "@formfuel/shared";
import { api } from "@/lib/api";
import { db, enqueue, type LocalFuelMenuItem, outboxKey } from "./db";
import { requestSync, syncUser } from "./sync";

// Modular Fuel Menu on this device (PRD §12.4, §20.1): every client edit writes to IndexedDB and
// enqueues for POST /sync in one transaction, so 1-tap Eat, Add, Edit and Delete work offline.

const withoutClient = <T extends { clientId: string }>({ clientId: _c, ...rest }: T) => rest;

async function writeFuelMenuItem(clientId: string, item: FuelMenuItemRecord): Promise<void> {
  await db.transaction("rw", db.fuelMenuItems, db.outbox, async () => {
    await db.fuelMenuItems.put({ ...item, clientId });
    await enqueue("fuelMenuItem", item.id, clientId);
  });
  requestSync();
}

/** Creates a new client-owned Fuel Menu item locally and queues it for sync. */
export async function addFuelMenuItem(
  clientId: string,
  input: FuelMenuItemInput,
  position = 0,
): Promise<FuelMenuItemRecord> {
  const now = new Date();
  const cleanedMacros = cleanFood({
    name: input.name,
    kcal: input.kcal,
    proteinG: input.proteinG,
    carbsG: input.carbsG,
    fatG: input.fatG,
  });
  const item: FuelMenuItemRecord = {
    id: uuidv7(now.getTime()),
    slot: input.slot,
    dayType: input.dayType,
    addedBy: "client",
    name: cleanedMacros.name ?? input.name.trim(),
    kcal: cleanedMacros.kcal,
    proteinG: cleanedMacros.proteinG,
    carbsG: cleanedMacros.carbsG,
    fatG: cleanedMacros.fatG,
    prepNote: cleanFuelMenuText(input.prepNote, FUEL_MENU_LIMITS.prepNoteMaxLength),
    recipeUrl: cleanFuelMenuText(input.recipeUrl, FUEL_MENU_LIMITS.recipeUrlMaxLength),
    position,
    updatedAt: now.toISOString(),
    deletedAt: null,
  };
  await writeFuelMenuItem(clientId, item);
  return item;
}

/** Soft-deletes a Fuel Menu item locally and queues it for sync. */
export function deleteFuelMenuItem(clientId: string, item: FuelMenuItemRecord): Promise<void> {
  const now = new Date().toISOString();
  return writeFuelMenuItem(clientId, { ...item, updatedAt: now, deletedAt: now });
}

/** Restores a soft-deleted Fuel Menu item (undo). */
export function restoreFuelMenuItem(clientId: string, item: FuelMenuItemRecord): Promise<void> {
  return writeFuelMenuItem(clientId, {
    ...item,
    updatedAt: new Date().toISOString(),
    deletedAt: null,
  });
}

/**
 * 1-tap Eat: logs an immutable FoodEntry copy of a Fuel Menu item offline-first (PRD §12.4).
 * Returns the created entry so the caller can offer an Undo toast.
 */
export async function eatFuelMenuItem(
  clientId: string,
  item: FuelMenuItemRecord,
  localDate: string,
): Promise<FoodEntryRecord> {
  const entry = entryFromFuelMenuItem(item, localDate, new Date());
  await db.transaction("rw", db.foodEntries, db.outbox, async () => {
    await db.foodEntries.put({ ...entry, clientId });
    await enqueue("foodEntry", entry.id, clientId);
  });
  requestSync();
  return entry;
}

/** All live Fuel Menu items on this device for `clientId`, ordered by position then id. */
export async function fuelMenuOf(clientId: string): Promise<FuelMenuItemRecord[]> {
  const rows = await db.fuelMenuItems.where({ clientId }).toArray();
  return rows
    .filter((row) => row.deletedAt === null)
    .toSorted((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map(withoutClient);
}

const inflightRefresh = new Map<string, Promise<boolean>>();

/**
 * Replaces the local Fuel Menu copy with the server's, keeping any items still waiting in the
 * outbox or edited while the fetch was in flight. Concurrent calls for the same user share one
 * network request.
 */
export function refreshFuelMenu(clientId: string): Promise<boolean> {
  const existing = inflightRefresh.get(clientId);
  if (existing) return existing;
  const run = (async () => {
    const startedAt = new Date().toISOString();
    try {
      const pendingBefore = (await db.outbox.where({ clientId }).toArray()).map((item) => item.key);
      const res = await api.clients[":clientId"].nutrition["fuel-menu"].$get({
        param: { clientId },
      });
      if (!res.ok) return false;
      const { items } = await res.json();
      if (syncUser() !== clientId) return false;

      await db.transaction("rw", db.fuelMenuItems, db.outbox, async () => {
        const pendingNow = (await db.outbox.where({ clientId }).toArray()).map((item) => item.key);
        const pending = new Set([...pendingBefore, ...pendingNow]);
        const now = new Date().toISOString();
        const kept = new Set<string>();
        const local: LocalFuelMenuItem[] = await db.fuelMenuItems.where({ clientId }).toArray();
        const staleIds = local
          .filter((row) => {
            const keep =
              pending.has(outboxKey("fuelMenuItem", row.id)) ||
              (row.updatedAt >= startedAt && row.updatedAt <= now);
            if (keep) kept.add(row.id);
            return !keep;
          })
          .map((row) => row.id);
        await db.fuelMenuItems.bulkDelete(staleIds);
        await db.fuelMenuItems.bulkPut(
          items
            .filter(
              (item) => !kept.has(item.id) && !pending.has(outboxKey("fuelMenuItem", item.id)),
            )
            .map((item) => ({ ...item, clientId })),
        );
      });
      return true;
    } catch {
      return false;
    } finally {
      inflightRefresh.delete(clientId);
    }
  })();
  inflightRefresh.set(clientId, run);
  return run;
}
