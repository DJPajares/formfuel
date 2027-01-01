import {
  addDays,
  CHECK_IN_RESULTS,
  FOOD_LIMITS,
  FUEL_MENU_LIMITS,
  isSafeRecipeUrl,
  MEAL_ADDED_BY,
  MEAL_DAY_TYPES,
  MEAL_SLOTS,
} from "@formfuel/shared";
import { createRoute, z } from "@hono/zod-openapi";
import { planOwner, requireClientAccess, requirePlanAuthority, requireSelf } from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { NutritionService } from "../services/nutrition";
import type { UserService } from "../services/users";

// The food log (PRD §12). Devices write it offline and send it through POST /sync; the reads here
// let a device fill its local store.

const errorResponse = {
  description: "Error",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};

const macros = {
  kcal: z.int().min(0).max(FOOD_LIMITS.kcalMax),
  proteinG: z.number().min(0).max(FOOD_LIMITS.gramsMax),
  carbsG: z.number().min(0).max(FOOD_LIMITS.gramsMax),
  fatG: z.number().min(0).max(FOOD_LIMITS.gramsMax),
};

const syncFields = {
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
  deletedAt: z.iso.datetime({ offset: true }).nullable(),
};

export const FoodEntrySchema = z
  .object({
    ...syncFields,
    localDate: z.iso.date(),
    name: z.string().trim().max(FOOD_LIMITS.nameMaxLength).nullable(),
    ...macros,
  })
  .openapi("FoodEntry");

export const FavoriteMealSchema = z
  .object({
    ...syncFields,
    name: z.string().trim().min(1).max(FOOD_LIMITS.nameMaxLength),
    ...macros,
  })
  .openapi("FavoriteMeal");

/** A day's check-in at the check-in level (PRD §12.3). */
export const NutritionCheckInSchema = z
  .object({
    ...syncFields,
    localDate: z.iso.date(),
    result: z.enum(CHECK_IN_RESULTS).nullable(),
    proteinHit: z.boolean().nullable(),
  })
  .openapi("NutritionCheckIn");

/** How many days one read of food entries may span. */
const FOOD_RANGE_MAX_DAYS = 31;

const ClientIdParamSchema = z.object({ clientId: z.uuid() });

