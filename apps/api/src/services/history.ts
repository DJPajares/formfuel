import type { Orm } from "@formfuel/db/orm";
import { listOf } from "@formfuel/db/orm-client";
import {
  CLIENT_NOTE_SUBJECTS,
  E1RM_MAX_REPS,
  type RecordSet,
  type WeeklyTargetChangeRecord,
} from "@formfuel/shared";
import { listSessionNotes, type SessionNote } from "./notes";
import type { Models } from "./plan-days";

// What a client has trained: past workouts, the weekly digest and progress (PRD §11, §13, §18).
// Reads go through Prisma 8. Workouts are written in workouts.ts.

/**
 * What a PR is measured against, from the client's finished workouts (before `before`, if given):
 * the most reps at each load, overall and within the estimated-1RM range (PRD §11). Bounded by
 * distinct loads, not by sets.
 */
export async function bestWorkingSets(
  models: Models,
  clientId: string,
  exerciseIds: readonly string[],
  before?: Date,
): Promise<{ exerciseId: string; loadKg: number; reps: number }[]> {
  if (exerciseIds.length === 0) return [];
  const sets = models.LoggedSet.where({
    setType: "working",
    durationSeconds: null,
    deletedAt: null,
  })
    .where((set) => set.exerciseId.in([...exerciseIds]))
    .where((set) => set.reps.gt(0))
    .where((set) => set.exercise.some({ category: "strength" }))
    .where((set) => set.session.some({ clientId, deletedAt: null }))
    .where((set) =>
      set.session.some((session) =>
        before ? session.completedAt.lt(before) : session.completedAt.isNotNull(),
      ),
    );
  const best = (matching: typeof sets) =>
    matching.groupBy("exerciseId", "loadKg").aggregate((group) => ({ reps: group.max("reps") }));
  const rows = await Promise.all([
    best(sets),
    best(sets.where((set) => set.reps.lte(E1RM_MAX_REPS))),
  ]);
  const found = rows
    .flat()
    .map((row) => ({ ...row, loadKg: row.loadKg.toNumber(), reps: row.reps! }));
  return [...new Map(found.map((set) => [Object.values(set).join(":"), set])).values()];
}

