import type { Orm } from "@formfuel/db/orm";
import { calendarService } from "./calendar";
import { clientService } from "./clients";
import { exerciseService } from "./exercises";
import { gymService } from "./gyms";
import { historyService } from "./history";
import { inboxService } from "./inbox";
import { noteService } from "./notes";
import { nutritionService } from "./nutrition";
import { planService } from "./plans";
import { profileService } from "./profiles";
import { relationshipService } from "./relationships";
import { workoutService } from "./workouts";

/**
 * The API's areas that have moved to Prisma 8, one service each: its queries and its rules
 * (ADR 0005). Everything else is still in ../store.ts.
 */
export function createServices(getOrm: () => Orm) {
  return {
    calendar: calendarService(getOrm),
    clients: clientService(getOrm),
    exercises: exerciseService(getOrm),
    gyms: gymService(getOrm),
    history: historyService(getOrm),
    inbox: inboxService(getOrm),
    notes: noteService(getOrm),
    nutrition: nutritionService(getOrm),
    plans: planService(getOrm),
    profiles: profileService(getOrm),
    relationships: relationshipService(getOrm),
    workouts: workoutService(getOrm),
  };
}

export type Services = ReturnType<typeof createServices>;