export const listFoodEntriesRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/entries",
  tags: ["Nutrition"],
  summary: "List a client's food entries between two local dates, inclusive",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    query: z.object({ from: z.iso.date(), to: z.iso.date() }),
  },
  responses: {
    200: {
      description: "Food entries that are not deleted, oldest first",
      content: {
        "application/json": { schema: z.object({ entries: z.array(FoodEntrySchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Not allowed to view this client's food log" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const listFavoriteMealsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/favorites",
  tags: ["Nutrition"],
  summary: "List a client's favorite meals",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema },
  responses: {
    200: {
      description: "Favorite meals that are not deleted, by name",
      content: {
        "application/json": { schema: z.object({ favorites: z.array(FavoriteMealSchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Only the client may view their favorite meals" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

/** How far back "usual" meal suggestions look, in days, and how many entries they read at most. */
const RECENT_FOOD_DAYS = 28;
const RECENT_FOOD_MAX = 400;

export const RecentFoodSchema = z
  .object({
    name: z.string(),
    localDate: z.iso.date(),
    loggedAt: z.iso.datetime({ offset: true }),
    ...macros,
  })
  .openapi("RecentFood");

export const listRecentFoodRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/recent",
  tags: ["Nutrition"],
  summary: "The client's own named food entries from the last four weeks, for usual meals",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema, query: z.object({ to: z.iso.date() }) },
  responses: {
    200: {
      description: "Named entries that are not deleted, newest first",
      content: {
        "application/json": { schema: z.object({ entries: z.array(RecentFoodSchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Only the client may read this" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const listCheckInsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/check-ins",
  tags: ["Nutrition"],
  summary: "A client's daily check-ins between two local dates, inclusive",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    query: z.object({ from: z.iso.date(), to: z.iso.date() }),
  },
  responses: {
    200: {
      description: "The latest check-in for each date, by date",
      content: {
        "application/json": { schema: z.object({ checkIns: z.array(NutritionCheckInSchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Not allowed to view this client's check-ins" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

/** A modular meal-plan option in a client's Fuel Menu (PRD §12.4). */
const safeRecipeUrlSchema = z
  .string()
  .trim()
  .max(FUEL_MENU_LIMITS.recipeUrlMaxLength)
  .refine((value) => isSafeRecipeUrl(value), {
    error: "Recipe URL must start with http:// or https://",
  })
  .nullable();

export const FuelMenuItemSchema = z
  .object({
    ...syncFields,
    slot: z.enum(MEAL_SLOTS),
    dayType: z.enum(MEAL_DAY_TYPES),
    addedBy: z.enum(MEAL_ADDED_BY),
    name: z.string().trim().min(1).max(FUEL_MENU_LIMITS.nameMaxLength),
    ...macros,
    prepNote: z.string().trim().max(FUEL_MENU_LIMITS.prepNoteMaxLength).nullable(),
    recipeUrl: safeRecipeUrlSchema,
    position: z.int().min(0).max(1000),
  })
  .openapi("FuelMenuItem");

export const FuelMenuItemInputSchema = z
  .object({
    slot: z.enum(MEAL_SLOTS),
    dayType: z.enum(MEAL_DAY_TYPES).default("any"),
    name: z.string().trim().min(1).max(FUEL_MENU_LIMITS.nameMaxLength),
    ...macros,
    prepNote: z.string().trim().max(FUEL_MENU_LIMITS.prepNoteMaxLength).nullable().optional(),
    recipeUrl: safeRecipeUrlSchema.optional(),
  })
  .strict()
  .openapi("FuelMenuItemInput");

export const listFuelMenuRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/nutrition/fuel-menu",
  tags: ["Nutrition"],
  summary: "List a client's Fuel Menu items for their active coach (or self)",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema },
  responses: {
    200: {
      description: "Live Fuel Menu items, ordered by position",
      content: {
        "application/json": { schema: z.object({ items: z.array(FuelMenuItemSchema) }) },
      },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: { ...errorResponse, description: "Not allowed to view this client's Fuel Menu" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const addFuelMenuItemRoute = createRoute({
  method: "post",
  path: "/clients/{clientId}/nutrition/fuel-menu",
  tags: ["Nutrition"],
  summary: "Add a meal option to an active client's Fuel Menu (coach or solo)",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: FuelMenuItemInputSchema } },
    },
  },
  responses: {
    201: {
      description: "The created Fuel Menu item",
      content: { "application/json": { schema: FuelMenuItemSchema } },
    },
    401: { ...errorResponse, description: "Not signed in" },
    403: {
      ...errorResponse,
      description: "Only the client's active coach, or the client in solo mode, may add items",
    },
    409: {
      ...errorResponse,
      description: "The client already has the most Fuel Menu items allowed",
    },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

export const deleteFuelMenuItemRoute = createRoute({
  method: "delete",
  path: "/clients/{clientId}/nutrition/fuel-menu/{itemId}",
  tags: ["Nutrition"],
  summary: "Remove a Fuel Menu item from an active client's menu (coach or solo)",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema.extend({ itemId: z.uuid() }) },
  responses: {
    204: { description: "Removed" },
    401: { ...errorResponse, description: "Not signed in" },
    403: {
      ...errorResponse,
      description: "Only the client's active coach, or the client in solo mode, may remove items",
    },
    404: { ...errorResponse, description: "Fuel Menu item not found" },
    422: { ...errorResponse, description: "The request is not valid" },
  },
});

const rangeFits = ({ from, to }: { from: string; to: string }) => {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  return days >= 1 && days <= FOOD_RANGE_MAX_DAYS;
};
const badRange = errorBody(
  "validation_error",
  `Pick a range of 1 to ${FOOD_RANGE_MAX_DAYS} days, with from on or before to.`,
);

/**
 * The food log's reads; its writes come through POST /sync. Mounted by createApp, which signs the
 * caller in first.
 */
export function foodRoutes(users: UserService, nutrition: NutritionService) {
  return createRouter()
    .openapi(listRecentFoodRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      // Only for the client's own suggestions; a coach reads the log itself.
      requireSelf(c.get("user"), clientId);
      const { to } = c.req.valid("query");
      const from = addDays(to, -(RECENT_FOOD_DAYS - 1));
      return c.json(
        { entries: await nutrition.listRecent(clientId, from, to, RECENT_FOOD_MAX) },
        200,
      );
    })
    .openapi(listCheckInsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      const range = c.req.valid("query");
      await requireClientAccess(users, c.get("user"), clientId);
      if (!rangeFits(range)) return c.json(badRange, 422);
      return c.json(
        { checkIns: await nutrition.listCheckIns(clientId, range.from, range.to) },
        200,
      );
    })
    .openapi(listFoodEntriesRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      const range = c.req.valid("query");
      await requireClientAccess(users, c.get("user"), clientId);
      if (!rangeFits(range)) return c.json(badRange, 422);
      return c.json({ entries: await nutrition.listEntries(clientId, range.from, range.to) }, 200);
    })
    .openapi(listFavoriteMealsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      requireSelf(c.get("user"), clientId);
      return c.json({ favorites: await nutrition.listFavorites(clientId) }, 200);
    })
    .openapi(listFuelMenuRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requireClientAccess(users, user, clientId);
      const owner = await planOwner(users, user, clientId);
      return c.json({ items: await nutrition.listFuelMenu(clientId, owner) }, 200);
    })
    .openapi(addFuelMenuItemRoute, async (c) => {
      const user = c.get("user");
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      const item = await nutrition.addCoachFuelMenuItem(clientId, user.id, c.req.valid("json"));
      if (!item) {
        return c.json(
          errorBody(
            "too_many_picks",
            `A client can have up to ${FUEL_MENU_LIMITS.maxItemsPerCoach} Fuel Menu items.`,
          ),
          409,
        );
      }
      return c.json(item, 201);
    })
    .openapi(deleteFuelMenuItemRoute, async (c) => {
      const user = c.get("user");
      const { clientId, itemId } = c.req.valid("param");
      await requirePlanAuthority(users, user, clientId);
      if (!(await nutrition.removeCoachFuelMenuItem(clientId, user.id, itemId))) {
        return c.json(errorBody("not_found", "Fuel Menu item not found."), 404);
      }
      return c.body(null, 204);
    });
}
