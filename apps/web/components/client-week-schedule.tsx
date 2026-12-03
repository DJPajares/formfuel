"use client";

import { CalendarDays, Play } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { type ClientOverview, startHref } from "@/components/client-plan";
import { StatusLabel } from "@/components/schedule-status";
import { buttonVariants } from "@/components/ui/button";
import { utcDate } from "@/components/weekly-digest-data";
import { entryStatus, type ScheduledEntry } from "@/lib/schedule";
import { cn } from "@/lib/utils";

/** The first workout scheduled after `today` that isn't done, for a rest day's "next" line. */
export function nextScheduledAfter(overview: ClientOverview, today: string): ScheduledEntry | null {
  const entries = overview.calendar?.entries ?? [];
  return (
    entries.find((e) => e.localDate > today && e.doneDate === null && e.dayId !== null) ??
    overview.calendar?.next ??
    null
  );
}

/**
 * Client, calendar mode (PRD §8.3): this week's scheduled workouts with their status. One not done
 * yet can be started from here, a missed one too (late), and finishing it marks it done.
 */
export function ClientWeekSchedule({
  overview,
  today,
}: {
  overview: ClientOverview;
  today: string;
}) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const { weekStart, weekEnd } = overview.week;
  const entries = (overview.calendar?.entries ?? []).filter(
    (e) => e.localDate >= weekStart && e.localDate <= weekEnd,
  );

  return (
    <section aria-labelledby="week-schedule-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2
          id="week-schedule-title"
          className="text-muted-foreground text-sm font-semibold tracking-wider uppercase"
        >
          {t("clientHeading")}
        </h2>
        <Link
          href="/plan/calendar"
          aria-label={t("openCalendarLabel")}
          className={buttonVariants({
            variant: "ghost",
            className: "text-primary -my-2 h-11 gap-1.5 px-3 text-sm font-semibold lg:h-9",
          })}
        >
          <CalendarDays className="size-4" aria-hidden="true" />
          {t("openCalendar")}
        </Link>
      </div>
      {entries.length === 0 ? (
        <p className="bg-surface text-muted-foreground rounded-2xl border p-4 text-base md:text-sm">
          {t("clientEmpty")}
        </p>
      ) : (
        <ol className="bg-surface flex flex-col rounded-2xl border p-1.5">
          {entries.map((entry) => {
            const status = entryStatus(entry, today);
            const startable = status !== "done" && entry.dayId !== null;
            return (
              <li
                key={entry.id}
                className={cn(
                  "flex min-h-14 items-center gap-3 rounded-xl px-3 py-2",
                  (status === "today" || status === "inProgress") && "bg-primary/10",
                )}
              >
                <span className="text-muted-foreground w-14 shrink-0 text-sm font-semibold tabular-nums">
                  {format.dateTime(utcDate(entry.localDate), {
                    weekday: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-base font-semibold md:text-sm">{entry.title}</span>
                  <StatusLabel status={status} />
                </span>
                {startable && (
                  <Link
                    href={startHref(entry.dayId!, entry.id)}
                    aria-label={t(
                      status === "inProgress"
                        ? "resumeLabelFor"
                        : status === "missed"
                          ? "doLateLabel"
                          : "startLabelFor",
                      {
                        title: entry.title,
                      },
                    )}
                    className={buttonVariants({
                      variant:
                        status === "today" || status === "inProgress" ? "default" : "outline",
                      className: "h-11 shrink-0 gap-1.5 rounded-full px-4 text-sm font-semibold",
                    })}
                  >
                    <Play className="size-4" aria-hidden="true" />
                    {t(
                      status === "inProgress" ? "resume" : status === "missed" ? "doLate" : "start",
                    )}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
