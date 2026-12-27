import type { Orm } from "@formfuel/db/orm";
import { BigNumber } from "@formfuel/db/orm-client";
import {
  DAY_TYPES,
  type DayType,
  DEFAULT_NUTRITION_LEVEL,
  type FavoriteMealRecord,
  type FoodEntryRecord,
  latestCheckInPerDate,
  type NutritionCheckInRecord,
  type NutritionLevel,
  type NutritionMacros,
  resolveNutritionDay,
  roundGrams,
  uuidv7Time,
} from "@formfuel/shared";
import { lastWriteWins } from "./last-write-wins";

// Nutrition targets, meal picks and the food log (PRD §12). Reads and writes go through Prisma 8.

const MACROS = ["kcal", "proteinG", "carbsG", "fatG"] as const;

const macrosToRow = (macros: NutritionMacros) => ({
  kcal: macros.kcal,
  proteinG: new BigNumber(roundGrams(macros.proteinG)),
  carbsG: new BigNumber(roundGrams(macros.carbsG)),
  fatG: new BigNumber(roundGrams(macros.fatG)),
});

const macrosOf = (row: ReturnType<typeof macrosToRow>): NutritionMacros => ({
  kcal: row.kcal,
  proteinG: row.proteinG.toNumber(),
  carbsG: row.carbsG.toNumber(),
  fatG: row.fatG.toNumber(),
});

const syncTimes = (record: { updatedAt: string; deletedAt: string | null }) => ({
  updatedAt: new Date(record.updatedAt),
  deletedAt: record.deletedAt === null ? null : new Date(record.deletedAt),
});

