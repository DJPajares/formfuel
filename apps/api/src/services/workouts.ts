import type { Orm } from "@formfuel/db/orm";
import { BigNumber, listOf, or } from "@formfuel/db/orm-client";
import {
  CLIENT_NOTE_SUBJECTS,
  isTrackingMode,
  isWorkoutSection,
  type LoggedSetRecord,
  swapSuggestions,
  type WorkoutCopy,
  type WorkoutDayRecord,
  type WorkoutSessionRecord,
} from "@formfuel/shared";
import { bestWorkingSets } from "./history";
import { lastWriteWins, type SyncStatus, syncTimes } from "./last-write-wins";

// Live workout mode (PRD §9): the day a client is about to train, and the workouts and sets their
// devices log offline and sync (PRD §20.1). Reads and writes go through Prisma 8.

/** Whether a set was deleted only after its workout was finished. */
const removedAfterFinish = (
  set: { deletedAt: string | null; updatedAt: string },
  completedAt: Date | null,
): boolean =>
  set.deletedAt !== null && completedAt !== null && new Date(set.updatedAt) > completedAt;

export function workoutService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  /** For each exercise, the sets of the client's last finished workout that logged it. */
  async function lastSets(clientId: string, exerciseIds: string[]) {
    const { LoggedSet, Note } = models();
    // A workout in progress (this one) never counts.
    const logged = LoggedSet.where({ deletedAt: null })
      .where((set) => set.exerciseId.in(exerciseIds))
      .where((set) => set.session.some({ clientId, deletedAt: null }))
      .where((set) => set.session.some((session) => session.completedAt.isNotNull()));
    const latest = await logged
      .select("exerciseId", "sessionId")
      .orderBy([(set) => set.exerciseId.asc(), (set) => set.completedAt.desc()])
      .distinctOn("exerciseId")
      .all();
    const sessionIds = latest.map((set) => set.sessionId);
    const [sets, flags] = await Promise.all([
      logged
        .select(
          "exerciseId",
          "sessionId",
          "position",
          "setType",
          "reps",
          "loadKg",
          "durationSeconds",
          "exercisePosition",
          "prescribedLoadKg",
          "prescribedRepMin",
          "prescribedRepMax",
          "swappedFromExerciseId",
          "completedAt",
        )
        .where((set) => set.sessionId.in(sessionIds))
        .all(),
      // Pain that time holds back a heavier suggestion. Only where it was, never its text.
      Note.select("subjectId", "subjectPosition")
        .where({ authorId: clientId, kind: "pain", deletedAt: null })
        .where((note) => note.subject.in([...CLIENT_NOTE_SUBJECTS]))
        .where((note) => note.subjectId.in(sessionIds))
        .all(),
    ]);
    return sets
      .filter((set) =>
        latest.some(
          (last) => last.exerciseId === set.exerciseId && last.sessionId === set.sessionId,
        ),
      )
      .map(({ exercisePosition, ...set }) => ({
        ...set,
        loadKg: set.loadKg.toNumber(),
        prescribedLoadKg: set.prescribedLoadKg?.toNumber() ?? null,
        completedAt: set.completedAt.toISOString(),
        pain: flags.some(
          ({ subjectId, subjectPosition }) =>
            subjectId === set.sessionId &&
            (subjectPosition === null || subjectPosition === exercisePosition),
        ),
      }));
  }

  /** What the client can swap in: library exercises and, in solo mode, their own. */
  async function swapPool(clientId: string) {
    const rows = await models()
      .Exercise.select(
        "id",
        "name",
        "category",
        "equipment",
        "primaryMuscles",
        "imagePath",
        "videoUrl",
        "animationClip",
        "defaultCues",
      )
      .where({ retiredAt: null })
      .where((exercise) => or(exercise.ownerCoachId.isNull(), exercise.ownerCoachId.eq(clientId)))
      .all();
    return rows.map((exercise) => ({
      ...exercise,
      primaryMuscles: listOf(exercise.primaryMuscles),
      defaultCues: listOf(exercise.defaultCues),
    }));
  }

  /**
   * Moves the scheduled workout to the date it is trained on, remembering its own date; with every
   * workout started from it cancelled, puts it back (PRD §8.3).
   */
  async function followTrainedDate(clientId: string, scheduledId: string): Promise<void> {
    await getOrm().transaction(async (tx) => {
      const { ScheduledWorkout, WorkoutSession } = tx.orm.formfuel;
      const scheduled = await ScheduledWorkout.select("localDate", "originalLocalDate")
        .where((row) => row.assignment.some({ clientId }))
        // Two of its workouts synced at once take turns, so the last one sees both.
        .forNoKeyUpdate()
        .first({ id: scheduledId });
      if (!scheduled) return;
      const { localDate, originalLocalDate } = scheduled;
      const earliest = await WorkoutSession.select("localDate")
        .where({ scheduledWorkoutId: scheduledId, deletedAt: null })
        .orderBy([(session) => session.startedAt.asc(), (session) => session.id.asc()])
        .first();
      const row = ScheduledWorkout.where({ id: scheduledId });
      if (earliest) {
        if (earliest.localDate === localDate) return;
        await row.updateAndCount({
          localDate: earliest.localDate,
          originalLocalDate: originalLocalDate ?? localDate,
        });
      } else if (originalLocalDate !== null) {
        await row.updateAndCount({ localDate: originalLocalDate, originalLocalDate: null });
      }
    });
  }

  return {
    /**
     * A day of one of the client's calendars, ready to train, with last time's sets, what PRs are
     * measured against and exercises to swap in. Null when it isn't on one of them.
     */
    async getDay(clientId: string, dayId: string): Promise<WorkoutDayRecord | null> {
      const day = await models()
        .PlanDay.select("id", "title", "description")
        .where({ id: dayId })
        .where((row) => row.plan.some((plan) => plan.assignments.some({ clientId, endedAt: null })))
        .include("plan", (plan) =>
          plan
            .select("id")
            .include("assignments", (calendars) =>
              calendars.select("id").where({ clientId, endedAt: null }),
            ),
        )
        .include("exercises", (exercises) =>
          exercises
            .select(
              "position",
              "supersetGroup",
              "restSeconds",
              "trackingMode",
              "section",
              "activeRest",
              "cues",
            )
            .include("exercise", (exercise) =>
              exercise.select(
                "id",
                "name",
                "category",
                "equipment",
                "imagePath",
                "videoUrl",
                "animationClip",
                "primaryMuscles",
                "secondaryMuscles",
                "defaultCues",
              ),
            )
            .include("sets", (sets) =>
              sets
                .select(
                  "position",
                  "setType",
                  "repMin",
                  "repMax",
                  "targetLoadKg",
                  "targetRir",
                  "targetDurationSeconds",
                )
                .orderBy((set) => set.position.asc()),
            )
            .orderBy((row) => row.position.asc()),
        )
        .first();
      const assignment = day?.plan!.assignments[0];
      if (!day || !assignment) return null;

      const exerciseIds = [...new Set(day.exercises.map((row) => row.exercise!.id))];
      const alternatives = swapPool(clientId).then((pool) =>
        day.exercises.map(({ exercise }) =>
          swapSuggestions(
            { ...exercise!, primaryMuscles: listOf(exercise!.primaryMuscles) },
            pool,
          ).map(({ category: _category, ...option }) => option),
        ),
      );
      const [previousSets, options, recordSets] = await Promise.all([
        lastSets(clientId, exerciseIds),
        alternatives,
        alternatives.then((lists) =>
          bestWorkingSets(models(), clientId, [
            ...new Set([...exerciseIds, ...lists.flat().map((option) => option.id)]),
          ]),
        ),
      ]);
      return {
        assignmentId: assignment.id,
        dayId: day.id,
        title: day.title,
        description: day.description,
        exercises: day.exercises.map(({ exercise, sets, trackingMode, section, ...row }, index) => {
          const { id, defaultCues, primaryMuscles, secondaryMuscles, ...shown } = exercise!;
          const cues = listOf(row.cues);
          return {
            ...row,
            ...shown,
            exerciseId: id,
            trackingMode: trackingMode && isTrackingMode(trackingMode) ? trackingMode : null,
            section: isWorkoutSection(section) ? section : null,
            primaryMuscles: listOf(primaryMuscles),
            secondaryMuscles: listOf(secondaryMuscles),
            cues: cues.length > 0 ? cues : listOf(defaultCues),
            alternatives: options[index]!,
            sets: sets.map((set) => ({
              ...set,
              targetLoadKg: set.targetLoadKg?.toNumber() ?? null,
            })),
          };
        }),
        previousSets,
        recordSets,
      };
    },

    /**
     * The client's latest unfinished workout started since `since`, and workout `known` if it is
     * theirs, finished or deleted too. Each with all its sets, deleted ones included.
     */
    async listOpen(clientId: string, since: Date, known?: string): Promise<WorkoutCopy[]> {
      const sessions = models()
        .WorkoutSession.select(
          "id",
          "localDate",
          "assignmentId",
          "planDayId",
          "planDayTitle",
          "scheduledWorkoutId",
          "startedAt",
          "completedAt",
          "readinessEnergy",
          "readinessSoreness",
          "updatedAt",
          "deletedAt",
        )
        .where({ clientId })
        .include("sets", (sets) =>
          sets
            .select(
              "id",
              "sessionId",
              "exerciseId",
              "swappedFromExerciseId",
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
              "completedAt",
              "updatedAt",
              "deletedAt",
            )
            .orderBy((set) => set.id.asc()),
        );
      const [open, mine] = await Promise.all([
        sessions
          .where({ completedAt: null, deletedAt: null })
          .where((session) => session.startedAt.gte(since))
          .orderBy((session) => session.startedAt.desc())
          .first(),
        known === undefined ? null : sessions.first({ id: known }),
      ]);
      return [mine, open?.id === mine?.id ? null : open]
        .filter((row) => row !== null)
        .map(({ sets, ...row }) => ({
          session: {
            ...row,
            startedAt: row.startedAt.toISOString(),
            completedAt: row.completedAt?.toISOString() ?? null,
            updatedAt: row.updatedAt.toISOString(),
            deletedAt: row.deletedAt?.toISOString() ?? null,
          },
          sets: sets.map((set) => ({
            ...set,
            loadKg: set.loadKg.toNumber(),
            prescribedLoadKg: set.prescribedLoadKg?.toNumber() ?? null,
            completedAt: set.completedAt.toISOString(),
            updatedAt: set.updatedAt.toISOString(),
            deletedAt: set.deletedAt?.toISOString() ?? null,
          })),
        }));
    },

    /**
     * Upserts the client's workout by id when it is newer than the stored one (last write wins);
     * `forbidden` when the id is another user's. A link to a calendar, day or scheduled workout that
     * isn't the client's is dropped (stored as null), so history never points at someone else's plan.
     */
    async syncSession(clientId: string, record: WorkoutSessionRecord): Promise<SyncStatus> {
      const { Assignment, PlanDay, ScheduledWorkout, WorkoutSession } = models();
      const { id } = record;
      const assignment = record.assignmentId
        ? await Assignment.select("id", "planId").first({ id: record.assignmentId, clientId })
        : null;
      const planDay =
        assignment && record.planDayId
          ? await PlanDay.select("id").first({ id: record.planDayId, planId: assignment.planId })
          : null;
      const scheduled =
        assignment && record.scheduledWorkoutId
          ? await ScheduledWorkout.select("id").first({
              id: record.scheduledWorkoutId,
              assignmentId: assignment.id,
            })
          : null;
      // Null from a device that never heard of the answer given on another one: it stays.
      const { readinessEnergy = null, readinessSoreness = null } = record;
      const data = {
        localDate: record.localDate,
        assignmentId: assignment?.id ?? null,
        planDayId: planDay?.id ?? null,
        // Undefined from older builds: the stored link stays.
        ...(record.scheduledWorkoutId !== undefined && {
          scheduledWorkoutId: scheduled?.id ?? null,
        }),
        planDayTitle: record.planDayTitle,
        startedAt: new Date(record.startedAt),
        completedAt: record.completedAt === null ? null : new Date(record.completedAt),
        ...(readinessEnergy !== null && { readinessEnergy }),
        ...(readinessSoreness !== null && { readinessSoreness }),
        ...syncTimes(record),
      };
      const finishes = data.completedAt !== null && data.deletedAt === null;
      const outcome = await lastWriteWins(clientId, record.updatedAt, {
        // A finished workout is final: a device that still shows it open can't cancel or reopen it.
        // Nor can it reopen one cancelled on another device; finishing it there still counts.
        updateIfOlder: () =>
          WorkoutSession.where({ id, clientId })
            .where((session) => session.updatedAt.lt(data.updatedAt))
            .with((row) => !finishes && row.where({ completedAt: null }))
            .with(
              (row) =>
                data.completedAt === null &&
                data.deletedAt === null &&
                row.where({ deletedAt: null }),
            )
            .updateAndCount(data),
        find: () => WorkoutSession.select("clientId", "updatedAt").first({ id }),
        create: () => WorkoutSession.select("id").create({ id, clientId, ...data }),
      });
      if (outcome !== "applied") return outcome;
      if (data.completedAt !== null) {
        // The first time the server stores the completion, for the coach's inbox.
        await WorkoutSession.where({ id, clientId, completedReceivedAt: null })
          .where((session) => session.completedAt.isNotNull())
          .updateAndCount({ completedReceivedAt: new Date() });
      }
      const scheduledId =
        record.scheduledWorkoutId === undefined
          ? (await WorkoutSession.select("scheduledWorkoutId").first({ id }))?.scheduledWorkoutId
          : scheduled?.id;
      if (scheduledId) await followTrainedDate(clientId, scheduledId);
      return outcome;
    },

    /**
     * Like syncSession, for a set in one of the client's workouts. `retry` when the workout hasn't
     * synced yet; `forbidden` when it is someone else's or the client was never given the exercise.
     */
    async syncSet(clientId: string, record: LoggedSetRecord): Promise<SyncStatus> {
      const { Exercise, LoggedSet, WorkoutSession } = models();
      const { id, sessionId } = record;
      // The performed exercise and, after a swap, the plan's one.
      const exerciseIds = [
        ...new Set([record.exerciseId, record.swappedFromExerciseId ?? record.exerciseId]),
      ];
      const [session, { usable }] = await Promise.all([
        WorkoutSession.select("clientId", "completedAt").first({ id: sessionId }),
        // Each must be a library exercise, the client's own, or from a plan the client has been
        // assigned: never another coach's private exercise the client was never given. Retired ones
        // count, so sets logged offline before the coach deleted their account still save.
        Exercise.where((exercise) => exercise.id.in(exerciseIds))
          .where((exercise) =>
            or(
              exercise.ownerCoachId.isNull(),
              exercise.ownerCoachId.eq(clientId),
              exercise.planExercises.some((planned) =>
                planned.planDay.some((day) =>
                  day.plan.some((plan) => plan.assignments.some({ clientId })),
                ),
              ),
            ),
          )
          .aggregate((exercises) => ({ usable: exercises.count() })),
      ]);
      if (!session) return "retry";
      if (session.clientId !== clientId || usable !== exerciseIds.length) return "forbidden";
      // A device that still shows a finished workout open can't remove its sets, except one logged
      // twice.
      if (removedAfterFinish(record, session.completedAt)) {
        const { exercisePosition, position } = record;
        const twin = await LoggedSet.select("id")
          .where({ sessionId, exercisePosition, position, deletedAt: null })
          .where((set) => set.id.neq(id))
          .first();
        if (!twin) return "stale";
      }
      const data = {
        exerciseId: record.exerciseId,
        exercisePosition: record.exercisePosition,
        position: record.position,
        setType: record.setType,
        reps: record.reps,
        loadKg: new BigNumber(record.loadKg),
        durationSeconds: record.durationSeconds ?? null,
        prescribedRepMin: record.prescribedRepMin,
        prescribedRepMax: record.prescribedRepMax,
        prescribedLoadKg:
          record.prescribedLoadKg === null ? null : new BigNumber(record.prescribedLoadKg),
        prescribedRir: record.prescribedRir,
        prescribedDurationSeconds: record.prescribedDurationSeconds ?? null,
        swappedFromExerciseId: record.swappedFromExerciseId,
        completedAt: new Date(record.completedAt),
        ...syncTimes(record),
      };
      return lastWriteWins(clientId, record.updatedAt, {
        // A set never moves to another workout: the update matches its stored one.
        updateIfOlder: () =>
          LoggedSet.where({ id, sessionId })
            .where((set) => set.session.some({ clientId }))
            .where((set) => set.updatedAt.lt(data.updatedAt))
            .updateAndCount(data),
        find: async () => {
          const row = await LoggedSet.select("sessionId", "updatedAt")
            .include("session", (stored) => stored.select("clientId"))
            .first({ id });
          if (!row) return null;
          // Someone else's set, or this id under another workout: either way not this update.
          const mine = row.session!.clientId === clientId && row.sessionId === sessionId;
          return { clientId: mine ? clientId : "", updatedAt: row.updatedAt };
        },
        create: () => LoggedSet.select("id").create({ id, sessionId, ...data }),
      });
    },
  };
}

export type WorkoutService = ReturnType<typeof workoutService>;
