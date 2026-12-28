import { createRoute, z } from "@hono/zod-openapi";
import {
  DESCRIPTION_MAX,
  MAX_WEEKLY_TARGET,
  MIN_WEEKLY_TARGET,
  normalizeSupersetGroups,
  PLAN_FREQUENCIES,
  SET_LIMITS,
  SET_TYPES,
  TRACKING_MODES,
  WORKOUT_SECTIONS,
} from "@formfuel/shared";
import { requireCoach } from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { PlanService } from "../services/plans";
import { ExerciseSummarySchema } from "./exercises";

const SetTypeSchema = z.enum(SET_TYPES);

const DayCountSchema = z.int().min(MIN_WEEKLY_TARGET).max(MAX_WEEKLY_TARGET);
export const IsoWeekdaySchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);

/** A plan's block settings (PRD §6.1, §8.5). */
export const BlockSettingsSchema = z.object({
  frequency: z.enum(PLAN_FREQUENCIES).openapi({
    description:
      "Strict: exactly `weeklyTarget` a week. Flexible: `weeklyTarget` to `weeklyTargetMax`.",
  }),
  weeklyTarget: DayCountSchema.nullable(),
  weeklyTargetMax: DayCountSchema.nullable(),
  suggestedWeekdays: z.array(IsoWeekdaySchema).max(7).openapi({
    description: "ISO weekdays (1 = Monday) that calendar quick fill suggests.",
  }),
});

export const PlanSetSchema = z
  .object({
    id: z.uuid(),
    position: z.int().min(0),
    setType: SetTypeSchema,
    repMin: z.int().min(0),
    repMax: z.int().min(0),
    targetLoadKg: z.number().min(0).nullable(),
    targetRir: z.int().min(0).nullable(),
    targetDurationSeconds: z.int().min(1).nullable(),
  })
  .openapi("PlanSet");

export const PlanExerciseSchema = z
  .object({
    id: z.uuid(),
    position: z.int().min(0),
    exerciseId: z.uuid(),
    supersetGroup: z.int().min(1).nullable().openapi({
      description:
        "Adjacent exercises in a day with the same number form a superset (PRD §6). Null = none.",
    }),
    restSeconds: z.int().min(0),
    trackingMode: z.enum(TRACKING_MODES).nullable(),
    section: z.enum(WORKOUT_SECTIONS).nullable().openapi({
      description: "Warm-up, main or cool-down; null: worked out from category and place.",
    }),
    activeRest: z.boolean().openapi({
      description: "The rest between sets is kept moving at an easy pace (intervals).",
    }),
    cues: z.array(z.string()),
    exercise: ExerciseSummarySchema,
    sets: z.array(PlanSetSchema),
  })
  .openapi("PlanExercise");

export const PlanDaySchema = z
  .object({
    id: z.uuid(),
    position: z.int().min(0),
    title: z.string(),
    description: z.string().nullable(),
    exercises: z.array(PlanExerciseSchema),
  })
  .openapi("PlanDay");

export const PlanSummarySchema = BlockSettingsSchema.extend({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  isTemplate: z.boolean(),
  dayCount: z.int().min(0),
  days: z.array(
    z
      .object({
        title: z.string(),
        exerciseCount: z.int().min(0),
        estimatedMinutes: z.int().min(0),
      })
      .openapi("PlanSummaryDay"),
  ),
  supersetCount: z.int().min(0),
  assignees: z
    .array(
      z
        .object({
          id: z.uuid(),
          displayName: z.string(),
          isSelf: z.boolean().openapi({ description: "The coach, in solo mode." }),
        })
        .openapi("PlanAssignee"),
    )
    .openapi({
      description: "Who trains on the plan now: the coach's active clients, or the coach.",
    }),
  updatedAt: z.iso.datetime(),
}).openapi("PlanSummary");

export const PlanDetailSchema = BlockSettingsSchema.extend({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  isTemplate: z.boolean(),
  days: z.array(PlanDaySchema),
  updatedAt: z.iso.datetime(),
}).openapi("PlanDetail");

