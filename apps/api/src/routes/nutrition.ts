import { createRoute, z } from "@hono/zod-openapi";
import { DAY_TYPES } from "@formfuel/shared";

const DayTypeSchema = z.enum(DAY_TYPES);

export const ClientSummarySchema = z
  .object({
    id: z.uuid(),
    displayName: z.string(),
    unitPreference: z.enum(["kg", "lb"]),
    /** The client trains on one of this coach's plans now: their calendar, or a rotation. */
    hasPlan: z.boolean(),
  })
  .openapi("NutritionClientSummary");

export const NutritionTargetSchema = z
  .object({
    id: z.uuid(),
    dayType: DayTypeSchema,
    kcal: z.int().min(0),
    proteinG: z.number().min(0),
    carbsG: z.number().min(0),
    fatG: z.number().min(0),
    effectiveFrom: z.iso.date(),
  })
  .openapi("NutritionTarget");

export const NutritionTargetsDaySchema = z
  .object({
    date: z.iso.date(),
    hasWorkout: z.boolean(),
    /** A workout is scheduled on the date, in calendar mode (PRD §8.3). */
    scheduled: z.boolean(),
    dayType: DayTypeSchema,
    training: NutritionTargetSchema.nullable(),
    rest: NutritionTargetSchema.nullable(),
    activeTarget: NutritionTargetSchema.nullable(),
  })
  .openapi("NutritionTargetsDay");

const MacroInputSchema = z
  .object({
    kcal: z.int().min(0).max(20000),
    proteinG: z.number().min(0).max(2000),
    carbsG: z.number().min(0).max(2000),
    fatG: z.number().min(0).max(2000),
  })
  .strict();

export const NutritionTargetsSetSchema = z
  .object({
    effectiveFrom: z.iso.date(),
    training: MacroInputSchema.nullable().optional(),
    rest: MacroInputSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Boolean(value.training) || Boolean(value.rest), {
    error: "At least one target (training or rest) is required",
  })
  .openapi("NutritionTargetsSet");

const ClientIdParamSchema = z.object({ clientId: z.uuid() });

const errorResponse = {
  description: "Error",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};

export const listClientsRoute = createRoute({
  method: "get",
  path: "/clients",
  tags: ["Clients"],
  summary: "List the signed-in coach's active clients",
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "Active clients",
      content: {
        "application/json": { schema: z.object({ clients: z.array(ClientSummarySchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Coach capability required" },
  },
});

export const getNutritionTargetsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/targets",
  tags: ["Nutrition"],
  summary: "Get a client's effective training and rest nutrition targets for a local date",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    query: z.object({
      date: z.iso.date(),
    }),
  },
  responses: {
    200: {
      description: "Effective nutrition targets for the date",
      content: { "application/json": { schema: NutritionTargetsDaySchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Not allowed to view this client's nutrition targets" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const setNutritionTargetsRoute = createRoute({
  method: "put",
  path: "/clients/{clientId}/nutrition/targets",
  tags: ["Nutrition"],
  summary: "Set training and/or rest day nutrition targets for an active client",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: NutritionTargetsSetSchema } },
    },
  },
  responses: {
    200: {
      description: "Updated effective nutrition targets for the effective date",
      content: { "application/json": { schema: NutritionTargetsDaySchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: {
      ...errorResponse,
      description: "Only the client's active coach, or the client in solo mode, may set targets",
    },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});
