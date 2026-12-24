import {
  cleanFood,
  copyEntriesToDate,
  entryFromFavorite,
  type FavoriteMealRecord,
  favoriteFromEntries,
  type FoodEntryRecord,
  type FoodInput,
  latestCheckInPerDate,
  type NutritionCheckInRecord,
  type NutritionMacros,
  uuidv7,
} from "@formfuel/shared";
import { after, type LocalDb, type Outbox, type OutboxRecord } from "./outbox";

// Food on the phone (PRD §12, §20.1): entries, favorite meals and daily check-ins. Every tap is
// saved here at once and queued to sync; the screen only reads this copy.

type Records = {
  foodEntry: FoodEntryRecord;
  favoriteMeal: FavoriteMealRecord;
  nutritionCheckIn: NutritionCheckInRecord;
};
type Kind = keyof Records;

/** Records as the outbox takes them. */
const tagged = <K extends Kind>(kind: K, records: readonly Records[K][]) =>
  records.map((record) => ({ kind, ...record }) as unknown as OutboxRecord);

export function createMeals(db: LocalDb, outbox: Outbox) {
  /** A person's records of a kind, those deleted too, in the order they were made. */
  const rows = <K extends Kind>(kind: K, clientId: string, localDate?: string): Records[K][] =>
    db
      .all<{ body: string }>(
        `SELECT body FROM records WHERE clientId = ? AND json_extract(body, '$.kind') = ?${
          localDate ? " AND json_extract(body, '$.localDate') = ?" : ""
        } ORDER BY id`,
        clientId,
        kind,
        ...(localDate ? [localDate] : []),
      )
      .map((row) => {
        const { kind: _, ...record } = JSON.parse(row.body);
        return record as Records[K];
      });
  const live = <K extends Kind>(kind: K, clientId: string, localDate?: string) =>
    rows(kind, clientId, localDate).filter((row) => row.deletedAt === null);

  const save = <K extends Kind>(clientId: string, kind: K, ...records: Records[K][]) =>
    outbox.save(clientId, tagged(kind, records));

  const entriesOn = (clientId: string, localDate: string) => live("foodEntry", clientId, localDate);
  const checkInOn = (clientId: string, localDate: string) =>
    latestCheckInPerDate(live("nutritionCheckIn", clientId, localDate))[0] ?? null;

  return {
    entriesOn,
    checkInOn,
    favorites: (clientId: string) =>
      live("favoriteMeal", clientId).toSorted((a, b) => a.name.localeCompare(b.name)),

    /** Logs an entry and returns it, for an undo. */
    add(clientId: string, localDate: string, input: FoodInput): FoodEntryRecord {
      const now = new Date();
      const entry = {
        id: uuidv7(now.getTime()),
        localDate,
        ...cleanFood(input),
        updatedAt: now.toISOString(),
        deletedAt: null,
      };
      save(clientId, "foodEntry", entry);
      return entry;
    },
    change(clientId: string, entry: FoodEntryRecord, input: FoodInput): void {
      save(clientId, "foodEntry", {
        ...entry,
        ...cleanFood(input),
        updatedAt: after(entry.updatedAt),
      });
    },
    /** Deletes a record, or brings it back, as a change that syncs like any other. */
    remove<K extends Kind>(clientId: string, kind: K, record: Records[K]): void {
      const at = after(record.updatedAt);
      save(clientId, kind, { ...record, updatedAt: at, deletedAt: at });
    },
    restore<K extends Kind>(clientId: string, kind: K, record: Records[K]): void {
      // Later than the delete, which came just after the record's own last change.
      save(clientId, kind, {
        ...record,
        updatedAt: after(after(record.updatedAt)),
        deletedAt: null,
      });
    },
    copy(clientId: string, entries: readonly FoodEntryRecord[], localDate: string): void {
      save(clientId, "foodEntry", ...copyEntriesToDate(entries, localDate, new Date()));
    },
    logFavorite(
      clientId: string,
      favorite: FavoriteMealRecord,
      localDate: string,
    ): FoodEntryRecord {
      const entry = entryFromFavorite(favorite, localDate, new Date());
      save(clientId, "foodEntry", entry);
      return entry;
    },
    saveFavorite(clientId: string, name: string, entries: readonly NutritionMacros[]): void {
      save(clientId, "favoriteMeal", favoriteFromEntries(name, entries, new Date()));
    },

    /** Answers part of the day's check-in (PRD §12.3): a day keeps one record on this phone. */
    checkIn(
      clientId: string,
      localDate: string,
      change: Partial<Pick<NutritionCheckInRecord, "result" | "proteinHit">>,
    ): void {
      const now = new Date();
      const current = checkInOn(clientId, localDate);
      save(clientId, "nutritionCheckIn", {
        id: current?.id ?? uuidv7(now.getTime()),
        localDate,
        result: current?.result ?? null,
        proteinHit: current?.proteinHit ?? null,
        ...change,
        updatedAt: current ? after(current.updatedAt) : now.toISOString(),
        deletedAt: null,
      });
    },

    /**
     * Takes the server's copy. What it no longer has was deleted on another device, so it goes
     * here too; `among` tells which of the phone's records the answer covers.
     */
    replace<K extends Kind>(
      clientId: string,
      kind: K,
      answer: readonly Records[K][],
      among: (record: Records[K]) => boolean = () => true,
    ): void {
      const kept = new Set(answer.map((record) => record.id));
      const gone = rows(kind, clientId).filter((row) => among(row) && !kept.has(row.id));
      outbox.forget(
        clientId,
        gone.map((row) => row.id),
      );
      outbox.receive(clientId, tagged(kind, answer));
    },
  };
}
