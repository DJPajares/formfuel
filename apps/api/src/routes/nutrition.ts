import { DAY_TYPES, FOOD_LIMITS, NUTRITION_LEVELS } from "@formfuel/shared";
import { createRoute, z } from "@hono/zod-openapi";
import { planOwner, requireClientAccess, requireCoach, requirePlanAuthority } from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { ClientService } from "../services/clients";
import type { NutritionService } from "../services/nutrition";
import type { UserService } from "../services/users";

const DayTypeSchema = z.enum(DAY_TYPES);

export const ClientSummarySchema = z
  .object({
    id: z.uuid(),
    displayName: z.string(),
    unitPreference: z.enum(["kg", "lb"]),
    /** The client trains on one of this coach's plans now: their calendar. */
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
    /** How much detail the same coach asks the client to track (PRD §12.3). */
    level: z.enum(NUTRITION_LEVELS),
    /** The same coach's meal picks for the client, shown as one-tap adds. */
    picks: z.array(z.lazy(() => MealPickSchema)),
  })
  .openapi("NutritionTargetsDay");

export const MealPickSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    kcal: z.int().min(0),
    proteinG: z.number().min(0),
    carbsG: z.number().min(0),
    fatG: z.number().min(0),
  })
  .openapi("MealPick");

export const MealPickInputSchema = z
  .object({
    name: z.string().trim().min(1).max(FOOD_LIMITS.nameMaxLength),
    kcal: z.int().min(0).max(FOOD_LIMITS.kcalMax),
    proteinG: z.number().min(0).max(FOOD_LIMITS.gramsMax),
    carbsG: z.number().min(0).max(FOOD_LIMITS.gramsMax),
    fatG: z.number().min(0).max(FOOD_LIMITS.gramsMax),
  })
  .strict()
  .openapi("MealPickInput");

export const NutritionLevelSetSchema = z
  .object({ level: z.enum(NUTRITION_LEVELS) })
  .strict()
  .openapi("NutritionLevelSet");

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

/** Most meal picks one coach keeps for a client. */
const MEAL_PICKS_MAX = 20;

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

export const setNutritionLevelRoute = createRoute({
  method: "put",
  path: "/clients/{clientId}/nutrition/level",
  tags: ["Nutrition"],
  summary: "Set how much food detail an active client tracks (PRD §12.3)",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: NutritionLevelSetSchema } },
    },
  },
  responses: {
    200: {
      description: "The level now set",
      content: { "application/json": { schema: NutritionLevelSetSchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: {
      ...errorResponse,
      description: "Only the client's active coach, or the client in solo mode, may set it",
    },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const addMealPickRoute = createRoute({
  method: "post",
  path: "/clients/{clientId}/nutrition/picks",
  tags: ["Nutrition"],
  summary: "Suggest a meal to an active client as a one-tap add",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: { required: true, content: { "application/json": { schema: MealPickInputSchema } } },
  },
  responses: {
    201: {
      description: "The new pick",
      content: { "application/json": { schema: MealPickSchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: {
      ...errorResponse,
      description: "Only the client's active coach, or the client in solo mode, may add picks",
    },
    409: { ...errorResponse, description: "The client already has the most picks allowed" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const deleteMealPickRoute = createRoute({
  method: "delete",
  path: "/clients/{clientId}/nutrition/picks/{pickId}",
  tags: ["Nutrition"],
  summary: "Remove one of your meal picks for a client",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema.extend({ pickId: z.uuid() }) },
  responses: {
    204: { description: "Removed" },
    401: { ...errorResponse, description: "Not signed in" },
    403: {
      ...errorResponse,
      description: "Only the client's active coach, or the client in solo mode, may remove picks",
    },
    404: { ...errorResponse, description: "No such pick of yours for this client" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

/** Targets, tracking level and meal picks. Mounted by createApp, which signs the caller in first. */
export function nutritionRoutes(
  users: UserService,
  nutrition: NutritionService,
  clients: ClientService,
) {
  return createRouter()
    .openapi(listClientsRoute, async (c) => {
      const user = c.get("user");
      requireCoach(user);
      return c.json({ clients: await clients.list(user.id) }, 200);
    })
    .openapi(getNutritionTargetsRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requireClientAccess(users, user, clientId);
      // A coach reads the targets they set; the client, those of the plan they train with.
      const owner = await planOwner(users, user, clientId);
      return c.json(await nutrition.getDay(clientId, owner, c.req.valid("query").date), 200);
    })
    .openapi(setNutritionTargetsRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      return c.json(await nutrition.setTargets(clientId, user.id, c.req.valid("json")), 200);
    })
    .openapi(setNutritionLevelRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      const { level } = c.req.valid("json");
      await nutrition.setLevel(clientId, user.id, level);
      return c.json({ level }, 200);
    })
    .openapi(addMealPickRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      const pick = await nutrition.addPick(clientId, user.id, c.req.valid("json"), MEAL_PICKS_MAX);
      if (!pick) {
        return c.json(
          errorBody("too_many_picks", `A client can have up to ${MEAL_PICKS_MAX} meal picks.`),
          409,
        );
      }
      return c.json(pick, 201);
    })
    .openapi(deleteMealPickRoute, async (c) => {
      const user = c.get("user");
      const { clientId, pickId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      if (!(await nutrition.removePick(clientId, user.id, pickId))) {
        return c.json(errorBody("not_found", "Meal pick not found."), 404);
      }
      return c.body(null, 204);
    });
}
