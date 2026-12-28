import { isForeignKeyViolation, type Orm } from "@formfuel/db/orm";
import { and, listOf, or } from "@formfuel/db/orm-client";

// The exercise library and coaches' custom exercises (PRD §7.1). Reads and writes go through
// Prisma 8.

const COLUMNS = [
  "id",
  "name",
  "primaryMuscles",
  "secondaryMuscles",
  "equipment",
  "category",
  "imagePath",
  "videoUrl",
  "animationClip",
  "defaultCues",
  "ownerCoachId",
] as const;

export interface ExerciseRecord {
  id: string;
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string;
  category: string;
  imagePath: string | null;
  videoUrl: string | null;
  /** A licensed library clip's file name (seeded exercises only). */
  animationClip: string | null;
  defaultCues: string[];
}

type Items = readonly (string | null)[] | null;
type ExerciseRow = Omit<ExerciseRecord, "primaryMuscles" | "secondaryMuscles" | "defaultCues"> & {
  primaryMuscles: Items;
  secondaryMuscles: Items;
  defaultCues: Items;
  ownerCoachId: string | null;
};

/** An exercise in the Exercises list; `isCustom` when it is the caller's own (PRD §7.1). */
const toListItem = ({ ownerCoachId, ...exercise }: ExerciseRow) => ({
  ...exercise,
  primaryMuscles: listOf(exercise.primaryMuscles),
  secondaryMuscles: listOf(exercise.secondaryMuscles),
  defaultCues: listOf(exercise.defaultCues),
  isCustom: ownerCoachId !== null,
});

/** The editable fields of a coach's custom exercise, already validated and normalized. */
export interface ExerciseInput {
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string;
  category: string;
  defaultCues: string[];
  videoUrl: string | null;
}

/** `text` as it is in a LIKE pattern, so a `%` or `_` in a search is only itself. */
const literal = (text: string) => text.replace(/[\\%_]/g, "\\$&");

export function exerciseService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  return {
    /** Library exercises and the user's own custom ones, by name; those matching `query`. */
    async list(userId: string, query?: string) {
      const rows = await models()
        .Exercise.select(...COLUMNS)
        .where((row) =>
          or(and(row.ownerCoachId.isNull(), row.retiredAt.isNull()), row.ownerCoachId.eq(userId)),
        )
        .with((all) => query && all.where((row) => row.name.ilike(`%${literal(query)}%`)))
        .orderBy([(row) => row.name.asc(), (row) => row.id.asc()])
        .all();
      return rows.map(toListItem);
    },

    /**
     * The exercises in plans the user owns (calendar copies included), most recently saved first,
     * each once: the exercise picker's "Recent in your plans". At most `limit`.
     */
    async recentIds(ownerId: string, limit: number): Promise<string[]> {
      const { sql, query } = getOrm();
      const { Plan, PlanDay, PlanExercise } = sql.formfuel;
      const rows = await query(
        PlanExercise.innerJoin(PlanDay, (f, fns) => fns.eq(f.PlanExercise.planDayId, f.PlanDay.id))
          .innerJoin(Plan, (f, fns) => fns.eq(f.PlanDay.planId, f.Plan.id))
          .select((f) => ({ exerciseId: f.PlanExercise.exerciseId }))
          .where((f, fns) => fns.eq(f.Plan.ownerId, ownerId))
          .orderBy((f) => f.Plan.updatedAt, { direction: "desc" })
          .orderBy((f) => f.PlanExercise.position, { direction: "asc" })
          // Enough rows to find `limit` distinct exercises in practice, without reading every plan.
          .limit(limit * 20)
          .build(),
      );
      return [...new Set(rows.map((row) => row.exerciseId))].slice(0, limit);
    },

    /**
     * The sets the client logged for this exercise in their last finished session that has it, for
     * the coach's "last did it" while planning. Null when they have never logged it.
     */
    async lastLogged(clientId: string, exerciseId: string) {
      const { LoggedSet, WorkoutSession } = models();
      // From the client's own sessions (indexed by client), newest first, so the cost follows
      // their history, not everyone's sets of a popular exercise.
      const latest = await WorkoutSession.select("id", "localDate")
        .where({ clientId, deletedAt: null })
        .where((session) => session.completedAt.isNotNull())
        .where((session) => session.sets.some({ exerciseId, deletedAt: null }))
        .orderBy((session) => session.completedAt.desc())
        .first();
      if (!latest) return null;
      const sets = await LoggedSet.select("setType", "reps", "loadKg", "durationSeconds")
        .where({ sessionId: latest.id, exerciseId, deletedAt: null })
        .orderBy([(set) => set.exercisePosition.asc(), (set) => set.position.asc()])
        .all();
      return {
        localDate: latest.localDate,
        sets: sets.map((set) => ({ ...set, loadKg: set.loadKg.toNumber() })),
      };
    },

    /** Adds a custom exercise of the coach's. */
    async create(coachId: string, input: ExerciseInput) {
      const row = await models()
        .Exercise.select(...COLUMNS)
        .create({ ...input, ownerCoachId: coachId });
      return toListItem(row);
    },

    /** Null unless the exercise is the coach's own: library exercises are read-only. */
    async update(coachId: string, exerciseId: string, input: ExerciseInput) {
      const row = await models()
        .Exercise.select(...COLUMNS)
        .where({ id: exerciseId, ownerCoachId: coachId })
        .updateFirst({ ...input });
      return row && toListItem(row);
    },

    /**
     * Deletes the coach's own exercise. `inUse` while any plan or logged set (performed or swapped
     * from) refers to it, so plans and history never change (PRD §5).
     */
    async remove(coachId: string, exerciseId: string): Promise<"deleted" | "notFound" | "inUse"> {
      try {
        const deleted = await models()
          .Exercise.where({ id: exerciseId, ownerCoachId: coachId })
          .deleteAndCount();
        return deleted > 0 ? "deleted" : "notFound";
      } catch (err) {
        // The foreign keys from plans and logged sets refuse it.
        if (isForeignKeyViolation(err)) return "inUse";
        throw err;
      }
    },
  };
}

export type ExerciseService = ReturnType<typeof exerciseService>;
