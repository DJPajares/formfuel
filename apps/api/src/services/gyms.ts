import { isUniqueViolation, type Orm } from "@formfuel/db/orm";
import { listOf, or } from "@formfuel/db/orm-client";
import {
  cleanGymSets,
  type ExerciseAvailabilityRecord,
  GYM_LIMITS,
  type GymRecord,
  incomingWins,
} from "@formfuel/shared";
import type { SyncStatus } from "../store";

// A person's gyms, and which of them have each exercise. Reads and writes go through Prisma 8.

/** Two gym names count as the same regardless of letter case. */
function sameGymName(a: string, b: string): boolean {
  return a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;
}

export function gymService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  return {
    /**
     * The client's gyms (oldest first) and every exercise in their plans or logged history, plus
     * any other with availability recorded (cleared ones too, so devices learn of a clear), by
     * name. Gym ids are only those of gyms that still exist; `updatedAt` is null when never set.
     */
    async listAvailability(clientId: string) {
      const { ExerciseAvailability, Exercise, Gym, LoggedSet, PlanExercise } = models();
      const [planned, logged, rows, gyms] = await Promise.all([
        // Plans assigned to the client (their copies, and older direct assignments).
        PlanExercise.select("exerciseId")
          .where((row) =>
            row.planDay.some((day) =>
              day.plan.some((plan) =>
                or(
                  plan.forClientId.eq(clientId),
                  plan.assignments.some((assignment) => assignment.clientId.eq(clientId)),
                ),
              ),
            ),
          )
          .distinct("exerciseId")
          .all(),
        LoggedSet.select("exerciseId")
          .where({ deletedAt: null })
          .where((set) => set.session.some({ clientId, deletedAt: null }))
          .distinct("exerciseId")
          .all(),
        ExerciseAvailability.select("exerciseId", "gymIds", "notGymIds", "updatedAt")
          .where({ clientId })
          .all(),
        Gym.select("id", "name")
          .where({ userId: clientId })
          .orderBy([(gym) => gym.createdAt.asc(), (gym) => gym.id.asc()])
          .all(),
      ]);
      const known = new Set(gyms.map((gym) => gym.id));
      const ids = [...new Set([...planned, ...logged, ...rows].map((row) => row.exerciseId))];
      const exercises = await Exercise.select("id", "name", "primaryMuscles")
        .where((exercise) => exercise.id.in(ids))
        .all();
      const byExercise = new Map(rows.map((row) => [row.exerciseId, row]));
      return {
        gyms,
        exercises: exercises
          .map((exercise) => {
            const row = byExercise.get(exercise.id);
            const sets = cleanGymSets(
              { gymIds: listOf(row?.gymIds ?? null), notGymIds: listOf(row?.notGymIds ?? null) },
              known,
            );
            return {
              exerciseId: exercise.id,
              name: exercise.name,
              primaryMuscles: listOf(exercise.primaryMuscles),
              gymIds: sets.gymIds,
              notGymIds: sets.notGymIds,
              updatedAt: row ? row.updatedAt.toISOString() : null,
            };
          })
          .toSorted(
            (a, b) => a.name.localeCompare(b.name) || a.exerciseId.localeCompare(b.exerciseId),
          ),
      };
    },

    /** The ids of the user's gyms. */
    async listIds(userId: string): Promise<Set<string>> {
      const gyms = await models().Gym.select("id").where({ userId }).all();
      return new Set(gyms.map((gym) => gym.id));
    },

    /**
     * Stores where the client can do an exercise when it is newer than the stored one (last write
     * wins). Ids not in `knownGymIds` (the client's gyms, from listIds) are dropped. `forbidden`
     * when the exercise doesn't exist or is another coach's custom one the client was never
     * coached by.
     */
    async syncAvailability(
      clientId: string,
      record: ExerciseAvailabilityRecord,
      knownGymIds: ReadonlySet<string>,
    ): Promise<SyncStatus> {
      const { CoachClient, Exercise, ExerciseAvailability } = models();
      const exercise = await Exercise.select("ownerCoachId").first({ id: record.exerciseId });
      if (!exercise) return "forbidden";
      // Library exercises, the client's own, and their coaches' (past or present) custom ones.
      const { ownerCoachId } = exercise;
      if (ownerCoachId !== null && ownerCoachId !== clientId) {
        const link = await CoachClient.select("id")
          .where({ coachId: ownerCoachId, clientId })
          .where((row) => row.status.in(["active", "ended"]))
          .first();
        if (!link) return "forbidden";
      }
      const key = { clientId, exerciseId: record.exerciseId };
      const updatedAt = new Date(record.updatedAt);
      const data = { ...cleanGymSets(record, knownGymIds), updatedAt };
      // Twice: a row another request creates in between is compared again.
      for (let attempt = 0; attempt < 2; attempt++) {
        const updated = await ExerciseAvailability.where(key)
          .where((row) => row.updatedAt.lt(updatedAt))
          .updateAndCount(data);
        if (updated > 0) return "applied";
        const existing = await ExerciseAvailability.select("updatedAt").where(key).first();
        if (existing) {
          const stored = { updatedAt: existing.updatedAt.toISOString() };
          if (!incomingWins(stored, record.updatedAt)) return "stale";
          continue;
        }
        try {
          await ExerciseAvailability.create({ ...key, ...data });
          return "applied";
        } catch (err) {
          if (!isUniqueViolation(err)) throw err;
        }
      }
      return "stale";
    },

    /** Adds a gym; `full` at the limit, `duplicate` when one has the same name (any case). */
    async create(userId: string, name: string): Promise<GymRecord | "full" | "duplicate"> {
      const { Gym } = models();
      // Two adds at once may pass the limit or the name check by one; gyms are the person's own
      // list, so limits that hold approximately are enough (as meal picks).
      const gyms = await Gym.select("name").where({ userId }).all();
      if (gyms.length >= GYM_LIMITS.maxPerUser) return "full";
      if (gyms.some((gym) => sameGymName(gym.name, name))) return "duplicate";
      return Gym.select("id", "name").create({ userId, name });
    },

    /** Renames one of the user's gyms. */
    async rename(
      userId: string,
      gymId: string,
      name: string,
    ): Promise<GymRecord | "notFound" | "duplicate"> {
      const { Gym } = models();
      const gyms = await Gym.select("id", "name").where({ userId }).all();
      if (!gyms.some((gym) => gym.id === gymId)) return "notFound";
      if (gyms.some((gym) => gym.id !== gymId && sameGymName(gym.name, name))) return "duplicate";
      const renamed = await Gym.select("id", "name")
        .where({ id: gymId, userId })
        .updateFirst({ name });
      return renamed ?? "notFound";
    },

    /** Removes one of the user's gyms; false when it isn't theirs or doesn't exist. */
    async remove(userId: string, gymId: string): Promise<boolean> {
      // Exercises keep its id until next written; reads skip ids of gyms that are gone.
      return (await models().Gym.where({ id: gymId, userId }).deleteAndCount()) > 0;
    },
  };
}

export type GymService = ReturnType<typeof gymService>;
