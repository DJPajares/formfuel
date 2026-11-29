import { createRoute, z } from "@hono/zod-openapi";
import { MAX_WEEKLY_TARGET, MIN_WEEKLY_TARGET, SET_TYPES } from "@formfuel/shared";
import { ExerciseSummarySchema } from "./exercises";

const SetTypeSchema = z.enum(SET_TYPES);

export const PlanSetSchema = z
  .object({
    id: z.uuid(),
    position: z.int().min(0),
    setType: SetTypeSchema,
    repMin: z.int().min(0),
    repMax: z.int().min(0),
    targetLoadKg: z.number().min(0).nullable(),
    targetRir: z.int().min(0).nullable(),
  })
  .openapi("PlanSet");

export const PlanExerciseSchema = z
  .object({
    id: z.uuid(),
    position: z.int().min(0),
    exerciseId: z.uuid(),
    restSeconds: z.int().min(0),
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

export const PlanSummarySchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    description: z.string().nullable(),
    weeklyTarget: z.int().min(MIN_WEEKLY_TARGET).max(MAX_WEEKLY_TARGET).nullable(),
    dayCount: z.int().min(0),
    updatedAt: z.iso.datetime(),
  })
  .openapi("PlanSummary");

export const PlanDetailSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    description: z.string().nullable(),
    weeklyTarget: z.int().min(MIN_WEEKLY_TARGET).max(MAX_WEEKLY_TARGET).nullable(),
    days: z.array(PlanDaySchema),
    updatedAt: z.iso.datetime(),
  })
  .openapi("PlanDetail");

export const PlanSetInputSchema = z
  .object({
    setType: SetTypeSchema,
    repMin: z.int().min(0).max(500),
    repMax: z.int().min(0).max(500),
    targetLoadKg: z.number().min(0).max(2000).nullable(),
    targetRir: z.int().min(0).max(10).nullable(),
  })
  .strict()
  .refine((value) => value.repMax >= value.repMin, {
    error: "repMax must be greater than or equal to repMin",
  });

export const PlanExerciseInputSchema = z
  .object({
    exerciseId: z.uuid(),
    restSeconds: z.int().min(0).max(3600),
    cues: z.array(z.string().trim().min(1).max(200)).max(20),
    sets: z.array(PlanSetInputSchema).max(50),
  })
  .strict();

export const PlanDayInputSchema = z
  .object({
    id: z.uuid().optional(),
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).nullable(),
    exercises: z.array(PlanExerciseInputSchema).max(40),
  })
  .strict();

export const PlanCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).nullable().optional(),
    weeklyTarget: z.int().min(MIN_WEEKLY_TARGET).max(MAX_WEEKLY_TARGET).nullable().optional(),
  })
  .strict()
  .openapi("PlanCreate");

export const PlanSaveSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).nullable(),
    weeklyTarget: z.int().min(MIN_WEEKLY_TARGET).max(MAX_WEEKLY_TARGET).nullable(),
    days: z.array(PlanDayInputSchema).max(14),
  })
  .strict()
  .openapi("PlanSave");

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
  summary: "List the signed-in coach's plans",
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
