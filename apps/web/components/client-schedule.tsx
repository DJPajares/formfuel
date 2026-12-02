"use client";

import {
  addDays,
  type IsoWeekday,
  QUICK_FILL_DEFAULT_WEEKS,
  QUICK_FILL_MAX_WEEKS,
  quickFill,
  SCHEDULE_WRITE_MAX,
  toLocalDateString,
  uuidv7,
  weekOf,
} from "@formfuel/shared";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { StatusLabel } from "@/components/schedule-status";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { defaultWeekdays, entryStatus, type ScheduledEntry, WEEKDAYS } from "@/lib/schedule";
import { cn } from "@/lib/utils";

/** Weeks shown at once: four, like a month. */
const WINDOW_WEEKS = 4;
/** A Monday, to name the weekdays in the viewer's language. */
const A_MONDAY = "2024-01-01";

export interface ScheduleDay {
  dayId: string;
  title: string;
}

type Load = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; entries: ScheduledEntry[] };

async function fetchEntries(clientId: string, from: string, to: string): Promise<Load> {
  try {
    const res = await api.clients[":clientId"].schedule.$get({
      param: { clientId },
      query: { from, to },
    });
    if (!res.ok) return { kind: "failed" };
    const { entries } = await res.json();
    return { kind: "ready", entries };
  } catch {
    return { kind: "failed" };
  }
}

/**
 * The coach's calendar for a client in calendar mode (PRD §8.3): four weeks at a time, a quick
 * fill by weekdays, and moving, removing or adding single workouts. On tablet and desktop each
 * week is a 7-day grid; on phone it is a list of days. Every action is a button: nothing needs
 * dragging. `self` is a solo user scheduling their own plan.
 */
