import type { Orm } from "@formfuel/db/orm";
import { listOf, or } from "@formfuel/db/orm-client";
import {
  countSupersets,
  estimateDayMinutes,
  type IsoWeekday,
  type PlanFrequency,
  targetChangeDate,
  uuidv7,
} from "@formfuel/shared";
import { clearWeeklyTarget, flipPositions } from "./calendar";
import {
  canUseExercises,
  type DayInput,
  insertDays,
  insertExercises,
  type Models,
  readDays,
  titleOf,
} from "./plan-days";

// A coach's library: their plans and templates (PRD §6). A client's calendar is a plan too, a copy
// that calendar.ts keeps. Reads and writes go through Prisma 8.

/** A library plan's day cap, as in the builder. */
const MAX_LIBRARY_PLAN_DAYS = 14;

const COLUMNS = [
  "id",
  "title",
  "description",
  "isTemplate",
  "frequency",
  "weeklyTarget",
  "weeklyTargetMax",
  "suggestedWeekdays",
  "updatedAt",
] as const;

/** What the list and one plan both show of it. */
function toPlan<
  T extends {
    frequency: PlanFrequency;
    weeklyTargetMax: number | null;
    suggestedWeekdays: readonly (number | null)[] | null;
    updatedAt: Date;
  },
>(plan: T) {
  return {
    ...plan,
    weeklyTargetMax: plan.frequency === "flexible" ? plan.weeklyTargetMax : null,
    suggestedWeekdays: listOf(plan.suggestedWeekdays) as IsoWeekday[],
    updatedAt: plan.updatedAt.toISOString(),
  };
}

export interface PlanSaveInput {
  title: string;
  description: string | null;
  weeklyTarget: number | null;
  /** Left out: kept as they are. */
  frequency?: PlanFrequency | undefined;
  weeklyTargetMax?: number | null | undefined;
  suggestedWeekdays?: IsoWeekday[] | undefined;
  days: readonly (DayInput & { id?: string | undefined })[];
}

