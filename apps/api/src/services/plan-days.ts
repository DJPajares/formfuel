import type { Orm } from "@formfuel/db/orm";
import { and, BigNumber, listOf, or } from "@formfuel/db/orm-client";
import {
  isTrackingMode,
  isWorkoutSection,
  type SetType,
  type TrackingMode,
  uuidv7,
  type WorkoutSection,
} from "@formfuel/shared";
import type { ExerciseRecord } from "./exercises";

// A plan's days with their exercises and sets, as library plans (plans.ts) and clients' calendars
// (calendar.ts) both read and write them. Reads and writes go through Prisma 8.

/** The database's tables, on the client or inside a transaction. */
export type Models = Orm["orm"]["formfuel"];

export interface PlanDayRecord {
  id: string;
  position: number;
  title: string;
  description: string | null;
  exercises: {
    id: string;
    position: number;
    exerciseId: string;
    supersetGroup: number | null;
    restSeconds: number;
    trackingMode: TrackingMode | null;
    section: WorkoutSection | null;
    activeRest: boolean;
    cues: string[];
    exercise: ExerciseRecord;
    sets: {
      id: string;
      position: number;
      setType: SetType;
      repMin: number;
      repMax: number;
      targetLoadKg: number | null;
      targetRir: number | null;
      targetDurationSeconds: number | null;
    }[];
  }[];
}

/** A day's workout to store: what a coach saves, or a stored day to copy. */
export interface DayInput {
  title: string;
  description: string | null;
  exercises: readonly {
    exerciseId: string;
    supersetGroup?: number | null | undefined;
    restSeconds: number;
    trackingMode?: TrackingMode | null | undefined;
    section?: WorkoutSection | null | undefined;
    activeRest?: boolean | undefined;
    cues: string[];
    sets: readonly {
      setType: SetType;
      repMin: number;
      repMax: number;
      targetLoadKg: number | null;
      targetRir: number | null;
      targetDurationSeconds?: number | null | undefined;
    }[];
  }[];
}

/** Reads days in plan order, with their exercises and sets in order. */
export async function readDays(days: Models["PlanDay"]): Promise<PlanDayRecord[]> {
  const rows = await days
    .select("id", "position", "title", "description")
    .include("exercises", (exercises) =>
      exercises
        .select(
          "id",
          "position",
          "exerciseId",
          "supersetGroup",
          "restSeconds",
          "trackingMode",
          "section",
          "activeRest",
          "cues",
        )
        .orderBy((row) => row.position.asc())
        .include("exercise", (exercise) =>
          exercise.select(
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
          ),
        )
        .include("sets", (sets) =>
          sets
            .select(
              "id",
              "position",
              "setType",
              "repMin",
              "repMax",
              "targetLoadKg",
              "targetRir",
              "targetDurationSeconds",
            )
            .orderBy((row) => row.position.asc()),
        ),
    )
    .orderBy((row) => row.position.asc())
    .all();
  return rows.map((day) => ({
    ...day,
    exercises: day.exercises.map(({ exercise, sets, ...row }) => ({
      ...row,
      trackingMode: row.trackingMode && isTrackingMode(row.trackingMode) ? row.trackingMode : null,
      section: isWorkoutSection(row.section) ? row.section : null,
      cues: listOf(row.cues),
      exercise: {
        ...exercise!,
        primaryMuscles: listOf(exercise!.primaryMuscles),
        secondaryMuscles: listOf(exercise!.secondaryMuscles),
        defaultCues: listOf(exercise!.defaultCues),
      },
      sets: sets.map((set) => ({ ...set, targetLoadKg: set.targetLoadKg?.toNumber() ?? null })),
    })),
  }));
}

/** A day's own columns; an empty description is none. */
export const titleOf = ({ title, description }: Pick<DayInput, "title" | "description">) => ({
  title,
  description: description || null,
});

/** Adds days to a plan, all in a few inserts, however many there are. */
export async function insertDays(
  models: Models,
  planId: string,
  days: readonly (DayInput & { id: string; position: number })[],
): Promise<void> {
  await models.PlanDay.createAndCount(
    days.map(({ id, position, ...day }) => ({
      id,
      planId,
      position,
      ...titleOf(day),
      muscleTagsOverride: [],
    })),
  );
  await insertExercises(models, days);
}

/**
 * How many rows one insert takes. Prisma 8 sends it as one statement, and Postgres takes 65,535
 * values in one: enough for these rows of about ten columns.
 */
const INSERT_ROWS = 5_000;

async function inBatches<T>(rows: T[], insert: (batch: T[]) => Promise<unknown>): Promise<void> {
  for (let start = 0; start < rows.length; start += INSERT_ROWS) {
    await insert(rows.slice(start, start + INSERT_ROWS));
  }
}

/** Gives stored days, which have none, their exercises and sets, in the order given. */
export async function insertExercises(
  models: Models,
  days: readonly Pick<DayInput & { id: string }, "id" | "exercises">[],
): Promise<void> {
  const exercises = days.flatMap((day) =>
    day.exercises.map((exercise, position) => ({
      ...exercise,
      id: uuidv7(),
      planDayId: day.id,
      position,
    })),
  );
  await inBatches(
    exercises.map((exercise) => ({
      id: exercise.id,
      planDayId: exercise.planDayId,
      position: exercise.position,
      exerciseId: exercise.exerciseId,
      supersetGroup: exercise.supersetGroup ?? null,
      restSeconds: exercise.restSeconds,
      trackingMode: exercise.trackingMode ?? null,
      section: exercise.section ?? null,
      activeRest: exercise.activeRest ?? false,
      cues: exercise.cues,
    })),
    (rows) => models.PlanExercise.createAndCount(rows),
  );
  await inBatches(
    exercises.flatMap(({ id, sets }) =>
      sets.map((set, position) => ({
        planExerciseId: id,
        position,
        setType: set.setType,
        repMin: set.repMin,
        repMax: set.repMax,
        targetLoadKg: set.targetLoadKg === null ? null : new BigNumber(set.targetLoadKg),
        targetRir: set.targetRir,
        targetDurationSeconds: set.targetDurationSeconds ?? null,
      })),
    ),
    (rows) => models.PlanSet.createAndCount(rows),
  );
}

/** Whether the coach may put every exercise of these days in a plan: the library's or their own. */
export async function canUseExercises(
  models: Models,
  coachId: string,
  days: readonly Pick<DayInput, "exercises">[],
): Promise<boolean> {
  const ids = [
    ...new Set(days.flatMap((day) => day.exercises.map(({ exerciseId }) => exerciseId))),
  ];
  const { usable } = await models.Exercise.where((exercise) => exercise.id.in(ids))
    .where((exercise) =>
      or(
        and(exercise.ownerCoachId.isNull(), exercise.retiredAt.isNull()),
        exercise.ownerCoachId.eq(coachId),
      ),
    )
    .aggregate((exercises) => ({ usable: exercises.count() }));
  return usable === ids.length;
}
