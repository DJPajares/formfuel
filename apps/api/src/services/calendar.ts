import { isUniqueViolation, type Orm, type RowOf } from "@formfuel/db/orm";
import { and, listOf, or } from "@formfuel/db/orm-client";
import {
  addDays,
  dayMuscleTags,
  estimateDayMinutes,
  isClientMoveAllowed,
  isScheduledLive,
  repeatRange,
  scheduledWeek,
  sortScheduled,
  targetChangeDate,
  uuidv7,
  weekOf,
} from "@formfuel/shared";
import {
  canUseExercises,
  titleOf,
  type DayInput,
  insertDays,
  insertExercises,
  type Models,
  type PlanDayRecord,
  readDays,
} from "./plan-days";

// Each client's calendar: the workouts a coach, or the client in solo mode, planned on their own
// calendar dates (PRD §8.3). Reads and writes go through Prisma 8.
//
// A calendar is an assignment that hasn't ended, and its plan: a copy made for the client, holding
// one day for each date. A client has one calendar from each coach. Methods take the calendar's id
// from `idOf`, never from a request, so they only ever reach that client's and that planner's.

/** The most workouts a client's calendar holds that aren't done (PRD §8.3). Each date has its
 *  own session, so this is about a year of training ahead. */
const MAX_CALENDAR_DAYS = 400;

/** How long a calendar keeps a finished workout's own copy, so its last weeks can be repeated. */
const KEEP_DONE_DAYS = 56;

/** A plan day on one of the client's calendar dates (PRD §8.3). */
export interface ScheduledWorkoutRecord {
  id: string;
  assignmentId: string;
  /** Null once the plan day was deleted. */
  planDayId: string | null;
  /** The day's current title, or the copy made when it was scheduled once the day is gone. */
  title: string;
  localDate: string;
  /** The date of the earliest non-deleted session started from it, or null while unstarted. */
  startedDate: string | null;
  /** The date of the completed session started from it, or null while it isn't done. */
  doneDate: string | null;
  /** The date it was planned on, when the client moved it to another day themselves. */
  movedFrom: string | null;
  /** The date its planner chose, wherever the client moved or trained it. */
  plannedOn: string;
}

/** A stored scheduled workout with its sessions that aren't deleted, in the order they started. */
export interface ScheduledRow {
  id: string;
  assignmentId: string;
  planDayId: string | null;
  dayTitle: string;
  localDate: string;
  originalLocalDate: string | null;
  clientMovedFrom: string | null;
  planDay: { title: string } | null;
  sessions: readonly { localDate: string; completedAt: Date | null }[];
}

function toScheduledRecord(row: ScheduledRow): ScheduledWorkoutRecord {
  const done = row.sessions
    .filter((session) => session.completedAt !== null)
    .toSorted((a, b) => a.completedAt!.getTime() - b.completedAt!.getTime())[0];
  return {
    id: row.id,
    assignmentId: row.assignmentId,
    planDayId: row.planDayId,
    title: row.planDay?.title ?? row.dayTitle,
    localDate: row.localDate,
    startedDate: row.sessions[0]?.localDate ?? null,
    doneDate: done?.localDate ?? null,
    // Trained on its planned date after all, it isn't moved.
    movedFrom: row.clientMovedFrom === row.localDate ? null : row.clientMovedFrom,
    plannedOn: row.clientMovedFrom ?? row.originalLocalDate ?? row.localDate,
  };
}

/** A scheduled workout as the shared rules read it. */
export const scheduledRef = (entry: ScheduledWorkoutRecord) => ({
  localDate: entry.localDate,
  done: entry.doneDate !== null,
  inProgress: entry.doneDate === null && entry.startedDate !== null,
  hasDay: entry.planDayId !== null,
});

/** A scheduled workout as the API sends it (PRD §8.3). */
export const toScheduledDto = (entry: ScheduledWorkoutRecord) => ({
  id: entry.id,
  dayId: entry.planDayId,
  title: entry.title,
  localDate: entry.localDate,
  startedDate: entry.startedDate,
  doneDate: entry.doneDate,
  movedFrom: entry.movedFrom,
});

/** One session on the client's calendar, as the session editor opens it (PRD §8.3). */
export interface ScheduledSession {
  id: string;
  localDate: string;
  /** The client started or did it, so it stays as they have it: it can't be edited. */
  locked: boolean;
  day: PlanDayRecord;
}