export function planService(getOrm: () => Orm) {
  const models = () => getOrm().orm.formfuel;

  /** One of the coach's plans with its days, a client's calendar included, or null. */
  async function get(coachId: string, planId: string) {
    const { Plan, PlanDay } = models();
    const plan = await Plan.select(...COLUMNS).first({ id: planId, ownerId: coachId });
    return plan && { ...toPlan(plan), days: await readDays(PlanDay.where({ planId })) };
  }

  /**
   * Who trains on the library plans now: the people whose calendar was last filled from
   * it. Only those the coach may see, their active clients or themselves in solo mode.
   */
  async function listTrainees(coachId: string) {
    const calendars = await models()
      .Assignment.select("clientId")
      .where({ coachId, endedAt: null })
      .where((calendar) =>
        or(
          calendar.clientId.eq(coachId),
          calendar.client.some((client) => client.clientLinks.some({ coachId, status: "active" })),
        ),
      )
      .include("plan", (plan) => plan.select("sourcePlanId"))
      .include("client", (client) =>
        client.select("displayName").include("invitesAccepted", (invites) =>
          invites
            .select("clientName")
            .where({ coachId })
            .orderBy((invite) => invite.acceptedAt.desc())
            .limit(1),
        ),
      )
      .all();
    return (
      calendars
        .map(({ clientId, plan, client }) => ({
          planId: plan!.sourcePlanId,
          id: clientId,
          // As in the coach's client list: the client's own name, else the one on the invite.
          displayName: client!.displayName || client!.invitesAccepted[0]?.clientName || "",
          isSelf: clientId === coachId,
        }))
        // The coach first, then clients by name.
        .toSorted(
          (a, b) =>
            Number(b.isSelf) - Number(a.isSelf) || a.displayName.localeCompare(b.displayName),
        )
    );
  }

  return {
    get,

    /** The coach's plans and templates, last saved first. Clients' calendars stay out. */
    async list(coachId: string) {
      const [plans, trainees] = await Promise.all([
        models()
          .Plan.select(...COLUMNS)
          .where({ ownerId: coachId, forClientId: null })
          .include("days", (days) =>
            days
              .select("title")
              .include("exercises", (exercises) =>
                exercises
                  .select("supersetGroup", "restSeconds")
                  .include("sets", (sets) => sets.select("setType", "targetDurationSeconds"))
                  .orderBy((row) => row.position.asc()),
              )
              .orderBy((day) => day.position.asc()),
          )
          .orderBy((plan) => plan.updatedAt.desc())
          .all(),
        listTrainees(coachId),
      ]);
      return plans.map(({ days, ...plan }) => ({
        ...toPlan(plan),
        dayCount: days.length,
        days: days.map(({ title, exercises }) => ({
          title,
          exerciseCount: exercises.length,
          estimatedMinutes: estimateDayMinutes(exercises),
        })),
        supersetCount: days.reduce((sum, day) => sum + countSupersets(day.exercises), 0),
        assignees: trainees
          .filter((trainee) => trainee.planId === plan.id)
          .map(({ planId: _planId, ...person }) => person),
      }));
    },

    /** Adds an empty plan. */
    async create(
      coachId: string,
      input: {
        title: string;
        description?: string | null | undefined;
        weeklyTarget?: number | null | undefined;
      },
    ) {
      const plan = await models()
        .Plan.select(...COLUMNS)
        .create({
          ownerId: coachId,
          title: input.title,
          description: input.description || null,
          weeklyTarget: input.weeklyTarget ?? null,
        });
      return { ...toPlan(plan), days: [] };
    },

    /**
     * Saves a library plan and returns it: its days that `input` names by id keep it, the others are new or go.
     * `calendar` when it is a client's calendar, which is edited one session at a time (PRD §8.3).
     */
    async save(coachId: string, planId: string, input: PlanSaveInput) {
      const result = await getOrm().transaction(async (tx) => {
        const tables = tx.orm.formfuel;
        const { Plan, PlanDay, PlanExercise } = tables;
        const plan = await Plan.select("forClientId").first({ id: planId, ownerId: coachId });
        if (!plan) return "notFound" as const;
        if (plan.forClientId !== null) return "calendar" as const;
        if (input.days.length > MAX_LIBRARY_PLAN_DAYS) return "tooManyDays" as const;
        if (!(await canUseExercises(tables, coachId, input.days)))
          return "invalidExercise" as const;

        // Before the days are read, so another save of this plan waits and then sees these days.
        const updated = await Plan.where({ id: planId }).updateAndCount({
          title: input.title,
          description: input.description || null,
          weeklyTarget: input.weeklyTarget,
          ...(input.frequency !== undefined && { frequency: input.frequency }),
          ...(input.weeklyTargetMax !== undefined && { weeklyTargetMax: input.weeklyTargetMax }),
          ...(input.suggestedWeekdays !== undefined && {
            suggestedWeekdays: input.suggestedWeekdays,
          }),
        });

        // Deleted meanwhile.
        if (updated === 0) return "notFound" as const;

        // Each stored day is kept once, by the first day that names it; what is left goes.
        const stored = await PlanDay.select("id").where({ planId }).all();
        const left = new Set(stored.map((day) => day.id));
        const days = input.days.map((day, position) => {
          const isKept = day.id !== undefined && left.delete(day.id);
          return { ...day, position, isKept, id: isKept ? day.id! : uuidv7() };
        });
        const kept = days.filter((day) => day.isKept);
        await PlanDay.where((day) => day.id.in([...left])).deleteAndCount();
        await PlanExercise.where((row) =>
          row.planDayId.in(kept.map((day) => day.id)),
        ).deleteAndCount();
        // Positions are unique, so the kept days move out of the way before they are reordered.
        await flipPositions(tables, planId);
        for (const day of kept) {
          await PlanDay.where({ id: day.id }).updateAndCount({
            position: day.position,
            ...titleOf(day),
          });
        }
        await insertExercises(tables, kept);
        await insertDays(
          tables,
          planId,
          days.filter((day) => !day.isKept),
        );
        return "saved" as const;
      });
      return result === "saved" ? ((await get(coachId, planId)) ?? "notFound") : result;
    },

    /**
     * Copies a plan or template into a new, independent plan (`asTemplate` false) or template
     * (PRD §5). Null when the coach has no such plan.
     */
    async copy(
      coachId: string,
      planId: string,
      { asTemplate, title }: { asTemplate: boolean; title?: string | undefined },
    ) {
      const copyId = await getOrm().transaction(async (tx) => {
        const { Plan, PlanDay } = tx.orm.formfuel;
        const source = await Plan.select(
          "title",
          "description",
          "frequency",
          "weeklyTarget",
          "weeklyTargetMax",
          "suggestedWeekdays",
        ).first({ id: planId, ownerId: coachId });
        if (!source) return null;
        const copy = await Plan.select("id").create({
          ...source,
          suggestedWeekdays: listOf(source.suggestedWeekdays),
          ownerId: coachId,
          isTemplate: asTemplate,
          title: title ?? source.title,
        });
        const days = await readDays(PlanDay.where({ planId }));
        await insertDays(
          tx.orm.formfuel,
          copy.id,
          days.map((day) => ({ ...day, id: uuidv7() })),
        );
        return copy.id;
      });
      return copyId && get(coachId, copyId);
    },

    /**
     * Deletes a plan. Clients keep the sessions they logged from it, and the calendars it was
     * spread on; deleting a client's calendar itself leaves them without one. False when the coach
     * has no such plan.
     */
    async remove(coachId: string, planId: string, now: Date): Promise<boolean> {
      return getOrm().transaction(async (tx) => {
        const tables = tx.orm.formfuel;
        const plan = await tables.Plan.select("id")
          .include("assignments", (calendars) =>
            calendars.select("clientId").where({ endedAt: null }),
          )
          .first({ id: planId, ownerId: coachId });
        if (!plan) return false;
        await unlinkSessions(tables, [planId]);
        await tables.Plan.where({ id: planId }).deleteAndCount();
        for (const { clientId } of plan.assignments) {
          await clearWeeklyTarget(tables, clientId, coachId, targetChangeDate(undefined, now));
        }
        return true;
      });
    },
  };
}

/**
 * Sessions let go of these plans before the plans are deleted, so logged history stays (PRD §5).
 * Leaving it to SET NULL fails: a session has three links into its plan, and Postgres checks the
 * others while clearing one.
 */
export async function unlinkSessions(models: Models, planIds: string[]): Promise<void> {
  await models.WorkoutSession.where((session) =>
    or(
      session.assignment.some((row) => row.planId.in(planIds)),
      session.planDay.some((row) => row.planId.in(planIds)),
      session.scheduledWorkout.some((row) =>
        row.assignment.some((calendar) => calendar.planId.in(planIds)),
      ),
    ),
  ).updateAndCount({ assignmentId: null, planDayId: null, scheduledWorkoutId: null });
}

export type PlanService = ReturnType<typeof planService>;
