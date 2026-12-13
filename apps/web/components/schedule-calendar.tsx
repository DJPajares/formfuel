"use client";

import { addDays, weekOf } from "@formfuel/shared";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type ComponentProps, createContext, use, useState } from "react";
import { type DayButton } from "react-day-picker";
import { StatusLabel } from "@/components/schedule-status";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Calendar, CalendarDayButton } from "@/components/ui/calendar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { utcDate } from "@/components/weekly-digest-data";
import { entryStatus, type ScheduledEntry } from "@/lib/schedule";
import { cn } from "@/lib/utils";

type CalendarView = "month" | "week";

export type Load<T> = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; value: T };

/** The first day of `date`'s month. */
const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`;

/** The last day of `date`'s month. */
function lastOfMonth(date: string): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** A calendar date as the date picker's local midnight, and back: no time zone shifts it. */
export function pickerDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}
const pad = (n: number) => String(n).padStart(2, "0");
export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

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

/**
 * Where a calendar is: month or week, the chosen day, the month shown, and the dates to load (the
 * month's whole weeks, or the chosen day's week).
 */
export function useCalendarNav(today: string) {
  const [view, setView] = useState<CalendarView>("month");
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(() => firstOfMonth(today));
  const windowStart = view === "month" ? weekOf(month).start : weekOf(selected).start;
  const windowEnd =
    view === "month" ? addDays(weekOf(lastOfMonth(month)).start, 6) : addDays(windowStart, 6);
  /** Chooses a day, and shows its month. */
  function pickDay(date: string) {
    setSelected(date);
    setMonth(firstOfMonth(date));
  }
  return { today, view, setView, selected, month, setMonth, pickDay, windowStart, windowEnd };
}

export type CalendarNav = ReturnType<typeof useCalendarNav>;

/** The calendar's workouts by date, for its day cells. */
const PlanDaysContext = createContext<{ byDate: Map<string, ScheduledEntry[]>; today: string }>({
  byDate: new Map(),
  today: "",
});

// Missed is a hollow ring, not only another color: it reads without color too.
const STATUS_DOT = {
  done: "bg-success",
  inProgress: "bg-primary",
  missed: "border-warning border-[1.5px] bg-transparent",
  today: "bg-primary",
  upcoming: "bg-primary",
} as const;

/**
 * A month calendar day: a dot per workout on phones, their names from tablets up, where the
 * cells have room. Status shows as color: planned (primary), done (success), and missed as a
 * hollow ring (warning). The day's label says the same in words.
 */
function PlanDayButton({ day, modifiers, className, ...props }: ComponentProps<typeof DayButton>) {
  const t = useTranslations("Schedule");
  const { byDate, today } = use(PlanDaysContext);
  const list = byDate.get(isoDate(day.date)) ?? [];
  const selected = modifiers.selected === true;
  return (
    <CalendarDayButton
      day={day}
      modifiers={modifiers}
      className={cn(
        "relative aspect-auto h-12 min-w-0 gap-1 md:h-24 md:items-stretch md:justify-start md:p-1.5 lg:h-28",
        "md:data-[selected-single=true]:bg-surface-raised md:data-[selected-single=true]:text-foreground md:data-[selected-single=true]:ring-primary md:data-[selected-single=true]:ring-2",
        modifiers.outside && "md:opacity-60",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          "flex size-6 items-center justify-center rounded-full tabular-nums md:self-start",
          modifiers.today &&
            !selected &&
            "text-primary ring-primary ring-1 md:bg-primary md:text-primary-foreground md:ring-0",
          modifiers.today && selected && "md:bg-primary md:text-primary-foreground",
        )}
      >
        {day.date.getDate()}
      </span>
      {/* Below the number, out of the flow, so the number stays centered in its cell. */}
      <span
        className="absolute bottom-1 left-1/2 flex h-1.5 -translate-x-1/2 gap-0.5 md:hidden"
        aria-hidden="true"
      >
        {list.slice(0, 3).map((entry) => (
          <span
            key={entry.id}
            className={cn(
              "size-1.5 rounded-full",
              STATUS_DOT[entryStatus(entry, today)],
              selected && "border-primary-foreground bg-primary-foreground",
              selected && entryStatus(entry, today) === "missed" && "bg-transparent",
            )}
          />
        ))}
      </span>
      <span className="hidden w-full min-w-0 flex-col gap-1 md:flex" aria-hidden="true">
        {list.slice(0, 2).map((entry) => (
          <span
            key={entry.id}
            className="bg-surface-raised flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs font-semibold"
          >
            <span
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                STATUS_DOT[entryStatus(entry, today)],
              )}
            />
            <span className="truncate">{entry.title}</span>
          </span>
        ))}
        {list.length > 2 && (
          <span className="text-muted-foreground px-1 text-left text-xs">
            {t("moreCount", { count: list.length - 2 })}
          </span>
        )}
      </span>
    </CalendarDayButton>
  );
}

/** A workout on the calendar, as a button that opens it. `hint` says what opening it offers. */
function EntryChip({
  entry,
  today,
  hint,
  onOpen,
}: {
  entry: ScheduledEntry;
  today: string;
  hint: string;
  onOpen: (entry: ScheduledEntry) => void;
}) {
  const status = entryStatus(entry, today);
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() => onOpen(entry)}
      className={cn(
        "h-auto min-h-11 w-full min-w-0 flex-col items-start gap-0 rounded-lg border px-2.5 py-1.5 text-left whitespace-normal",
        status === "done" && "border-success/40 bg-success/10",
        status === "inProgress" && "border-primary/40 bg-primary/10",
        status === "missed" && "border-warning/40 bg-warning/10",
        (status === "today" || status === "upcoming") && "bg-surface-raised",
      )}
    >
      <span className="w-full truncate text-sm font-semibold">{entry.title}</span>
      <StatusLabel status={status} />
      <span className="sr-only">{hint}</span>
    </Button>
  );
}

/** The chosen day under or beside the month: its workouts, and adding one from today on. */
function DayPanel({
  date,
  today,
  entries,
  load,
  hint,
  emptyText,
  onRetry,
  onOpen,
  onAdd,
  headingLevel,
}: {
  date: string;
  today: string;
  entries: ScheduledEntry[];
  load: Load<ScheduledEntry[]>;
  hint: string;
  emptyText: string;
  onRetry: () => void;
  onOpen: (entry: ScheduledEntry) => void;
  onAdd?: () => void;
  headingLevel: 2 | 3;
}) {
  const t = useTranslations("Schedule");
  const shortDate = useShortDate();
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <section
      aria-labelledby="schedule-day"
      className="bg-surface flex flex-col gap-2.5 rounded-2xl border p-3 md:p-4"
    >
      <Heading
        id="schedule-day"
        aria-live="polite"
        className="flex items-baseline gap-2 text-lg font-bold"
      >
        {shortDate(date)}
        {date === today && (
          <span className="text-primary text-sm font-semibold">{t("status_today")}</span>
        )}
      </Heading>
      {load.kind === "loading" ? (
        <LoadingState rows={1} />
      ) : load.kind === "failed" ? (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={onRetry}
        />
      ) : entries.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {entries.map((entry) => (
            <li key={entry.id}>
              <EntryChip entry={entry} today={today} hint={hint} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-base md:text-sm">
          {date < today ? t("dayNothingPast") : emptyText}
        </p>
      )}
      {/* Past days are history: sessions go on today or later. */}
      {onAdd && date >= today && (
        <Button
          type="button"
          variant="outline"
          className="h-12 gap-2 rounded-xl border-dashed text-base md:h-10 md:text-sm"
          onClick={onAdd}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("addSession")}
        </Button>
      )}
    </section>
  );
}

/**
 * A training calendar (PRD §8.3), for the coach planning a client and for the client following
 * it: a month with the chosen day beside or below it, or one week of days. Tapping a workout
 * calls `onOpen`. With `onAdd`, each day from today on offers to add a session.
 */
export function ScheduleCalendar({
  nav,
  entries: entriesLoad,
  hint,
  emptyText,
  onRetry,
  onOpen,
  onAdd,
  headingLevel = 3,
}: {
  nav: CalendarNav;
  entries: Load<ScheduledEntry[]>;
  /** What opening a workout offers, for screen readers ("Edit, move or remove"). */
  hint: string;
  /** What a day from today on with nothing on it says. */
  emptyText: string;
  onRetry: () => void;
  onOpen: (entry: ScheduledEntry) => void;
  onAdd?: (date: string) => void;
  /** The chosen day's heading level: 3 under a section heading, 2 under the page title. */
  headingLevel?: 2 | 3;
}) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const shortDate = useShortDate();
  const { today, view, setView, selected, month, pickDay } = nav;

  const entries = entriesLoad.kind === "ready" ? entriesLoad.value : [];
  const byDate = new Map<string, ScheduledEntry[]>();
  for (const entry of entries) {
    byDate.set(entry.localDate, [...(byDate.get(entry.localDate) ?? []), entry]);
  }
  const week = Array.from({ length: 7 }, (_d, d) => addDays(weekOf(selected).start, d));
  const onToday = selected === today && (view === "week" || month === firstOfMonth(today));

  const dayPanel = (
    <DayPanel
      date={selected}
      today={today}
      entries={byDate.get(selected) ?? []}
      load={entriesLoad}
      hint={hint}
      emptyText={emptyText}
      onRetry={onRetry}
      onOpen={onOpen}
      onAdd={onAdd ? () => onAdd(selected) : undefined}
      headingLevel={headingLevel}
    />
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          aria-label={t("viewLabel")}
          variant="outline"
          value={[view]}
          onValueChange={(next) => {
            const picked = next[0] as CalendarView | undefined;
            if (picked) setView(picked);
            if (picked === "month") nav.setMonth(firstOfMonth(selected));
          }}
        >
          <ToggleGroupItem value="month" className="h-11 px-4 text-sm lg:h-9">
            {t("viewMonth")}
          </ToggleGroupItem>
          <ToggleGroupItem value="week" className="h-11 px-4 text-sm lg:h-9">
            {t("viewWeek")}
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="flex items-center gap-2">
          {!onToday && (
            <Button
              type="button"
              variant="ghost"
              className="text-primary h-11 px-3 text-sm lg:h-9"
              onClick={() => pickDay(today)}
            >
              {t("goToday")}
            </Button>
          )}
        </div>
      </div>

      {view === "week" && entriesLoad.kind === "failed" ? (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={onRetry}
        />
      ) : view === "month" ? (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          <PlanDaysContext value={{ byDate, today }}>
            <Calendar
              mode="single"
              required
              weekStartsOn={1}
              selected={pickerDate(selected)}
              onSelect={(date) => pickDay(isoDate(date))}
              month={pickerDate(month)}
              onMonthChange={(date) => {
                // The chosen day follows the month, so the panel never shows a day out of view.
                const first = isoDate(date);
                pickDay(firstOfMonth(today) === first ? today : first);
              }}
              labels={{
                labelDayButton: (date, modifiers) => {
                  const list = byDate.get(isoDate(date)) ?? [];
                  const count = (status: "planned" | "inProgress" | "done" | "missed") =>
                    list.filter((entry) => {
                      const s = entryStatus(entry, today);
                      return status === "planned"
                        ? s === "today" || s === "upcoming"
                        : s === status;
                    }).length;
                  const parts = (["inProgress", "planned", "done", "missed"] as const).flatMap(
                    (status) =>
                      count(status) > 0
                        ? [
                            t(
                              status === "inProgress"
                                ? "dayInProgress"
                                : status === "planned"
                                  ? "dayPlanned"
                                  : status === "done"
                                    ? "dayDone"
                                    : "dayMissed",
                              { count: count(status) },
                            ),
                          ]
                        : [],
                  );
                  return t("dayLabel", {
                    date: shortDate(isoDate(date)),
                    today: modifiers.today ? "yes" : "no",
                    summary: parts.length > 0 ? parts.join(", ") : t("dayNothing"),
                  });
                },
              }}
              aria-busy={entriesLoad.kind === "loading"}
              className={cn(
                "bg-surface w-full rounded-2xl border p-2 transition-opacity md:p-3 xl:min-w-0 xl:flex-1",
                entriesLoad.kind === "loading" && "opacity-70",
              )}
              classNames={{
                root: "w-full",
                day: "relative w-full p-0 text-center select-none md:p-0.5",
                today: "",
              }}
              components={{ DayButton: PlanDayButton }}
            />
          </PlanDaysContext>
          <div className="xl:sticky xl:top-[calc(1rem+var(--shell-top))] xl:w-80 xl:shrink-0">
            {dayPanel}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 lg:size-9"
              aria-label={t("earlier")}
              onClick={() => pickDay(addDays(selected, -7))}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </Button>
            <span className="text-sm font-semibold tabular-nums">
              {format.dateTimeRange(utcDate(week[0]!), utcDate(week[6]!), {
                day: "numeric",
                month: "short",
                timeZone: "UTC",
              })}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 lg:size-9"
              aria-label={t("later")}
              onClick={() => pickDay(addDays(selected, 7))}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </Button>
          </div>
          {entriesLoad.kind === "loading" ? (
            <LoadingState rows={2} />
          ) : (
            <ol className="grid grid-cols-1 gap-1.5 md:grid-cols-7">
              {week.map((date) => {
                const onDate = byDate.get(date) ?? [];
                const isToday = date === today;
                return (
                  <li
                    key={date}
                    className={cn(
                      "bg-surface flex min-h-12 min-w-0 items-start gap-2 rounded-xl border p-2 md:min-h-72 md:flex-col",
                      isToday && "border-primary/60",
                    )}
                  >
                    <span
                      className={cn(
                        "w-24 shrink-0 pt-2 text-sm font-semibold tabular-nums md:w-auto md:pt-0",
                        isToday ? "text-primary" : "text-muted-foreground",
                      )}
                    >
                      {shortDate(date)}
                      {isToday && <span className="sr-only">{t("todaySr")}</span>}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1 md:w-full">
                      {onDate.map((entry) => (
                        <EntryChip
                          key={entry.id}
                          entry={entry}
                          today={today}
                          hint={hint}
                          onOpen={onOpen}
                        />
                      ))}
                      {/* Past days are history: sessions go on today or later. */}
                      {onAdd && date >= today && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="text-muted-foreground h-10 justify-start gap-1.5 rounded-lg px-2 text-sm md:h-8"
                          aria-label={t("addOn", { date: shortDate(date) })}
                          onClick={() => onAdd(date)}
                        >
                          <Plus className="size-4" aria-hidden="true" />
                          <span className={cn(onDate.length > 0 && "md:sr-only")}>{t("add")}</span>
                        </Button>
                      )}
                      {!onAdd && onDate.length === 0 && (
                        <span className="text-muted-foreground pt-2 text-sm md:pt-0">
                          {t(date < today ? "nothingShort" : "restShort")}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </>
  );
}
