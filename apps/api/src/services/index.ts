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
import { userService } from "./users";
import { workoutService } from "./workouts";

/**
 * The API's areas, one service each: its queries and its rules (ADR 0005). They connect with
 * DATABASE_URL on first use.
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
    users: userService(getOrm),
    workouts: workoutService(getOrm),
  };
}

export type Services = ReturnType<typeof createServices>;