export const PlanSetInputSchema = z
  .object({
    setType: SetTypeSchema,
    repMin: z.int().min(0).max(500),
    repMax: z.int().min(0).max(500),
    // The same cap as a logged set, so a pre-filled target always syncs.
    targetLoadKg: z.number().min(0).max(SET_LIMITS.loadKgMax).nullable(),
    targetRir: z.int().min(0).max(10).nullable(),
    targetDurationSeconds: z.int().min(1).max(SET_LIMITS.durationMax).nullable().default(null),
  })
  .strict()
  .refine((value) => value.repMax >= value.repMin, {
    error: "repMax must be greater than or equal to repMin",
  });

export const PlanExerciseInputSchema = z
  .object({
    exerciseId: z.uuid(),
    supersetGroup: z.int().min(1).max(40).nullable().optional(),
    restSeconds: z.int().min(0).max(3600),
    trackingMode: z.enum(TRACKING_MODES).nullable().default(null),
    section: z.enum(WORKOUT_SECTIONS).nullable().default(null),
    activeRest: z.boolean().default(false),
    cues: z.array(z.string().trim().min(1).max(200)).max(20),
    sets: z.array(PlanSetInputSchema).max(50),
  })
  .strict();

export const PlanDayInputSchema = z
  .object({
    id: z.uuid().optional(),
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(DESCRIPTION_MAX).nullable(),
    exercises: z.array(PlanExerciseInputSchema).max(40),
  })
  .strict();

export const PlanCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(DESCRIPTION_MAX).nullable().optional(),
    weeklyTarget: z.int().min(MIN_WEEKLY_TARGET).max(MAX_WEEKLY_TARGET).nullable().optional(),
  })
  .strict()
  .openapi("PlanCreate");

export const PlanSaveSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(DESCRIPTION_MAX).nullable(),
    weeklyTarget: z.int().min(MIN_WEEKLY_TARGET).max(MAX_WEEKLY_TARGET).nullable(),
    // Block settings (PRD §6.1). Left out: kept as they are.
    frequency: z.enum(PLAN_FREQUENCIES).optional(),
    weeklyTargetMax: DayCountSchema.nullable().optional(),
    suggestedWeekdays: z.array(IsoWeekdaySchema).max(7).optional(),
    // A client's calendar holds every workout scheduled ahead (PRD §8.3); the save handler keeps
    // a library plan to 14 days.
    days: z.array(PlanDayInputSchema).max(100),
    /** The coach's today. Not used any more: a client's calendar has no weekly target. */
    localDate: z.iso.date().optional(),
  })
  .strict()
  .openapi("PlanSave");

export const PlanCopySchema = z
  .object({
    asTemplate: z.boolean().openapi({
      description: "true saves a reusable template; false creates a plan from it.",
    }),
    title: z.string().trim().min(1).max(120).optional().openapi({
      description: "The copy's title, such as for Duplicate. Defaults to the source's title.",
    }),
  })
  .strict()
  .openapi("PlanCopy");

const PlanIdParamSchema = z.object({ id: z.uuid() });

const errorResponse = {
  description: "Error",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};

export const listPlansRoute = createRoute({
  method: "get",
  path: "/plans",
  tags: ["Plans"],
  summary: "List the signed-in coach's plans and templates",
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "Coach's plans",
      content: { "application/json": { schema: z.object({ plans: z.array(PlanSummarySchema) }) } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Coach capability required" },
  },
});