export function ClientSchedule({
  clientId,
  days,
  self = false,
  onChanged,
}: {
  clientId: string;
  days: ScheduleDay[];
  self?: boolean;
  /** Called after a change, so the plan summary's week can refresh. */
  onChanged?: () => void;
}) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const [today] = useState(() => toLocalDateString());
  const [windowStart, setWindowStart] = useState(() => weekOf(today).start);
  const windowEnd = addDays(windowStart, WINDOW_WEEKS * 7 - 1);
  const [result, setResult] = useState<{ key: string; load: Load } | null>(null);
  const key = `${clientId}:${windowStart}`;
  const load: Load = result?.key === key ? result.load : { kind: "loading" };
  const [fillOpen, setFillOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduledEntry | null>(null);
  const [addingOn, setAddingOn] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const next = await fetchEntries(clientId, windowStart, windowEnd);
    setResult({ key: `${clientId}:${windowStart}`, load: next });
  }, [clientId, windowStart, windowEnd]);

  useEffect(() => {
    if (load.kind !== "loading") return;
    let active = true;
    void fetchEntries(clientId, windowStart, windowEnd).then((next) => {
      if (active) setResult({ key, load: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, windowStart, windowEnd, key, load.kind]);

  const changed = async () => {
    await reload();
    onChanged?.();
  };

  const shortDate = (date: string) =>
    format.dateTime(utcDate(date), {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });

  async function remove(entry: ScheduledEntry) {
    try {
      const res = await api.clients[":clientId"].schedule[":scheduledId"].$delete({
        param: { clientId, scheduledId: entry.id },
      });
      if (!res.ok) {
        toast.error(t("removeFailed"));
        return;
      }
    } catch {
      toast.error(t("removeFailed"));
      return;
    }
    setEditing(null);
    await changed();
    toast(t("removed", { title: entry.title, date: shortDate(entry.localDate) }), {
      action: {
        label: t("undo"),
        onClick: () => {
          // The same id puts it back as it was.
          void (async () => {
            if (!entry.dayId) return;
            try {
              const back = await api.clients[":clientId"].schedule.$post({
                param: { clientId },
                json: {
                  entries: [{ id: entry.id, dayId: entry.dayId, localDate: entry.localDate }],
                },
              });
              if (!back.ok) toast.error(t("undoFailed"));
            } catch {
              toast.error(t("undoFailed"));
            }
            await changed();
          })();
        },
      },
    });
  }

  async function move(entry: ScheduledEntry, localDate: string): Promise<boolean> {
    try {
      const res = await api.clients[":clientId"].schedule[":scheduledId"].$patch({
        param: { clientId, scheduledId: entry.id },
        json: { localDate },
      });
      if (!res.ok) return false;
    } catch {
      return false;
    }
    setEditing(null);
    await changed();
    toast(t("moved", { title: entry.title, date: shortDate(localDate) }));
    return true;
  }

  async function add(day: ScheduleDay, localDate: string): Promise<boolean> {
    try {
      const res = await api.clients[":clientId"].schedule.$post({
        param: { clientId },
        json: { entries: [{ id: uuidv7(), dayId: day.dayId, localDate }] },
      });
      if (!res.ok) return false;
    } catch {
      return false;
    }
    setAddingOn(null);
    await changed();
    return true;
  }

  const weeks = Array.from({ length: WINDOW_WEEKS }, (_w, w) =>
    Array.from({ length: 7 }, (_d, d) => addDays(windowStart, w * 7 + d)),
  );
  const entries = load.kind === "ready" ? load.entries : [];
  const thisWeek = weekOf(today).start;

  return (
    <section aria-labelledby="client-schedule" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="client-schedule" className="flex items-center gap-2 text-base font-semibold">
          <CalendarDays className="text-primary size-5" aria-hidden="true" />
          {t("heading")}
        </h4>
        <Button
          type="button"
          variant={fillOpen ? "secondary" : "outline"}
          className="h-11 gap-2 rounded-full lg:h-9"
          aria-expanded={fillOpen}
          onClick={() => setFillOpen((open) => !open)}
        >
          <Sparkles className="size-4" aria-hidden="true" />
          {t("quickFill")}
        </Button>
      </div>

      {fillOpen && (
        <QuickFill
          clientId={clientId}
          days={days}
          today={today}
          self={self}
          onDone={async (start) => {
            setFillOpen(false);
            setWindowStart(weekOf(start).start);
            setResult(null);
            onChanged?.();
          }}
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 lg:size-9"
          aria-label={t("earlier")}
          onClick={() => setWindowStart((start) => addDays(start, -WINDOW_WEEKS * 7))}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Button>
        <div className="flex flex-col items-center text-center">
          <span className="text-sm font-semibold tabular-nums">
            {format.dateTimeRange(utcDate(windowStart), utcDate(windowEnd), {
              day: "numeric",
              month: "short",
              timeZone: "UTC",
            })}
          </span>
          {windowStart !== thisWeek && (
            <Button
              type="button"
              variant="link"
              className="h-11 px-2 text-sm lg:h-8"
              onClick={() => setWindowStart(thisWeek)}
            >
              {t("thisWeek")}
            </Button>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 lg:size-9"
          aria-label={t("later")}
          onClick={() => setWindowStart((start) => addDays(start, WINDOW_WEEKS * 7))}
        >
          <ChevronRight className="size-5" aria-hidden="true" />
        </Button>
      </div>

      {load.kind === "loading" ? (
        <LoadingState rows={2} />
      ) : load.kind === "failed" ? (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => setResult(null)}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {entries.length === 0 && (
            <p className="bg-surface text-muted-foreground rounded-xl border border-dashed p-4 text-base md:text-sm">
              {t(self ? "emptySelf" : "empty")}
            </p>
          )}
          {weeks.map((dates) => (
            <div key={dates[0]} className="flex flex-col gap-2">
              <h5 className="text-muted-foreground text-sm font-semibold">
                {t("weekOf", {
                  date: format.dateTime(utcDate(dates[0]!), {
                    day: "numeric",
                    month: "short",
                    timeZone: "UTC",
                  }),
                })}
              </h5>
              <ol className="grid grid-cols-1 gap-1.5 md:grid-cols-7">
                {dates.map((date) => {
                  const onDate = entries.filter((e) => e.localDate === date);
                  const isToday = date === today;
                  return (
                    <li
                      key={date}
                      className={cn(
                        "bg-surface flex min-h-12 items-start gap-2 rounded-xl border p-2 md:min-h-28 md:flex-col",
                        isToday && "border-primary/60",
                      )}
                    >
                      <span
                        className={cn(
                          "w-16 shrink-0 pt-2 text-sm font-semibold tabular-nums md:w-auto md:pt-0",
                          isToday ? "text-primary" : "text-muted-foreground",
                        )}
                      >
                        <span className="md:hidden">{shortDate(date)}</span>
                        <span className="hidden md:inline">
                          {format.dateTime(utcDate(date), {
                            weekday: "short",
                            day: "numeric",
                            timeZone: "UTC",
                          })}
                        </span>
                        {isToday && <span className="sr-only">{t("todaySr")}</span>}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-1 md:w-full">
                        {onDate.map((entry) => (
                          <EntryChip
                            key={entry.id}
                            entry={entry}
                            today={today}
                            onOpen={setEditing}
                          />
                        ))}
                        <Button
                          type="button"
                          variant="ghost"
                          className="text-muted-foreground h-10 justify-start gap-1.5 rounded-lg px-2 text-sm md:h-8"
                          aria-label={t("addOn", { date: shortDate(date) })}
                          onClick={() => setAddingOn(date)}
                        >
                          <Plus className="size-4" aria-hidden="true" />
                          <span className={cn(onDate.length > 0 && "md:sr-only")}>{t("add")}</span>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      )}

      <EntrySheet
        entry={editing}
        today={today}
        onClose={() => setEditing(null)}
        onMove={move}
        onRemove={remove}
        shortDate={shortDate}
      />
      <AddSheet
        date={addingOn}
        days={days}
        onClose={() => setAddingOn(null)}
        onAdd={add}
        shortDate={shortDate}
      />
    </section>
  );
}

function EntryChip({
  entry,
  today,
  onOpen,
}: {
  entry: ScheduledEntry;
  today: string;
  onOpen: (entry: ScheduledEntry) => void;
}) {
  const t = useTranslations("Schedule");
  const status = entryStatus(entry, today);
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() => onOpen(entry)}
      className={cn(
        "h-auto min-h-11 w-full flex-col items-start gap-0 rounded-lg border px-2.5 py-1.5 text-left whitespace-normal",
        status === "done" && "border-success/40 bg-success/10",
        status === "missed" && "border-warning/40 bg-warning/10",
        (status === "today" || status === "upcoming") && "bg-surface-raised",
      )}
    >
      <span className="w-full truncate text-sm font-semibold">{entry.title}</span>
      <StatusLabel status={status} />
      <span className="sr-only">{t("editHint")}</span>
    </Button>
  );
}

function EntrySheet({
  entry,
  today,
  onClose,
  onMove,
  onRemove,
  shortDate,
}: {
  entry: ScheduledEntry | null;
  today: string;
  onClose: () => void;
  onMove: (entry: ScheduledEntry, localDate: string) => Promise<boolean>;
  onRemove: (entry: ScheduledEntry) => Promise<void>;
  shortDate: (date: string) => string;
}) {
  return (
    <Sheet open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className={cn(FOOD_SHEET_CLASS, "gap-0 p-0 md:rounded-2xl")}>
        {entry && (
          <EntryBody
            key={entry.id}
            entry={entry}
            today={today}
            onClose={onClose}
            onMove={onMove}
            onRemove={onRemove}
            shortDate={shortDate}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function EntryBody({
  entry,
  today,
  onClose,
  onMove,
  onRemove,
  shortDate,
}: {
  entry: ScheduledEntry;
  today: string;
  onClose: () => void;
  onMove: (entry: ScheduledEntry, localDate: string) => Promise<boolean>;
  onRemove: (entry: ScheduledEntry) => Promise<void>;
  shortDate: (date: string) => string;
}) {
  const t = useTranslations("Schedule");
  const [date, setDate] = useState(entry.localDate);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const status = entryStatus(entry, today);
  const done = status === "done";
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);

  return (
    <>
      <SheetHeader className="gap-1.5 px-5 pt-5 pb-3">
        <SheetTitle className="text-xl font-extrabold tracking-tight">{entry.title}</SheetTitle>
        <SheetDescription className="flex flex-wrap items-center gap-2 text-sm">
          {shortDate(entry.localDate)}
          <StatusLabel status={status} />
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-3 px-5 pb-2">
        {done ? (
          <p className="text-muted-foreground text-base md:text-sm">
            {t("doneOn", { date: shortDate(entry.doneDate!) })}
          </p>
        ) : (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!validDate || date === entry.localDate) return;
              setState("saving");
              void onMove(entry, date).then((ok) => setState(ok ? "idle" : "failed"));
            }}
          >
            <Label htmlFor="move-date">{t("moveLabel")}</Label>
            <div className="flex gap-2">
              <Input
                id="move-date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="h-11 flex-1 lg:h-9"
              />
              <Button
                type="submit"
                className="h-11 lg:h-9"
                focusableWhenDisabled
                disabled={!validDate || date === entry.localDate || state === "saving"}
              >
                {t("move")}
              </Button>
            </div>
            {state === "failed" && <ErrorNotice>{t("moveFailed")}</ErrorNotice>}
          </form>
        )}
      </div>
      <SheetFooter className="flex-col-reverse gap-2 border-t px-5 pt-4 md:flex-row md:justify-between">
        {/* A done workout is history that past weeks count: it can't be removed. */}
        {!done && (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:text-destructive h-12 gap-2 rounded-xl md:h-10"
            onClick={() => void onRemove(entry)}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            {t("remove")}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          className="h-12 rounded-xl md:h-10"
          onClick={onClose}
        >
          {t("close")}
        </Button>
      </SheetFooter>
    </>
  );
}

function AddSheet({
  date,
  days,
  onClose,
  onAdd,
  shortDate,
}: {
  date: string | null;
  days: ScheduleDay[];
  onClose: () => void;
  onAdd: (day: ScheduleDay, localDate: string) => Promise<boolean>;
  shortDate: (date: string) => string;
}) {
  const t = useTranslations("Schedule");
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  return (
    <Sheet
      open={date !== null}
      onOpenChange={(open) => {
        if (!open) {
          setState("idle");
          onClose();
        }
      }}
    >
      <SheetContent side="bottom" className={cn(FOOD_SHEET_CLASS, "gap-0 p-0 md:rounded-2xl")}>
        {date && (
          <>
            <SheetHeader className="gap-1.5 px-5 pt-5 pb-3">
              <SheetTitle className="text-xl font-extrabold tracking-tight">
                {t("addTitle", { date: shortDate(date) })}
              </SheetTitle>
              <SheetDescription className="text-sm">{t("addBody")}</SheetDescription>
            </SheetHeader>
            <ul className="flex flex-col gap-1.5 px-5 pb-4">
              {days.map((day) => (
                <li key={day.dayId}>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 w-full justify-start rounded-xl text-base font-semibold md:h-10 md:text-sm"
                    disabled={state === "saving"}
                    onClick={() => {
                      setState("saving");
                      void onAdd(day, date).then((ok) => setState(ok ? "idle" : "failed"));
                    }}
                  >
                    {day.title}
                  </Button>
                </li>
              ))}
            </ul>
            {state === "failed" && (
              <div className="px-5 pb-4">
                <ErrorNotice>{t("addFailed")}</ErrorNotice>
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Quick fill (PRD §8.3): a start date, training weekdays and a number of weeks. */
function QuickFill({
  clientId,
  days,
  today,
  self,
  onDone,
}: {
  clientId: string;
  days: ScheduleDay[];
  today: string;
  self: boolean;
  onDone: (start: string) => Promise<void>;
}) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const [start, setStart] = useState(today);
  const [weekdays, setWeekdays] = useState<IsoWeekday[]>(() => defaultWeekdays(days.length));
  const [weeks, setWeeks] = useState(QUICK_FILL_DEFAULT_WEEKS);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  // From today on: a past start would replace missed workouts (history) with already-missed ones.
  const validStart = /^\d{4}-\d{2}-\d{2}$/.test(start) && start >= today;
  const fill = validStart ? quickFill({ start, weekdays, weeks, days }) : [];

  async function submit() {
    if (fill.length === 0 || fill.length > SCHEDULE_WRITE_MAX) return;
    setState("saving");
    try {
      const res = await api.clients[":clientId"].schedule.$post({
        param: { clientId },
        json: {
          entries: fill.map(({ localDate, day }) => ({
            id: uuidv7(),
            dayId: day.dayId,
            localDate,
          })),
          replaceFrom: start,
        },
      });
      if (!res.ok) return setState("failed");
      setState("idle");
      toast(t("filled", { count: fill.length }));
      await onDone(start);
    } catch {
      setState("failed");
    }
  }

  return (
    <form
      className="bg-surface flex flex-col gap-4 rounded-2xl border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t(self ? "quickFillBodySelf" : "quickFillBody")}
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fill-start">{t("startLabel")}</Label>
        <Input
          id="fill-start"
          type="date"
          min={today}
          value={start}
          onChange={(event) => setStart(event.target.value)}
          className="h-11 md:max-w-xs lg:h-9"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span id="fill-weekdays" className="text-sm font-medium">
          {t("weekdaysLabel")}
        </span>
        <ToggleGroup
          multiple
          aria-labelledby="fill-weekdays"
          value={weekdays.map(String)}
          onValueChange={(next) =>
            setWeekdays(next.map(Number).toSorted((a, b) => a - b) as IsoWeekday[])
          }
          className="flex-wrap"
        >
          {WEEKDAYS.map((weekday) => (
            <ToggleGroupItem
              key={weekday}
              value={String(weekday)}
              variant="outline"
              aria-label={format.dateTime(utcDate(addDays(A_MONDAY, weekday - 1)), {
                weekday: "long",
                timeZone: "UTC",
              })}
              className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground size-11 rounded-full font-semibold lg:size-10"
            >
              {format.dateTime(utcDate(addDays(A_MONDAY, weekday - 1)), {
                weekday: "narrow",
                timeZone: "UTC",
              })}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="flex flex-col gap-1.5">
        <span id="fill-weeks" className="text-sm font-medium">
          {t("weeksLabel")}
        </span>
        <fieldset className="flex items-center gap-2" aria-labelledby="fill-weeks">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 rounded-full lg:size-9"
            aria-label={t("fewerWeeks")}
            disabled={weeks <= 1}
            onClick={() => setWeeks((w) => Math.max(1, w - 1))}
          >
            <Minus className="size-4" aria-hidden="true" />
          </Button>
          <span
            className="min-w-20 text-center text-base font-semibold tabular-nums"
            aria-live="polite"
          >
            {t("weeks", { count: weeks })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 rounded-full lg:size-9"
            aria-label={t("moreWeeks")}
            disabled={weeks >= QUICK_FILL_MAX_WEEKS}
            onClick={() => setWeeks((w) => Math.min(QUICK_FILL_MAX_WEEKS, w + 1))}
          >
            <Plus className="size-4" aria-hidden="true" />
          </Button>
        </fieldset>
      </div>
      <p className="text-sm leading-relaxed" aria-live="polite">
        {!validStart
          ? t("fillStartPast")
          : fill.length === 0
            ? t("fillNothing")
            : t("fillPreview", {
                count: fill.length,
                from: format.dateTime(utcDate(fill[0]!.localDate), {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                }),
                to: format.dateTime(utcDate(fill.at(-1)!.localDate), {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                }),
              })}
      </p>
      <p className="text-muted-foreground text-sm">{t("fillReplaces")}</p>
      {state === "failed" && <ErrorNotice>{t("fillFailed")}</ErrorNotice>}
      <Button
        type="submit"
        className="h-12 rounded-xl text-base font-semibold md:h-10 md:self-start md:text-sm"
        focusableWhenDisabled
        disabled={fill.length === 0 || state === "saving"}
      >
        {state === "saving" ? t("filling") : t("fill", { count: fill.length })}
      </Button>
    </form>
  );
}