/**
 * One workout to put on a calendar: a copy of a stored day, one of the coach's library plans' or
 * of this calendar itself, or a new, empty session with a title.
 */
export type CalendarEntry = { id: string; localDate: string } & (
  { dayId: string } | { title: string }
);

export interface AddToCalendarInput {
  entries: readonly CalendarEntry[];
  /** First removes the calendar's workouts dated in this range that the client hasn't started. */
  replace: { from: string; to: string } | null;
  /** The title of the client's calendar, when one is made. */
  calendarTitle: string;
  /** The library plan being spread, if any: the plans list shows the client as training on it. */
  planId: string | null;
}

/** Undoes a change to the calendar that can't go through. */
class CalendarAborted extends Error {
  constructor(readonly result: "notFound" | "full") {
    super(result);
  }
}

/** The client started it (in progress or done), so it stays as they have it. */
const isStarted = (row: RowOf<"ScheduledWorkout">) => row.sessions.some({ deletedAt: null });
const isUnstarted = (row: RowOf<"ScheduledWorkout">) => row.sessions.none({ deletedAt: null });
const isNotDone = (row: RowOf<"ScheduledWorkout">) =>
  row.sessions.none((session) => and(session.completedAt.isNotNull(), session.deletedAt.isNull()));

/** The client's calendar from this planner: their coach, or themselves in solo mode. */
const calendarOf = (models: Models, clientId: string, plannerId: string) =>
  models.Assignment.where({ clientId, coachId: plannerId, endedAt: null });

/**
 * From `localDate` on, the client has no weekly target from this coach: a calendar's weeks count
 * the workouts scheduled in them. One dated later (a fallback date is a day ahead, see
 * targetChangeDate) goes, so it can't override this newer change.
 */
export async function clearWeeklyTarget(
  models: Models,
  clientId: string,
  coachId: string,
  localDate: string,
): Promise<void> {
  await models.WeeklyTargetChange.where({ clientId, coachId })
    .where((change) => change.effectiveFrom.gt(localDate))
    .deleteAndCount();
  await models.WeeklyTargetChange.upsert({
    conflictOn: ["clientId", "coachId", "effectiveFrom"],
    create: { clientId, coachId, weeklyTarget: null, effectiveFrom: localDate },
    update: { weeklyTarget: null },
  });
}

/** Ends the client's calendar from this coach, if they have one. Logged sessions don't change. */
export async function endCalendar(
  models: Models,
  clientId: string,
  coachId: string,
  now: Date,
): Promise<void> {
  const calendar = await calendarOf(models, clientId, coachId).select("id", "startsOn").first();
  if (!calendar) return;
  // The server has no client date, so its last day is the latest date anywhere on Earth, and what
  // wasn't started goes after it: no time zone loses its history.
  const lastDay = targetChangeDate(undefined, now);
  await models.ScheduledWorkout.where({ assignmentId: calendar.id })
    .where((row) => row.localDate.gt(lastDay))
    .where(isUnstarted)
    .deleteAndCount();
  const { startsOn } = calendar;
  await models.Assignment.where({ id: calendar.id }).updateAndCount({
    endedAt: now,
    endedOn: startsOn !== null && startsOn > lastDay ? startsOn : lastDay,
  });
  await clearWeeklyTarget(models, clientId, coachId, lastDay);
}

/**
 * A client calendar's display title, derived from the client's current `displayName` so renaming
 * them updates every screen (including existing rows that baked an older name into `Plan.title`).
 */