export function nutritionService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  /** What one coach (the client themselves in solo mode) set for a client on a date. */
  async function setByCoach(clientId: string, coachId: string, localDate: string) {
    const { MealPick, NutritionSettings, NutritionTarget, ScheduledWorkout } = models();
    const [targets, scheduled, settings, picks] = await Promise.all([
      NutritionTarget.select("id", "dayType", "effectiveFrom", ...MACROS)
        .where({ clientId, coachId })
        .where((target) => target.effectiveFrom.lte(localDate))
        .all(),
      // A workout of that coach's calendar on the date, whose day still exists (PRD §8.3).
      ScheduledWorkout.select("id")
        .where({ localDate })
        .where((workout) => workout.planDayId.isNotNull())
        .where((workout) =>
          workout.assignment.some({
            clientId,
            coachId,
            endedAt: null,
            queued: false,
            scheduleMode: "calendar",
          }),
        )
        .first(),
      NutritionSettings.select("level").where({ clientId, coachId }).first(),
      MealPick.select("id", "name", ...MACROS)
        .where({ clientId, coachId })
        .orderBy([(pick) => pick.createdAt.asc(), (pick) => pick.id.asc()])
        .all(),
    ]);
    return {
      targets: targets.map(({ id, dayType, effectiveFrom, ...macros }) => ({
        id,
        dayType,
        effectiveFrom,
        ...macrosOf(macros),
      })),
      scheduled: scheduled !== null,
      level: settings?.level ?? DEFAULT_NUTRITION_LEVEL,
      picks: picks.map(({ id, name, ...macros }) => ({ id, name, ...macrosOf(macros) })),
    };
  }

  /**
   * The training/rest targets `coachId` set for the client (each coach keeps their own; the client
   * themselves in solo mode) and the day type for `localDate` from that coach's calendar. Null
   * `coachId`: nobody plans for the client, so no targets.
   */
  async function getDay(clientId: string, coachId: string | null, localDate: string) {
    const [session, plan] = await Promise.all([
      models().WorkoutSession.select("id").where({ clientId, localDate, deletedAt: null }).first(),
      coachId === null
        ? { targets: [], scheduled: false, level: DEFAULT_NUTRITION_LEVEL, picks: [] }
        : setByCoach(clientId, coachId, localDate),
    ]);
    const { targets, scheduled, level, picks } = plan;
    const hasWorkout = session !== null;
    const day = resolveNutritionDay({
      localDate,
      sessionDates: hasWorkout ? [localDate] : [],
      scheduledDates: scheduled ? [localDate] : [],
      targets,
    });
    return {
      date: localDate,
      hasWorkout,
      scheduled,
      dayType: day.dayType,
      training: day.trainingTarget,
      rest: day.restTarget,
      activeTarget: day.activeTarget,
      level,
      picks,
    };
  }

  /** The client's latest live check-in for each date from `from` to `to`, by date. */
  async function listCheckIns(clientId: string, from: string, to: string) {
    const rows = await models()
      .NutritionCheckIn.select("id", "localDate", "result", "proteinHit", "updatedAt")
      .where({ clientId, deletedAt: null })
      .where((row) => row.localDate.gte(from))
      .where((row) => row.localDate.lte(to))
      .all();
    return latestCheckInPerDate(
      rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString(), deletedAt: null })),
    );
  }

  return {
    getDay,
    listCheckIns,

    /** Upserts `coachId`'s training and/or rest targets for `effectiveFrom`; returns the day. */
    async setTargets(
      clientId: string,
      coachId: string,
      {
        effectiveFrom,
        ...targets
      }: { effectiveFrom: string } & { [type in DayType]?: NutritionMacros | null | undefined },
    ) {
      await getOrm().transaction(async (tx) => {
        for (const dayType of DAY_TYPES) {
          const macros = targets[dayType];
          if (!macros) continue;
          const update = { setById: coachId, ...macrosToRow(macros) };
          await tx.orm.formfuel.NutritionTarget.select("id").upsert({
            conflictOn: ["clientId", "coachId", "dayType", "effectiveFrom"],
            create: { clientId, coachId, dayType, effectiveFrom, ...update },
            update,
          });
        }
      });
      return getDay(clientId, coachId, effectiveFrom);
    },

    /** Sets how much detail `coachId` asks the client to track (PRD §12.3). */
    async setLevel(clientId: string, coachId: string, level: NutritionLevel) {
      await models()
        .NutritionSettings.select("id")
        .upsert({
          conflictOn: ["clientId", "coachId"],
          create: { clientId, coachId, level },
          update: { level },
        });
    },

    /** Adds one of `coachId`'s meal picks for the client; null when they already have `max`. */
    async addPick(
      clientId: string,
      coachId: string,
      { name, ...macros }: { name: string } & NutritionMacros,
      max: number,
    ) {
      const { MealPick } = models();
      // Two coach tabs adding at once may pass max by one; picks are a coach's own suggestions,
      // so a cap that holds approximately is enough.
      const { count } = await MealPick.where({ clientId, coachId }).aggregate((picks) => ({
        count: picks.count(),
      }));
      if (count >= max) return null;
      const { id, ...stored } = await MealPick.select("id", ...MACROS).create({
        clientId,
        coachId,
        name,
        ...macrosToRow(macros),
      });
      return { id, name, ...macrosOf(stored) };
    },

    /** Deletes one of `coachId`'s picks for the client; false when there is no such pick. */
    async removePick(clientId: string, coachId: string, pickId: string): Promise<boolean> {
      const removed = await models()
        .MealPick.where({ id: pickId, clientId, coachId })
        .deleteAndCount();
      return removed > 0;
    },

    /** The client's food entries that are not deleted, with `localDate` from `from` to `to`. */
    async listEntries(clientId: string, from: string, to: string): Promise<FoodEntryRecord[]> {
      const rows = await models()
        .FoodEntry.select("id", "localDate", "name", "updatedAt", ...MACROS)
        .where({ clientId, deletedAt: null })
        .where((entry) => entry.localDate.gte(from))
        .where((entry) => entry.localDate.lte(to))
        .orderBy([(entry) => entry.localDate.asc(), (entry) => entry.id.asc()])
        .all();
      return rows.map(({ id, localDate, name, updatedAt, ...macros }) => ({
        id,
        localDate,
        name,
        ...macrosOf(macros),
        updatedAt: updatedAt.toISOString(),
        deletedAt: null,
      }));
    },

    /**
     * The client's named, live food entries with `localDate` from `from` to `to`, newest first, at
     * most `limit`, for "usual" meal suggestions (PRD §12.3).
     */
    async listRecent(clientId: string, from: string, to: string, limit: number) {
      const rows = await models()
        .FoodEntry.select("id", "localDate", "name", "createdAt", ...MACROS)
        .where({ clientId, deletedAt: null })
        .where((entry) => entry.name.isNotNull())
        .where((entry) => entry.localDate.gte(from))
        .where((entry) => entry.localDate.lte(to))
        .orderBy([(entry) => entry.localDate.desc(), (entry) => entry.id.desc()])
        .limit(limit)
        .all();
      return rows.map(({ id, localDate, name, createdAt, ...macros }) => ({
        name: name ?? "",
        localDate,
        // When the device logged it (its UUIDv7 id), not when it synced: offline logs sync late.
        // The device turns it into its local hour.
        loggedAt: new Date(uuidv7Time(id) ?? createdAt).toISOString(),
        ...macrosOf(macros),
      }));
    },

    /** The client's favorite meals that are not deleted, by name. */
    async listFavorites(clientId: string): Promise<FavoriteMealRecord[]> {
      const rows = await models()
        .FavoriteMeal.select("id", "name", "updatedAt", ...MACROS)
        .where({ clientId, deletedAt: null })
        .orderBy([(meal) => meal.name.asc(), (meal) => meal.id.asc()])
        .all();
      return rows.map(({ id, name, updatedAt, ...macros }) => ({
        id,
        name,
        ...macrosOf(macros),
        updatedAt: updatedAt.toISOString(),
        deletedAt: null,
      }));
    },

    /** Days from `from` to `to` with food logged or the day's check-in answered (PRD §12.3). */
    async countLoggedDays(clientId: string, from: string, to: string): Promise<number> {
      const [food, checkIns] = await Promise.all([
        models()
          .FoodEntry.select("localDate")
          .where({ clientId, deletedAt: null })
          .where((entry) => entry.localDate.gte(from))
          .where((entry) => entry.localDate.lte(to))
          .distinct("localDate")
          .all(),
        listCheckIns(clientId, from, to),
      ]);
      const answered = checkIns.filter((row) => row.result !== null);
      return new Set([...food, ...answered].map((row) => row.localDate)).size;
    },

    /**
     * Upserts the client's record by id when it is newer than the stored one (last write wins).
     * `forbidden` when the id already belongs to another user.
     */
    syncEntry(clientId: string, record: FoodEntryRecord) {
      const { FoodEntry } = models();
      const { id, localDate, name } = record;
      const data = { localDate, name, ...macrosToRow(record), ...syncTimes(record) };
      return lastWriteWins(clientId, record.updatedAt, {
        updateIfOlder: () =>
          FoodEntry.where({ id, clientId })
            .where((row) => row.updatedAt.lt(data.updatedAt))
            .updateAndCount(data),
        find: () => FoodEntry.select("clientId", "updatedAt").first({ id }),
        create: () => FoodEntry.select("id").create({ id, clientId, ...data }),
      });
    },

    /** Like syncEntry, for a favorite meal. */
    syncFavorite(clientId: string, record: FavoriteMealRecord) {
      const { FavoriteMeal } = models();
      const { id, name } = record;
      const data = { name, ...macrosToRow(record), ...syncTimes(record) };
      return lastWriteWins(clientId, record.updatedAt, {
        updateIfOlder: () =>
          FavoriteMeal.where({ id, clientId })
            .where((row) => row.updatedAt.lt(data.updatedAt))
            .updateAndCount(data),
        find: () => FavoriteMeal.select("clientId", "updatedAt").first({ id }),
        create: () => FavoriteMeal.select("id").create({ id, clientId, ...data }),
      });
    },

    /** Like syncEntry, for a day's check-in. */
    syncCheckIn(clientId: string, record: NutritionCheckInRecord) {
      const { NutritionCheckIn } = models();
      const { id, localDate, result, proteinHit } = record;
      const data = { localDate, result, proteinHit, ...syncTimes(record) };
      return lastWriteWins(clientId, record.updatedAt, {
        updateIfOlder: () =>
          NutritionCheckIn.where({ id, clientId })
            .where((row) => row.updatedAt.lt(data.updatedAt))
            .updateAndCount(data),
        find: () => NutritionCheckIn.select("clientId", "updatedAt").first({ id }),
        create: () => NutritionCheckIn.select("id").create({ id, clientId, ...data }),
      });
    },
  };
}

export type NutritionService = ReturnType<typeof nutritionService>;
