import { useFormatter } from "use-intl";
import { calendarDate } from "../../lib/dates";

/** "Mon, 7 Dec" for a calendar date. */
export function useShortDate() {
  const format = useFormatter();
  return (date: string) =>
    format.dateTime(calendarDate(date), {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
}