function calendarPlanTitle({
  stored,
  forClientId,
  self,
  clientName,
}: {
  stored: string;
  forClientId: string | null;
  self: boolean;
  clientName: string;
}): string {
  const generated =
    forClientId !== null &&
    (stored === "Training" || stored === "My training" || /['’]s training$/i.test(stored));
  if (!generated) return stored;
  if (self) return "My training";
  const name = clientName.trim();
  return name ? `${name}'s training` : "Training";
}

/** The client's calendar from this coach; a new, empty one starting today when they have none. */
async function ensureCalendar(
  models: Models,
  coachId: string,
  clientId: string,
  title: string,
  now: Date,
  localDate: string,
) {
  const current = await calendarOf(models, clientId, coachId)
    .select("id", "planId")
    .include("plan", (plan) => plan.select("forClientId"))
    .first();
  if (current?.plan!.forClientId === clientId) return current;
  // From before every client had their own copy, this one follows a library plan. Writing to it
  // would change the coach's plan, so it ends.
  if (current) await endCalendar(models, clientId, coachId, now);
  const plan = await models.Plan.select("id").create({
    ownerId: coachId,
    title,
    forClientId: clientId,
  });
  const created = await models.Assignment.select("id", "planId").create({
    planId: plan.id,
    clientId,
    coachId,
    startedAt: now,
    // The column's default is from when a plan could be a rotation.
    scheduleMode: "calendar",
    startsOn: localDate,
  });
  // A device date far from the server's never rewrites an earlier week's target.
  await clearWeeklyTarget(models, clientId, coachId, targetChangeDate(localDate, now));
  return created;
}

/** The position after a plan's last day. */
async function nextPosition(models: Models, planId: string): Promise<number> {
  const { last } = await models.PlanDay.where({ planId }).aggregate((days) => ({
    last: days.max("position"),
  }));
  return (last ?? -1) + 1;
}

/** Makes a plan's day positions 0, 1, 2... again, through negatives because they are unique. */
async function renumberDays(models: Models, planId: string): Promise<void> {
  const days = await models.PlanDay.select("id")
    .where({ planId })
    .orderBy((day) => day.position.asc())
    .all();
  await flipPositions(models, planId);
  for (const [position, { id }] of days.entries()) {
    await models.PlanDay.where({ id }).updateAndCount({ position });
  }
}

/** Moves a plan's days out of the way of positions 0, 1, 2..., in the opposite order. */
export async function flipPositions(models: Models, planId: string): Promise<void> {
  await models.PlanDay.where({ planId }).updateAndCount((day, { fns }) => ({
    position: fns.raw`-1 - ${day.position}`.returns("pg/int2@1"),
  }));
}

/** Scheduled workouts by date, with what a ScheduledWorkoutRecord is made of. */
export async function readScheduled(
  rows: Models["ScheduledWorkout"],
): Promise<ScheduledWorkoutRecord[]> {
  const stored = await rows
    .select(
      "id",
      "assignmentId",
      "planDayId",
      "dayTitle",
      "localDate",
      "originalLocalDate",
      "clientMovedFrom",
    )
    .include("planDay", (day) => day.select("title"))
    .include("sessions", (sessions) =>
      sessions
        .select("localDate", "completedAt")
        .where({ deletedAt: null })
        .orderBy((session) => session.startedAt.asc()),
    )
    .orderBy([(row) => row.localDate.asc(), (row) => row.id.asc()])
    .all();
  return stored.map(toScheduledRecord);
}

export function calendarService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  /** Why a change to a workout matched nothing. */
  const refusal = async (calendarId: string, id: string): Promise<"locked" | "notFound"> => {
    const row = await models()
      .ScheduledWorkout.select("id")
      .first({ id, assignmentId: calendarId });
    return row ? "locked" : "notFound";
  };

  /** The id of the client's calendar from this planner. Null planner: nobody plans for them. */
  async function idOf(clientId: string, plannerId: string | null): Promise<string | null> {
    if (plannerId === null) return null;
    const calendar = await calendarOf(models(), clientId, plannerId).select("id").first();
    return calendar?.id ?? null;
  }

  /** The calendar's workouts dated `from` to `to`, inclusive; all of them without dates. */
  function list(calendarId: string, range?: { from: string; to: string }) {
    return readScheduled(
      models()
        .ScheduledWorkout.where({ assignmentId: calendarId })
        .with(
          (all) =>
            range &&
            all
              .where((row) => row.localDate.gte(range.from))
              .where((row) => row.localDate.lte(range.to)),
        ),
    );
  }

  async function getSession(calendarId: string, id: string): Promise<ScheduledSession | null> {
    const { PlanDay, ScheduledWorkout } = models();
    const row = await ScheduledWorkout.select("id", "localDate", "planDayId")
      .include("sessions", (sessions) => sessions.select("id").where({ deletedAt: null }).limit(1))
      .first({ id, assignmentId: calendarId });
    if (!row || row.planDayId === null) return null;
    const [day] = await readDays(PlanDay.where({ id: row.planDayId }));
    if (!day) return null;
    return { id: row.id, localDate: row.localDate, locked: row.sessions.length > 0, day };
  }

  return {
    idOf,
    list,

    /** Workouts dated `from` to `to` on any calendar this planner made for the client, ended ones
     *  too: a past week counts whatever was scheduled in it. */
    listPast(clientId: string, plannerId: string, from: string, to: string) {
      return readScheduled(
        models()
          .ScheduledWorkout.where((row) => row.assignment.some({ clientId, coachId: plannerId }))
          .where((row) => row.localDate.gte(from))
          .where((row) => row.localDate.lte(to)),
      );
    },

    /**
     * The client's calendar from `plannerId` as Today shows it: this week's and next week's
     * workouts, today's as Next up, and this week's progress (PRD §8.3). `today` is the caller's
     * device date.
     */
    async overview(clientId: string, plannerId: string | null, today: string) {
      if (plannerId === null) return null;
      const { PlanDay, ScheduledWorkout } = models();
      const calendar = await calendarOf(models(), clientId, plannerId)
        .select("id", "planId", "startedAt")
        .include("plan", (plan) => plan.select("title", "sourcePlanId", "forClientId"))
        .include("client", (client) => client.select("displayName"))
        .first();
      if (!calendar) return null;

      const { start } = weekOf(today);
      // This week and next, so Today opens offline through next week.
      const horizon = addDays(start, 13);
      const [scheduled, [next]] = await Promise.all([
        list(calendar.id, { from: start, to: horizon }),
        readScheduled(
          ScheduledWorkout.where({ assignmentId: calendar.id })
            .where((row) => row.localDate.gt(horizon))
            .where((row) => row.planDayId.isNotNull())
            .where(isNotDone)
            .limit(1),
        ),
      ]);
      const live = scheduled.filter((entry) => isScheduledLive(scheduledRef(entry), today));
      const shown = [...live, ...(next ? [next] : [])].flatMap(({ planDayId }) => planDayId ?? []);
      const rows = await PlanDay.select("id", "position", "title", "description")
        .where((day) => day.id.in(shown))
        .include("exercises", (exercises) =>
          exercises
            .select("restSeconds", "supersetGroup")
            .include("exercise", (exercise) => exercise.select("primaryMuscles"))
            .include("sets", (sets) =>
              sets.select("setType", "targetDurationSeconds").orderBy((set) => set.position.asc()),
            )
            .orderBy((row) => row.position.asc()),
        )
        .orderBy((day) => day.position.asc())
        .all();
      // Each day with the same header the Plan screen and Next up show (PRD §8).
      const days = rows.map(({ id, exercises, ...day }) => ({
        dayId: id,
        ...day,
        muscleTags: dayMuscleTags(
          exercises.map(({ exercise }) => ({ primaryMuscles: listOf(exercise!.primaryMuscles) })),
        ),
        estimatedMinutes: estimateDayMinutes(exercises),
      }));

      // Today's first scheduled workout that isn't done yet; none on a rest day.
      const todays = live.find((entry) => entry.localDate === today && entry.doneDate === null);
      const week = scheduledWeek({ today, entries: live.map(scheduledRef) });
      const planTitle = calendarPlanTitle({
        stored: calendar.plan!.title,
        forClientId: calendar.plan!.forClientId,
        self: clientId === plannerId,
        clientName: calendar.client!.displayName,
      });
      return {
        id: calendar.id,
        planId: calendar.planId,
        sourcePlanId: calendar.plan!.sourcePlanId,
        planTitle,
        scheduleMode: "calendar" as const,
        startedAt: calendar.startedAt.toISOString(),
        dayCount: days.length,
        nextUp: days.find((day) => day.dayId === todays?.planDayId) ?? null,
        days,
        week: { ...week, target: week.target === 0 ? null : week.target },
        calendar: { entries: live.map(toScheduledDto), next: next ? toScheduledDto(next) : null },
      };
    },

    /**
     * Every workout on the calendar once, by title, soonest first, to add again as a session; its
     * last date; and its last weeks, to repeat. `today` is the planner's.
     */
    async workouts(calendarId: string, today: string) {
      const entries = await list(calendarId);
      const byTitle = new Map<string, { dayId: string; title: string; next: string | null }>();
      for (const { planDayId, title, localDate, doneDate } of entries) {
        if (planDayId === null) continue;
        const next = localDate >= today && doneDate === null ? localDate : null;
        // Entries come by date: keep the latest copy (its newest edits) until one is upcoming,
        // then the first upcoming copy, the soonest.
        if (!byTitle.get(title)?.next) byTitle.set(title, { dayId: planDayId, title, next });
      }
      const planned = sortScheduled(
        entries.map(({ id, plannedOn, planDayId, title }) => ({
          id,
          localDate: plannedOn,
          dayId: planDayId,
          title,
        })),
      );
      const lastPlanned = planned.at(-1)?.localDate;
      const from = lastPlanned && repeatRange(lastPlanned).from;
      return {
        workouts: [...byTitle.values()].toSorted(
          (a, b) => (a.next ?? "~").localeCompare(b.next ?? "~") || a.title.localeCompare(b.title),
        ),
        lastDate: entries.at(-1)?.localDate ?? null,
        lastWeeks: from ? planned.filter(({ localDate }) => localDate >= from) : [],
      };
    },

    /**
     * Places the calendar's own days on dates, such as to undo a removal. Ids already stored are
     * left as they are, so a repeated write changes nothing. With `replaceFrom`, first removes the
     * workouts dated on or after it that the client hasn't started. False when a day isn't on
     * this calendar; nothing is written then.
     */
    async place(
      calendarId: string,
      entries: readonly { id: string; dayId: string; localDate: string }[],
      replaceFrom: string | null,
    ): Promise<boolean> {
      const dayIds = [...new Set(entries.map((entry) => entry.dayId))];
      const days = await models()
        .PlanDay.select("id", "title")
        .where((day) => day.id.in(dayIds))
        .where((day) => day.plan.some((plan) => plan.assignments.some({ id: calendarId })))
        .all();
      if (days.length !== dayIds.length) return false;
      const titles = new Map(days.map((day) => [day.id, day.title]));
      await getOrm().transaction(async (tx) => {
        const { ScheduledWorkout } = tx.orm.formfuel;
        if (replaceFrom !== null) {
          await ScheduledWorkout.where({ assignmentId: calendarId })
            .where((row) => row.localDate.gte(replaceFrom))
            .where(isUnstarted)
            .deleteAndCount();
        }
        await ScheduledWorkout.createAndCount(
          entries.map(({ id, dayId, localDate }) => ({
            id,
            assignmentId: calendarId,
            planDayId: dayId,
            dayTitle: titles.get(dayId)!,
            localDate,
          })),
          { onConflict: "skip" },
        );
      });
      return true;
    },

    /** The planner moves a workout to another date, unless the client started it. */
    async move(
      calendarId: string,
      id: string,
      localDate: string,
    ): Promise<"moved" | "notFound" | "locked"> {
      const moved = await models()
        .ScheduledWorkout.where({ id, assignmentId: calendarId })
        .where(isUnstarted)
        .updateAndCount({
          localDate,
          originalLocalDate: null,
          clientMovedAt: null,
          clientMovedFrom: null,
        });
      return moved > 0 ? "moved" : refusal(calendarId, id);
    },

    /**
     * The client's own move, within the limits of `isClientMoveAllowed`. Their coach is told.
     * `from` is the date it was on when the client chose: on another one by now, their coach
     * moved it.
     */
    async moveByClient(
      calendarId: string,
      id: string,
      localDate: string,
      from: string | null,
      now: Date,
    ): Promise<"moved" | "notFound" | "locked" | "outOfRange" | "changed"> {
      const workout = models().ScheduledWorkout.where({ id, assignmentId: calendarId });
      const row = await workout.select("localDate", "clientMovedFrom").first();
      if (!row) return "notFound";
      // Moved there already: the answer to the first try got lost.
      if (from !== null && row.localDate !== from) {
        return row.localDate === localDate ? "moved" : "changed";
      }
      const plannedOn = row.clientMovedFrom ?? row.localDate;
      const allowed = isClientMoveAllowed(
        { from: row.localDate, to: localDate, plannedOn },
        now.toISOString().slice(0, 10),
      );
      if (!allowed) return "outOfRange";
      // Back on the date it was planned on, nothing is left of the move.
      const isBack = localDate === plannedOn;
      const moved = await workout
        // Only from the date it was checked on, and not once it is started.
        .where({ localDate: row.localDate })
        .where(isUnstarted)
        .updateAndCount({
          localDate,
          originalLocalDate: null,
          clientMovedAt: isBack ? null : now,
          clientMovedFrom: isBack ? null : plannedOn,
        });
      if (moved > 0) return "moved";
      // Started, or moved or removed since it was read.
      return (await workout.select("id").where(isStarted).first()) ? "locked" : "changed";
    },

    /**
     * Removes a workout, unless the client started it: then it is history that past weeks count.
     * Its copy stays until the calendar next changes, so Undo can put it back.
     */
    async remove(calendarId: string, id: string): Promise<"removed" | "notFound" | "locked"> {
      const removed = await models()
        .ScheduledWorkout.where({ id, assignmentId: calendarId })
        .where(isUnstarted)
        .deleteAndCount();
      return removed > 0 ? "removed" : refusal(calendarId, id);
    },

    getSession,

    /**
     * Replaces one session's workout. Only that date changes: a workout it shares with other dates
     * is split off first. `invalidExercise` when an exercise isn't the library's or the planner's.
     */
    async saveSession(
      calendarId: string,
      id: string,
      input: DayInput,
    ): Promise<ScheduledSession | "notFound" | "locked" | "invalidExercise"> {
      const result = await getOrm().transaction(async (tx) => {
        const tables = tx.orm.formfuel;
        const { Assignment, Plan, PlanDay, PlanExercise, ScheduledWorkout } = tables;
        const calendar = await Assignment.select("planId", "coachId").first({ id: calendarId });
        if (!calendar) return "notFound" as const;
        const { planId, coachId } = calendar;
        // First, so another change to this calendar waits for this one. The exercise picker offers
        // the exercises of the plans saved last first.
        await Plan.where({ id: planId }).updateAndCount({ updatedAt: new Date() });
        const workout = ScheduledWorkout.where({ id, assignmentId: calendarId });
        const row = await workout
          .select("planDayId")
          // Once the client starts it (maybe offline), it is theirs: what they follow stays.
          .include("sessions", (sessions) =>
            sessions.select("id").where({ deletedAt: null }).limit(1),
          )
          .first();
        if (!row) return "notFound" as const;
        if (row.sessions.length > 0) return "locked" as const;
        if (!(await canUseExercises(tables, coachId, [input]))) return "invalidExercise" as const;

        const { title, exercises } = input;
        let dayId = row.planDayId;
        const shared =
          dayId !== null &&
          (await ScheduledWorkout.select("id")
            .where({ planDayId: dayId })
            .where((other) => other.id.neq(id))
            .first()) !== null;
        if (dayId === null || shared) {
          dayId = uuidv7();
          const position = await nextPosition(tables, planId);
          await insertDays(tables, planId, [{ id: dayId, position, ...input }]);
        } else {
          await PlanExercise.where({ planDayId: dayId }).deleteAndCount();
          await PlanDay.where({ id: dayId }).updateAndCount(titleOf(input));
          await insertExercises(tables, [{ id: dayId, exercises }]);
        }
        await workout.updateAndCount({ planDayId: dayId, dayTitle: title });
        return "saved" as const;
      });
      return result === "saved" ? ((await getSession(calendarId, id)) ?? "notFound") : result;
    },

    /**
     * Puts workouts on the client's calendar from this coach, starting one when they have none.
     * Every date gets its own copy of the workout, so editing or removing one session never
     * changes another, or the library plan. All or nothing: `notFound` when a source day or plan
     * isn't the coach's, `full` when the calendar would hold more than `MAX_CALENDAR_DAYS`
     * workouts, `conflict` when another request started a calendar at the same time.
     */
    async add(
      coachId: string,
      clientId: string,
      { entries, replace, calendarTitle, planId }: AddToCalendarInput,
      now: Date,
      localDate: string,
    ): Promise<{ planId: string } | "notFound" | "full" | "conflict"> {
      try {
        return await getOrm().transaction(async (tx) => {
          const tables = tx.orm.formfuel;
          const { Plan, PlanDay, ScheduledWorkout } = tables;
          const calendar = await ensureCalendar(
            tables,
            coachId,
            clientId,
            calendarTitle,
            now,
            localDate,
          );
          const library = Plan.where({ ownerId: coachId, forClientId: null });
          if (planId !== null && !(await library.select("id").first({ id: planId }))) {
            throw new CalendarAborted("notFound");
          }
          await Plan.where({ id: calendar.planId }).updateAndCount({
            // The exercise picker offers the exercises of the plans saved last first.
            updatedAt: now,
            ...(planId !== null && { sourcePlanId: planId }),
          });

          const sourceIds = [
            ...new Set(entries.flatMap((entry) => ("dayId" in entry ? [entry.dayId] : []))),
          ];
          const sources = await readDays(
            PlanDay.where((day) => day.id.in(sourceIds)).where((day) =>
              or(
                day.planId.eq(calendar.planId),
                day.plan.some({ ownerId: coachId, forClientId: null }),
              ),
            ),
          );
          if (sources.length !== sourceIds.length) throw new CalendarAborted("notFound");
          const sourceOf = new Map(sources.map((source) => [source.id, source]));

          if (replace) {
            await ScheduledWorkout.where({ assignmentId: calendar.id })
              .where((row) => row.localDate.gte(replace.from))
              .where((row) => row.localDate.lte(replace.to))
              .where(isUnstarted)
              .deleteAndCount();
          }
          // After any replacing, a retry leaves stored sessions as they are, with no new copies.
          const stored = await ScheduledWorkout.select("id")
            .where((row) => row.id.in(entries.map((entry) => entry.id)))
            .all();
          const storedIds = new Set(stored.map((row) => row.id));
          const first = await nextPosition(tables, calendar.planId);
          const added = entries
            .filter((entry) => !storedIds.has(entry.id))
            .map((entry, index) => {
              const { title, description, exercises }: DayInput =
                "dayId" in entry
                  ? sourceOf.get(entry.dayId)!
                  : { title: entry.title, description: null, exercises: [] };
              const day = { id: uuidv7(), position: first + index, title, description, exercises };
              return { entry, day };
            });
          await insertDays(
            tables,
            calendar.planId,
            added.map(({ day }) => day),
          );
          await ScheduledWorkout.createAndCount(
            added.map(({ entry, day }) => ({
              id: entry.id,
              assignmentId: calendar.id,
              planDayId: day.id,
              dayTitle: day.title,
              localDate: entry.localDate,
            })),
            // The same request at the same time stored it first: this copy is unused, so it goes.
            { onConflict: "skip" },
          );

          await pruneDays(tables, calendar.planId, localDate);
          const { open } = await ScheduledWorkout.where({ assignmentId: calendar.id })
            .where((row) => row.planDayId.isNotNull())
            .where(isNotDone)
            .aggregate((rows) => ({ open: rows.count() }));
          if (open > MAX_CALENDAR_DAYS) throw new CalendarAborted("full");
          // Positions only order a calendar's copies, so gaps are fine; they restart well before
          // they outgrow their column.
          if (first + added.length > 10_000) await renumberDays(tables, calendar.planId);
          return { planId: calendar.planId };
        });
      } catch (err) {
        if (err instanceof CalendarAborted) return err.result;
        if (isUniqueViolation(err)) return "conflict";
        throw err;
      }
    },
  };
}

/**
 * Removes the calendar's days that are of no more use. One goes some weeks after every workout on
 * it is done (history keeps its title): until then the coach can repeat it. A missed workout keeps
 * its day, so the client can still do it late. One no date uses goes too, such as a removed
 * session's (kept for Undo until now), unless the client is training it.
 */
async function pruneDays(models: Models, planId: string, localDate: string): Promise<void> {
  const recent = addDays(localDate, -KEEP_DONE_DAYS);
  await models.PlanDay.where({ planId })
    .where((day) => day.scheduled.none((row) => or(isNotDone(row), row.localDate.gte(recent))))
    .where((day) =>
      or(day.scheduled.some(), day.sessions.none({ completedAt: null, deletedAt: null })),
    )
    .deleteAndCount();
}

export type CalendarService = ReturnType<typeof calendarService>;
