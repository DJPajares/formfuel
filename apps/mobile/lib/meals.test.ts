import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { createMeals } from "./meals";
import { createOutbox, type OutboxRecord } from "./outbox";
import { memoryDb } from "./test-db";

const ME = "me";
const TODAY = "2026-12-24";
const YESTERDAY = "2026-12-23";
const RICE = { name: " Rice ", kcal: 205.4, proteinG: 4.55, carbsG: 45, fatG: 0.5 };

let outbox: ReturnType<typeof createOutbox>;
let meals: ReturnType<typeof createMeals>;
beforeEach(() => {
  const db = memoryDb(new DatabaseSync(":memory:"));
  outbox = createOutbox(db);
  meals = createMeals(db, outbox);
});

/** Sends everything, as if the server took it all. Returns what was sent. */
async function sync(): Promise<OutboxRecord[]> {
  const sent: OutboxRecord[] = [];
  await outbox.flush(ME, async (records) => {
    sent.push(...records);
    return records.map(({ id }) => ({ id, status: "applied" }));
  });
  outbox.dropDeleted(ME);
  return sent;
}

describe("food on the phone", () => {
  it("logs offline, and an undone delete reaches the server after the delete did", async () => {
    const entry = meals.add(ME, TODAY, RICE);
    expect(entry).toMatchObject({ name: "Rice", kcal: 205, proteinG: 4.6 });
    meals.remove(ME, "foodEntry", entry);
    expect(meals.entriesOn(ME, TODAY)).toEqual([]);
    const [deleted] = await sync();
    meals.restore(ME, "foodEntry", entry);
    const [restored] = await sync();
    expect(restored).toMatchObject({ kind: "foodEntry", id: entry.id, deletedAt: null });
    expect(restored!.updatedAt > deleted!.updatedAt).toBe(true);
    expect(meals.entriesOn(ME, TODAY)).toHaveLength(1);
  });

  it("copies a day as new entries, and saves a day as one meal", () => {
    meals.add(ME, YESTERDAY, RICE);
    meals.add(ME, YESTERDAY, { ...RICE, name: null });
    const entries = meals.entriesOn(ME, YESTERDAY);
    meals.copy(ME, entries, TODAY);
    expect(meals.entriesOn(ME, TODAY).map((entry) => entry.kcal)).toEqual([205, 205]);
    meals.saveFavorite(ME, "Lunch", entries);
    expect(meals.favorites(ME)).toMatchObject([{ name: "Lunch", kcal: 410 }]);
    meals.logFavorite(ME, meals.favorites(ME)[0]!, TODAY);
    expect(meals.entriesOn(ME, TODAY)).toHaveLength(3);
  });

  it("takes the server's day, without what was deleted there or what waits to be sent", async () => {
    meals.add(ME, YESTERDAY, RICE);
    const gone = meals.add(ME, TODAY, RICE);
    await sync();
    const waiting = meals.add(ME, TODAY, RICE);
    const theirs = { ...gone, id: "theirs" };
    meals.replace(ME, "foodEntry", [theirs], (entry) => entry.localDate === TODAY);
    expect(meals.entriesOn(ME, TODAY).map((entry) => entry.id)).toEqual([waiting.id, "theirs"]);
    expect(meals.entriesOn(ME, YESTERDAY)).toHaveLength(1);
    expect(await sync()).toHaveLength(1);
  });

  it("keeps one check-in a day, for its own person only", () => {
    meals.checkIn(ME, TODAY, { result: "over" });
    meals.checkIn(ME, TODAY, { proteinHit: true });
    meals.checkIn(ME, TODAY, { result: "on_plan" });
    expect(meals.checkInOn(ME, TODAY)).toMatchObject({ result: "on_plan", proteinHit: true });
    expect(outbox.pendingCount(ME)).toBe(1);
    expect(meals.checkInOn("someone", TODAY)).toBeNull();
  });
});
