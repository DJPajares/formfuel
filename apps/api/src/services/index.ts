import type { Orm } from "@formfuel/db/orm";
import { exerciseService } from "./exercises";
import { gymService } from "./gyms";
import { inboxService } from "./inbox";
import { nutritionService } from "./nutrition";
import { profileService } from "./profiles";
import { relationshipService } from "./relationships";

/**
 * The API's areas that have moved to Prisma 8, one service each: its queries and its rules
 * (ADR 0005). Everything else is still in ../store.ts.
 */
export function createServices(getOrm: () => Orm) {
  return {
    exercises: exerciseService(getOrm),
    gyms: gymService(getOrm),
    inbox: inboxService(getOrm),
    nutrition: nutritionService(getOrm),
    profiles: profileService(getOrm),
    relationships: relationshipService(getOrm),
  };
}

export type Services = ReturnType<typeof createServices>;
