/** A stored calendar date, for formatting with `timeZone: "UTC"` so it never shifts a day. */
export const calendarDate = (localDate: string) => new Date(`${localDate}T00:00:00Z`);

/** The web page that runs a workout; from a calendar date, the one it marks done (PRD §8.3). */
export const workoutPath = (dayId: string, scheduledId?: string | null) =>
  scheduledId ? `/workout/${dayId}?scheduled=${scheduledId}` : `/workout/${dayId}`;