export const createPlanRoute = createRoute({
  method: "post",
  path: "/plans",
  tags: ["Plans"],
  summary: "Create a new plan",
  security: [{ bearerAuth: [] }],
  request: {
    body: { required: true, content: { "application/json": { schema: PlanCreateSchema } } },
  },
  responses: {
    201: {
      description: "Created plan",
      content: { "application/json": { schema: PlanDetailSchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Coach capability required" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const getPlanRoute = createRoute({
  method: "get",
  path: "/plans/{id}",
  tags: ["Plans"],
  summary: "Get a plan with all days, exercises, and sets",
  security: [{ bearerAuth: [] }],
  request: { params: PlanIdParamSchema },
  responses: {
    200: {
      description: "Plan detail",
      content: { "application/json": { schema: PlanDetailSchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Coach capability required" },
    404: { ...errorResponse, description: "Plan not found" },
    422: { ...errorResponse, description: "Invalid plan id" },
  },
});

export const savePlanRoute = createRoute({
  method: "put",
  path: "/plans/{id}",
  tags: ["Plans"],
  summary: "Save a plan draft (metadata, days, exercises, and sets)",
  security: [{ bearerAuth: [] }],
  request: {
    params: PlanIdParamSchema,
    body: { required: true, content: { "application/json": { schema: PlanSaveSchema } } },
  },
  responses: {
    200: {
      description: "Saved plan",
      content: { "application/json": { schema: PlanDetailSchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Coach capability required" },
    404: { ...errorResponse, description: "Plan not found" },
    409: { ...errorResponse, description: "A client's calendar is edited one session at a time" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const deletePlanRoute = createRoute({
  method: "delete",
  path: "/plans/{id}",
  tags: ["Plans"],
  summary: "Delete a plan",
  security: [{ bearerAuth: [] }],
  request: { params: PlanIdParamSchema },
  responses: {
    204: { description: "Plan deleted" },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Coach capability required" },
    404: { ...errorResponse, description: "Plan not found" },
    422: { ...errorResponse, description: "Invalid plan id" },
  },
});

export const copyPlanRoute = createRoute({
  method: "post",
  path: "/plans/{id}/copy",
  tags: ["Plans"],
  summary: "Copy a plan",
  description:
    "Duplicate a plan (PRD §6), optionally under a new title. The copy is independent: " +
    "editing either one never changes the other.",
  security: [{ bearerAuth: [] }],
  request: {
    params: PlanIdParamSchema,
    body: { required: true, content: { "application/json": { schema: PlanCopySchema } } },
  },
  responses: {
    201: {
      description: "The new copy",
      content: { "application/json": { schema: PlanDetailSchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Coach capability required" },
    404: { ...errorResponse, description: "Plan not found" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

/** Mounted by createApp, which signs the caller in first. Only ever the caller's own plans. */
export function planRoutes(plans: PlanService, now: () => Date) {
  const notFound = errorBody("not_found", "Plan not found.");
  return createRouter()
    .openapi(listPlansRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      return c.json({ plans: await plans.list(user.id) }, 200);
    })
    .openapi(createPlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      return c.json(await plans.create(user.id, c.req.valid("json")), 201);
    })
    .openapi(getPlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const plan = await plans.get(user.id, c.req.valid("param").id);
      return plan ? c.json(plan, 200) : c.json(notFound, 404);
    })
    .openapi(savePlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const input = c.req.valid("json");
      // A flexible range never runs below its lowest day count; strict plans have no top.
      const weeklyTargetMax =
        input.frequency === "strict"
          ? null
          : input.weeklyTargetMax != null && input.weeklyTarget !== null
            ? Math.max(input.weeklyTarget, input.weeklyTargetMax)
            : input.weeklyTargetMax;
      const result = await plans.save(user.id, c.req.valid("param").id, {
        ...input,
        weeklyTargetMax,
        days: input.days.map((day) => ({ ...day, exercises: withSupersets(day.exercises) })),
      });
      if (result === "notFound") return c.json(notFound, 404);
      if (result === "invalidExercise") {
        return c.json(errorBody("validation_error", "One or more exercises are not valid."), 422);
      }
      if (result === "tooManyDays") {
        return c.json(errorBody("validation_error", "A plan has up to 14 days."), 422);
      }
      if (result === "calendar") {
        return c.json(
          errorBody("calendar_plan", "A client's calendar is edited one session at a time."),
          409,
        );
      }
      return c.json(result, 200);
    })
    .openapi(deletePlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const removed = await plans.remove(user.id, c.req.valid("param").id, now());
      return removed ? c.body(null, 204) : c.json(notFound, 404);
    })
    .openapi(copyPlanRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      const copy = await plans.copy(user.id, c.req.valid("param").id, c.req.valid("json"));
      return copy ? c.json(copy, 201) : c.json(notFound, 404);
    });
}

/** Supersets are runs of adjacent exercises: renumbers, so stray numbers can't join far ones. */
export const withSupersets = (exercises: z.infer<typeof PlanDayInputSchema>["exercises"]) =>
  normalizeSupersetGroups(
    exercises.map((exercise) => ({ ...exercise, supersetGroup: exercise.supersetGroup ?? null })),
  );
