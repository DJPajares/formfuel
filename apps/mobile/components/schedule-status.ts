import type { ScheduledStatus } from "@formfuel/shared";

/** A scheduled workout's status is always in words too, never by color alone (PRD §8.3). */
export const STATUS_COLOR: Record<ScheduledStatus, string> = {
  done: "text-success",
  inProgress: "text-primary",
  today: "text-muted-foreground",
  upcoming: "text-muted-foreground",
  missed: "text-warning",
};
