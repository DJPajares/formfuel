"use client";

import { useFormatter } from "next-intl";
import { utcDate } from "@/components/weekly-digest-data";

/** "Mon, 7 Dec" for a calendar date. */
export function useShortDate() {
  const format = useFormatter();
  return (date: string) =>
    format.dateTime(utcDate(date), {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
}