export function historyService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  /** The client's workouts as history shows them, their logged sets in workout order. */
  const detailed = (clientId: string) =>
    models()
      .WorkoutSession.select(
        "id",
        "localDate",
        "planDayTitle",
        "startedAt",
        "completedAt",
        "deletedAt",
        "readinessEnergy",
        "readinessSoreness",
      )
      .where({ clientId })
      .include("sets", (sets) =>
        sets
          .select(
            "id",
            "exerciseId",
            "exercisePosition",
            "position",
            "setType",
            "reps",
            "loadKg",
            "durationSeconds",
            "prescribedRepMin",
            "prescribedRepMax",
            "prescribedLoadKg",
            "prescribedRir",
            "prescribedDurationSeconds",
          )
          .where({ deletedAt: null })
          .include("exercise", (exercise) =>
            exercise.select("name", "category", "primaryMuscles", "secondaryMuscles"),
          )
          .include("swappedFrom", (exercise) => exercise.select("name"))
          .orderBy([(set) => set.exercisePosition.asc(), (set) => set.position.asc()]),
      );
  type DetailedRow = NonNullable<Awaited<ReturnType<ReturnType<typeof detailed>["first"]>>>;

  const toPastSession = (
    { planDayTitle, deletedAt: _deletedAt, sets, ...row }: DetailedRow,
    notes: SessionNote[],
  ) => {
    const primarySet = new Set<string>();
    const secondarySet = new Set<string>();
    for (const set of sets) {
      for (const muscle of set.exercise?.primaryMuscles ?? []) {
        if (muscle) primarySet.add(muscle);
      }
      for (const muscle of set.exercise?.secondaryMuscles ?? []) {
        if (muscle) secondarySet.add(muscle);
      }
    }
    for (const muscle of primarySet) secondarySet.delete(muscle);
    return {
      ...row,
      title: planDayTitle,
      primaryMuscles: [...primarySet],
      secondaryMuscles: [...secondarySet],
      /** The client's notes on the workout and its exercises, oldest first. */
      notes,
      sets: sets.map(({ exercise, swappedFrom, ...set }) => ({
        ...set,
        exerciseName: exercise!.name,
        category: exercise!.category,
        swappedFromName: swappedFrom?.name ?? null,
        loadKg: set.loadKg.toNumber(),
        prescribedLoadKg: set.prescribedLoadKg?.toNumber() ?? null,
      })),
    };
  };

  return {
    /**
     * The client's finished workouts completed before `before` (all when null), newest first, at
     * most `limit`. With the replies of coach `repliesBy` to its notes, or every coach's when null.
     */
    async list(clientId: string, before: Date | null, limit: number, repliesBy: string | null) {
      const rows = await detailed(clientId)
        .where({ deletedAt: null })
        .where((session) =>
          before ? session.completedAt.lt(before) : session.completedAt.isNotNull(),
        )
        .orderBy([(session) => session.completedAt.desc(), (session) => session.id.desc()])
        .limit(limit)
        .all();
      const ids = rows.map((row) => row.id);
      const notes = await listSessionNotes(models(), clientId, ids, repliesBy);
      return rows.map((row) => ({
        ...toPastSession(row, notes.get(row.id) ?? []),
        completedAt: row.completedAt!,
      }));
    },

    /** One of the client's workouts, finished or not. A dropped one only while a note on it stays. */
    async get(clientId: string, sessionId: string, repliesBy: string | null) {
      const row = await detailed(clientId).first({ id: sessionId });
      if (!row) return null;
      const notes = (await listSessionNotes(models(), clientId, [row.id], repliesBy)).get(row.id);
      if (row.deletedAt !== null && !notes) return null;
      return toPastSession(row, notes ?? []);
    },

    /** The sets PRs in workouts finished from `before` on are measured against. */
    async setsBefore(
      clientId: string,
      exerciseIds: readonly string[],
      before: Date,
    ): Promise<RecordSet[]> {
      const sets = await bestWorkingSets(models(), clientId, exerciseIds, before);
      return sets.map((set) => ({ ...set, setType: "working" as const }));
    },

    /** The dates of the client's finished workouts, one for each. */
    async finishedDates(clientId: string): Promise<string[]> {
      const rows = await models()
        .WorkoutSession.select("localDate")
        .where({ clientId, deletedAt: null })
        .where((session) => session.completedAt.isNotNull())
        .all();
      return rows.map((row) => row.localDate);
    },

    /** The weekly targets the client had from this coach, oldest first. */
    async targetChanges(
      clientId: string,
      coachId: string | null,
    ): Promise<WeeklyTargetChangeRecord[]> {
      if (coachId === null) return [];
      return models()
        .WeeklyTargetChange.select("effectiveFrom", "weeklyTarget")
        .where({ clientId, coachId })
        .orderBy((change) => change.effectiveFrom.asc())
        .all();
    },

    /** The client's finished workouts, oldest first, with their sets, for progress (PRD §11). */
    async finished(clientId: string) {
      const rows = await models()
        .WorkoutSession.select("id", "localDate")
        .where({ clientId, deletedAt: null })
        .where((session) => session.completedAt.isNotNull())
        .include("sets", (sets) =>
          sets
            .select("exerciseId", "setType", "reps", "loadKg", "durationSeconds")
            .where({ deletedAt: null })
            .include("exercise", (exercise) =>
              exercise.select("name", "primaryMuscles", "category"),
            )
            .orderBy([(set) => set.exercisePosition.asc(), (set) => set.position.asc()]),
        )
        .orderBy([(session) => session.completedAt.asc(), (session) => session.id.asc()])
        .all();
      return rows.map(({ sets, ...row }) => ({
        ...row,
        sets: sets.map(({ exercise, ...set }) => ({
          ...set,
          exerciseName: exercise!.name,
          primaryMuscles: listOf(exercise!.primaryMuscles),
          category: exercise!.category,
          loadKg: set.loadKg.toNumber(),
        })),
      }));
    },

    /**
     * The client's workouts dated `from` to `to` for a digest, in the order they were done.
     * Deleted ones too, marked: they only count for their pain flags.
     */
    async digest(clientId: string, from: string, to: string) {
      const rows = await models()
        .WorkoutSession.select(
          "id",
          "localDate",
          "planDayTitle",
          "completedAt",
          "deletedAt",
          "readinessEnergy",
          "readinessSoreness",
        )
        .where({ clientId })
        .where((session) => session.localDate.gte(from))
        .where((session) => session.localDate.lte(to))
        .include("sets", (sets) =>
          sets
            .select("exerciseId", "setType", "reps", "loadKg", "durationSeconds")
            .where({ deletedAt: null })
            .include("exercise", (exercise) => exercise.select("name", "category"))
            .orderBy([(set) => set.exercisePosition.asc(), (set) => set.position.asc()]),
        )
        .orderBy([
          (session) => session.completedAt.asc({ nulls: "last" }),
          (session) => session.id.asc(),
        ])
        .all();
      const ids = rows.map((row) => row.id);
      const flags = await models()
        .Note.select("subjectId", "acknowledgedAt")
        .where({ authorId: clientId, kind: "pain", deletedAt: null })
        .where((note) => note.subject.in([...CLIENT_NOTE_SUBJECTS]))
        .where((note) => note.subjectId.in(ids))
        .all();
      return rows.map(({ planDayTitle, deletedAt, sets, ...row }) => ({
        ...row,
        title: planDayTitle,
        deleted: deletedAt !== null,
        sets: sets.map(({ exercise, ...set }) => ({
          ...set,
          loadKg: set.loadKg.toNumber(),
          exerciseName: exercise!.name,
          category: exercise!.category,
        })),
        painFlags: flags
          .filter((flag) => flag.subjectId === row.id)
          .map((flag) => ({ acknowledged: flag.acknowledgedAt !== null })),
      }));
    },
  };
}

export type HistoryService = ReturnType<typeof historyService>;
export type PastSession = NonNullable<Awaited<ReturnType<HistoryService["get"]>>>;
