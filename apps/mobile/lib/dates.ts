/** A stored calendar date, for formatting with `timeZone: "UTC"` so it never shifts a day. */
export const calendarDate = (localDate: string) => new Date(`${localDate}T00:00:00Z`);

/** Live mode for a plan day; from a calendar date, the workout it marks done (PRD §8.3). */
export const workoutPath = (dayId: string, scheduledId?: string | null) => ({
  pathname: "/workout/[dayId]" as const,
  params: { dayId, ...(scheduledId ? { scheduled: scheduledId } : {}) },
});
