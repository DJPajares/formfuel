import type { Orm } from "@formfuel/db/orm";
import { exerciseService } from "./exercises";
import { gymService } from "./gyms";
import { nutritionService } from "./nutrition";

/**
 * The API's areas that have moved to Prisma 8, one service each: its queries and its rules
 * (ADR 0005). Everything else is still in ../store.ts.
 */
export function createServices(getOrm: () => Orm) {
  return {
    exercises: exerciseService(getOrm),
    gyms: gymService(getOrm),
    nutrition: nutritionService(getOrm),
  };
}

export type Services = ReturnType<typeof createServices>;
