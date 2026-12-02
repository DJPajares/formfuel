"use client";

import {
  addDays,
  type IsoWeekday,
  QUICK_FILL_DEFAULT_WEEKS,
  QUICK_FILL_MAX_WEEKS,
  quickFill,
  SCHEDULE_WRITE_MAX,
  suggestedWeekdays,
  toLocalDateString,
  uuidv7,
  weekOf,
} from "@formfuel/shared";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Minus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { StatusLabel } from "@/components/schedule-status";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { WeekdayPicker } from "@/components/weekday-picker";
import { utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { entryStatus, type ScheduledEntry } from "@/lib/schedule";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { cn } from "@/lib/utils";

/** Weeks shown at once: four, like a month. */
const WINDOW_WEEKS = 4;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A workout: a day of a plan, or one already on the client's calendar. */
interface Workout {
  dayId: string;
  title: string;
  /** On the calendar: its next date in view, which tells apart two copies of one workout. */
  next?: string;
}

interface LibraryPlan {
  id: string;
  title: string;
  dayCount: number;
  isTemplate: boolean;
}

/** The client's calendar plan: the workouts on their calendar, edited apart from the library. */
interface Calendar {
  planId: string | null;
  /** Set when the client still follows a plan in rotation, from before the calendar. */
  rotationTitle: string | null;
  workouts: Workout[];
}

type Load<T> = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; value: T };

/** How putting workouts on the calendar went. */
type AddOutcome = "added" | "full" | "failed";

async function fetchCalendar(clientId: string): Promise<Load<Calendar>> {
  try {
    const res = await api.clients[":clientId"].assignment.$get({
      param: { clientId },
      query: { date: toLocalDateString() },
    });
    if (!res.ok) return { kind: "failed" };
    const { assignment } = await res.json();
    if (!assignment)
      return { kind: "ready", value: { planId: null, rotationTitle: null, workouts: [] } };
    const calendar = assignment.scheduleMode === "calendar";
    return {
      kind: "ready",
      value: {
        planId: calendar ? assignment.planId : null,
        rotationTitle: calendar ? null : assignment.planTitle,
        workouts: calendar ? assignment.days.map(({ dayId, title }) => ({ dayId, title })) : [],
      },
    };
  } catch {
    return { kind: "failed" };
  }
}

async function fetchEntries(
  clientId: string,
  from: string,
  to: string,
): Promise<Load<ScheduledEntry[]>> {
  try {
    const res = await api.clients[":clientId"].schedule.$get({
      param: { clientId },
      query: { from, to },
    });
    if (!res.ok) return { kind: "failed" };
    const { scheduleMode, entries } = await res.json();
    // A rotation plan has no dates: its calendar starts empty.
    return { kind: "ready", value: scheduleMode === "calendar" ? entries : [] };
  } catch {
    return { kind: "failed" };
  }
}

async function fetchLibrary(): Promise<Load<LibraryPlan[]>> {
  try {
    const res = await api.plans.$get();
    if (!res.ok) return { kind: "failed" };
    const { plans } = await res.json();
    return {
      kind: "ready",
      value: plans
        .filter((plan) => plan.dayCount > 0)
        .map(({ id, title, dayCount, isTemplate }) => ({ id, title, dayCount, isTemplate })),
    };
  } catch {
    return { kind: "failed" };
  }
}

/** A plan's workouts, with the training days it suggests. */
async function fetchPlanDays(
  planId: string,
): Promise<{ days: Workout[]; suggested: IsoWeekday[] } | null> {
  try {
    const res = await api.plans[":id"].$get({ param: { id: planId } });
    if (!res.ok) return null;
    const plan = await res.json();
    return {
      days: plan.days.map((day) => ({ dayId: day.id, title: day.title })),
      suggested: plan.suggestedWeekdays.filter((d): d is IsoWeekday => d >= 1 && d <= 7),
    };
  } catch {
    return null;
  }
}

/**
 * The coach's plan for a client, as one calendar (PRD §8.3): add a plan to spread its workouts
 * over the weeks, or add a single session on a day. Workouts on the calendar are the client's
 * own copies, so editing them never changes the coach's plans. On tablet and desktop each week is
 * a 7-day grid; on phone it is a list of days. Every action is a button: nothing needs dragging.
 * `self` is a solo user planning their own training.
 */
export function ClientSchedule({
  clientId,
  name,
  self = false,
}: {
  clientId: string;
  name: string;
  self?: boolean;
}) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const [today] = useState(() => toLocalDateString());
  const [windowStart, setWindowStart] = useState(() => weekOf(today).start);
  const windowEnd = addDays(windowStart, WINDOW_WEEKS * 7 - 1);
  const [entriesResult, setEntriesResult] = useState<{
    key: string;
    load: Load<ScheduledEntry[]>;
  } | null>(null);
  const key = `${clientId}:${windowStart}`;
  const entriesLoad: Load<ScheduledEntry[]> =
    entriesResult?.key === key ? entriesResult.load : { kind: "loading" };
  const [calendar, setCalendar] = useState<Load<Calendar>>({ kind: "loading" });
  const [library, setLibrary] = useState<Load<LibraryPlan[]>>({ kind: "loading" });
  // Opened from the plans list ("Add to a calendar"): that plan starts picked.
  const addParam = useSearchParams().get("add");
  const router = useRouter();
  const pathname = usePathname();
  const [planSheet, setPlanSheet] = useState<{ planId: string | null } | null>(() =>
    addParam && UUID.test(addParam) ? { planId: addParam } : null,
  );
  const [editing, setEditing] = useState<ScheduledEntry | null>(null);
  const [addingOn, setAddingOn] = useState<string | null>(null);

  useEffect(() => {
    if (entriesLoad.kind !== "loading") return;
    let active = true;
    void fetchEntries(clientId, windowStart, windowEnd).then((next) => {
      if (active) setEntriesResult({ key, load: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, windowStart, windowEnd, key, entriesLoad.kind]);

  useEffect(() => {
    if (calendar.kind !== "loading") return;
    let active = true;
    void fetchCalendar(clientId).then((next) => {
      if (active) setCalendar(next);
    });
    return () => {
      active = false;
    };
  }, [clientId, calendar.kind]);

  useEffect(() => {
    if (library.kind !== "loading") return;
    let active = true;
    void fetchLibrary().then((next) => {
      if (active) setLibrary(next);
    });
    return () => {
      active = false;
    };
  }, [library.kind]);

  const activeKeyRef = useRef(key);
  const activeClientRef = useRef(clientId);
  useEffect(() => {
    activeKeyRef.current = key;
    activeClientRef.current = clientId;
  }, [key, clientId]);

  // Silently refresh calendar entries, workouts, and library plans when returning from editing a workout.
  useRevalidateOnReturn(
    () => {
      const reqKey = key;
      const reqClientId = clientId;
      void Promise.all([
        fetchEntries(reqClientId, windowStart, windowEnd),
        fetchCalendar(reqClientId),
        fetchLibrary(),
      ]).then(([entries, nextCalendar, nextLibrary]) => {
        if (activeKeyRef.current === reqKey && entries.kind === "ready") {
          setEntriesResult({ key: reqKey, load: entries });
        }
        if (activeClientRef.current === reqClientId && nextCalendar.kind === "ready") {
          setCalendar(nextCalendar);
        }
        if (nextLibrary.kind === "ready") {
          setLibrary(nextLibrary);
        }
      });
    },
    entriesLoad.kind === "ready" && calendar.kind === "ready",
  );

  const changed = useCallback(async () => {
    const [entries, nextCalendar] = await Promise.all([
      fetchEntries(clientId, windowStart, windowEnd),
      fetchCalendar(clientId),
    ]);
    setEntriesResult({ key: `${clientId}:${windowStart}`, load: entries });
    setCalendar(nextCalendar);
    return nextCalendar;
  }, [clientId, windowStart, windowEnd]);

  const shortDate = (date: string) =>
    format.dateTime(utcDate(date), {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });

  /** Closes "Add a plan", dropping the plans list's `?add=`, so a reload doesn't reopen it. */
  function closePlanSheet() {
    setPlanSheet(null);
    if (addParam) router.replace(pathname, { scroll: false });
  }

  const calendarTitle = self ? t("calendarTitleSelf") : t("calendarTitle", { name });

  /** Puts workouts on the calendar. `full`: it holds as many workouts as it can. */
  async function addToCalendar(body: {
    entries: { id: string; localDate: string; dayId?: string; title?: string }[];
    replace?: { from: string; to: string };
    planId?: string;
  }): Promise<AddOutcome> {
    try {
      const res = await api.clients[":clientId"].calendar.$post({
        param: { clientId },
        json: { ...body, calendarTitle, localDate: toLocalDateString() },
      });
      if (!res.ok) {
        const failure = (await res.json().catch(() => null)) as {
          error?: { code?: string };
        } | null;
        return failure?.error?.code === "calendar_full" ? "full" : "failed";
      }
    } catch {
      return "failed";
    }
    await changed();
    return "added";
  }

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
    const next = await changed();
    // Removing a workout's last date removes the workout from the calendar: nothing to undo then.
    const dayId = entry.dayId;
    const kept =
      dayId !== null && next.kind === "ready" && next.value.workouts.some((w) => w.dayId === dayId);
    if (!kept) {
      toast(t("removed", { title: entry.title, date: shortDate(entry.localDate) }));
      return;
    }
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

  const weeks = Array.from({ length: WINDOW_WEEKS }, (_w, w) =>
    Array.from({ length: 7 }, (_d, d) => addDays(windowStart, w * 7 + d)),
  );
  const entries = entriesLoad.kind === "ready" ? entriesLoad.value : [];
  const thisWeek = weekOf(today).start;
  const current = calendar.kind === "ready" ? calendar.value : null;
  const editHref = (dayId: string) =>
    current?.planId ? `/coach/plans/${current.planId}?client=${clientId}&day=${dayId}` : null;

  return (
    <section aria-labelledby="client-schedule" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <h2 id="client-schedule" className="flex items-center gap-2 text-xl font-bold">
            <CalendarDays className="text-primary size-5" aria-hidden="true" />
            {t("heading")}
          </h2>
          <p className="text-muted-foreground text-base md:text-sm">
            {t(self ? "introSelf" : "intro")}
          </p>
        </div>
        <Button
          type="button"
          className="h-11 gap-2 rounded-xl px-4 text-base font-semibold md:text-sm lg:h-9"
          onClick={() => setPlanSheet({ planId: null })}
        >
          <Plus className="size-5 md:size-4" aria-hidden="true" />
          {t("addPlan")}
        </Button>
      </div>

      {current?.rotationTitle && (
        <p className="bg-surface-raised text-muted-foreground rounded-xl p-3 text-sm leading-relaxed">
          {t(self ? "rotationNoteSelf" : "rotationNote", { title: current.rotationTitle })}
        </p>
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

      {entriesLoad.kind === "loading" ? (
        <LoadingState rows={2} />
      ) : entriesLoad.kind === "failed" ? (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => setEntriesResult(null)}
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
              <h3 className="text-muted-foreground text-sm font-semibold">
                {t("weekOf", {
                  date: format.dateTime(utcDate(dates[0]!), {
                    day: "numeric",
                    month: "short",
                    timeZone: "UTC",
                  }),
                })}
              </h3>
              <ol className="grid grid-cols-1 gap-1.5 md:grid-cols-7">
                {dates.map((date) => {
                  const onDate = entries.filter((e) => e.localDate === date);
                  const isToday = date === today;
                  return (
                    <li
                      key={date}
                      className={cn(
                        "bg-surface flex min-h-12 min-w-0 items-start gap-2 rounded-xl border p-2 md:min-h-28 md:flex-col",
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
                        {/* Past days are history: sessions go on today or later. */}
                        {date >= today && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="text-muted-foreground h-10 justify-start gap-1.5 rounded-lg px-2 text-sm md:h-8"
                            aria-label={t("addOn", { date: shortDate(date) })}
                            onClick={() => setAddingOn(date)}
                          >
                            <Plus className="size-4" aria-hidden="true" />
                            <span className={cn(onDate.length > 0 && "md:sr-only")}>
                              {t("add")}
                            </span>
                          </Button>
                        )}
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
        editHref={editHref}
        onClose={() => setEditing(null)}
        onMove={move}
        onRemove={remove}
        shortDate={shortDate}
      />
      <AddSessionSheet
        date={addingOn}
        workouts={(current?.workouts ?? []).map((w) => ({
          ...w,
          next: entries
            .filter((e) => e.dayId === w.dayId && e.localDate >= today)
            .map((e) => e.localDate)
            .toSorted()[0],
        }))}
        library={library}
        onRetryLibrary={() => setLibrary({ kind: "loading" })}
        onClose={() => setAddingOn(null)}
        onAdd={async (entry) => {
          const outcome = await addToCalendar({ entries: [entry] });
          if (outcome === "added") {
            setAddingOn(null);
            toast(t("sessionAdded", { date: shortDate(entry.localDate) }));
          }
          return outcome;
        }}
        shortDate={shortDate}
      />
      <AddPlanSheet
        open={planSheet}
        library={library}
        today={today}
        self={self}
        onRetryLibrary={() => setLibrary({ kind: "loading" })}
        onClose={closePlanSheet}
        onAdd={async (body, start) => {
          const outcome = await addToCalendar(body);
          if (outcome === "added") {
            closePlanSheet();
            setWindowStart(weekOf(start).start);
            setEntriesResult(null);
            toast(t("filled", { count: body.entries.length }));
          }
          return outcome;
        }}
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
        "h-auto min-h-11 w-full min-w-0 flex-col items-start gap-0 rounded-lg border px-2.5 py-1.5 text-left whitespace-normal",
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
  editHref,
  onClose,
  onMove,
  onRemove,
  shortDate,
}: {
  entry: ScheduledEntry | null;
  today: string;
  editHref: (dayId: string) => string | null;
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
            editHref={entry.dayId ? editHref(entry.dayId) : null}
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
  editHref,
  onClose,
  onMove,
  onRemove,
  shortDate,
}: {
  entry: ScheduledEntry;
  today: string;
  editHref: string | null;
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
      <div className="flex flex-col gap-4 px-5 pb-2">
        {done ? (
          <p className="text-muted-foreground text-base md:text-sm">
            {t("doneOn", { date: shortDate(entry.doneDate!) })}
          </p>
        ) : (
          <>
            {editHref && (
              <Link
                href={editHref}
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "h-12 justify-start gap-2 rounded-xl text-base md:h-10 md:text-sm",
                )}
              >
                <Pencil className="size-4" aria-hidden="true" />
                {t("editExercises")}
              </Link>
            )}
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
          </>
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

type NewEntry = { id: string; localDate: string; dayId?: string; title?: string };

/** One session on a date: a new one, one already on the calendar, or a day of a plan. */
function AddSessionSheet({
  date,
  workouts,
  library,
  onRetryLibrary,
  onClose,
  onAdd,
  shortDate,
}: {
  date: string | null;
  workouts: Workout[];
  library: Load<LibraryPlan[]>;
  onRetryLibrary: () => void;
  onClose: () => void;
  onAdd: (entry: NewEntry) => Promise<AddOutcome>;
  shortDate: (date: string) => string;
}) {
  return (
    <Sheet open={date !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className={cn(FOOD_SHEET_CLASS, "gap-0 p-0 md:rounded-2xl")}>
        {date && (
          <AddSessionBody
            key={date}
            date={date}
            workouts={workouts}
            library={library}
            onRetryLibrary={onRetryLibrary}
            onAdd={onAdd}
            shortDate={shortDate}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function AddSessionBody({
  date,
  workouts,
  library,
  onRetryLibrary,
  onAdd,
  shortDate,
}: {
  date: string;
  workouts: Workout[];
  library: Load<LibraryPlan[]>;
  onRetryLibrary: () => void;
  onAdd: (entry: NewEntry) => Promise<AddOutcome>;
  shortDate: (date: string) => string;
}) {
  const t = useTranslations("Schedule");
  const [state, setState] = useState<"idle" | "saving" | "failed" | "full">("idle");
  const [title, setTitle] = useState("");
  const [openPlan, setOpenPlan] = useState<string | null>(null);
  // One id until it's added, so a retry after a lost response never adds it twice.
  const [entryId] = useState(uuidv7);
  const [planDays, setPlanDays] = useState<Record<string, Load<Workout[]>>>({});

  function add(entry: Omit<NewEntry, "id" | "localDate">) {
    setState("saving");
    void onAdd({ id: entryId, localDate: date, ...entry }).then((outcome) =>
      setState(outcome === "added" ? "idle" : outcome),
    );
  }

  function togglePlan(planId: string) {
    const next = openPlan === planId ? null : planId;
    setOpenPlan(next);
    if (next === null || planDays[next]?.kind === "ready") return;
    setPlanDays((prev) => ({ ...prev, [next]: { kind: "loading" } }));
    void fetchPlanDays(next).then((result) =>
      setPlanDays((prev) => ({
        ...prev,
        [next]: result ? { kind: "ready", value: result.days } : { kind: "failed" },
      })),
    );
  }

  const saving = state === "saving";
  const workoutButton = (workout: Workout) => (
    <li key={workout.dayId}>
      <Button
        type="button"
        variant="outline"
        className="h-12 w-full justify-start gap-2 rounded-xl text-base font-semibold md:h-10 md:text-sm"
        disabled={saving}
        onClick={() => add({ dayId: workout.dayId })}
      >
        <Dumbbell className="text-muted-foreground size-4" aria-hidden="true" />
        <span className="truncate">{workout.title}</span>
        {workout.next && (
          <span className="text-muted-foreground ml-auto shrink-0 text-sm font-normal">
            {t("nextOn", { date: shortDate(workout.next) })}
          </span>
        )}
      </Button>
    </li>
  );

  return (
    <>
      <SheetHeader className="gap-1.5 px-5 pt-5 pb-3">
        <SheetTitle className="text-xl font-extrabold tracking-tight">
          {t("addTitle", { date: shortDate(date) })}
        </SheetTitle>
        <SheetDescription className="text-sm">{t("addBody")}</SheetDescription>
      </SheetHeader>
      <ScrollShadow className="flex min-h-0 flex-col gap-5 px-5 pb-5">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim()) add({ title: title.trim() });
          }}
        >
          <Label htmlFor="new-session">{t("newSessionLabel")}</Label>
          <div className="flex gap-2">
            <Input
              id="new-session"
              value={title}
              maxLength={120}
              placeholder={t("newSessionPlaceholder")}
              onChange={(event) => setTitle(event.target.value)}
              className="h-11 flex-1 lg:h-9"
            />
            <Button
              type="submit"
              className="h-11 lg:h-9"
              focusableWhenDisabled
              disabled={!title.trim() || saving}
            >
              {t("add")}
            </Button>
          </div>
          <p className="text-muted-foreground text-sm">{t("newSessionHint")}</p>
        </form>

        {workouts.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t("onCalendarHeading")}</h3>
            <ul className="flex flex-col gap-1.5">{workouts.map(workoutButton)}</ul>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t("fromPlanHeading")}</h3>
          {library.kind === "loading" ? (
            <LoadingState rows={1} />
          ) : library.kind === "failed" ? (
            <ErrorState
              title={t("plansFailedTitle")}
              description={t("loadFailedBody")}
              onRetry={onRetryLibrary}
            />
          ) : library.value.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("noPlans")}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {library.value.map((plan) => {
                const open = openPlan === plan.id;
                const days = planDays[plan.id];
                return (
                  <li key={plan.id} className="flex flex-col gap-1.5">
                    <Button
                      type="button"
                      variant={open ? "secondary" : "ghost"}
                      className="h-12 w-full justify-between gap-2 rounded-xl text-base md:h-10 md:text-sm"
                      aria-expanded={open}
                      onClick={() => togglePlan(plan.id)}
                    >
                      <span className="truncate font-semibold">{plan.title}</span>
                      <span className="text-muted-foreground shrink-0 text-sm font-normal">
                        {t("workoutCount", { count: plan.dayCount })}
                      </span>
                    </Button>
                    {open &&
                      (days?.kind === "ready" ? (
                        <ul className="flex flex-col gap-1.5 pl-3">
                          {days.value.map(workoutButton)}
                        </ul>
                      ) : days?.kind === "failed" ? (
                        <ErrorNotice>{t("planDaysFailed")}</ErrorNotice>
                      ) : (
                        <LoadingState rows={1} />
                      ))}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {state === "failed" && <ErrorNotice>{t("addFailed")}</ErrorNotice>}
        {state === "full" && <ErrorNotice>{t("calendarFull")}</ErrorNotice>}
      </ScrollShadow>
    </>
  );
}

/** A whole plan spread over the calendar: a start date, training days and a number of weeks. */
function AddPlanSheet({
  open,
  library,
  today,
  self,
  onRetryLibrary,
  onClose,
  onAdd,
}: {
  open: { planId: string | null } | null;
  library: Load<LibraryPlan[]>;
  today: string;
  self: boolean;
  onRetryLibrary: () => void;
  onClose: () => void;
  onAdd: (
    body: {
      entries: NewEntry[];
      replace: { from: string; to: string };
      planId: string;
    },
    start: string,
  ) => Promise<AddOutcome>;
}) {
  return (
    <Sheet open={open !== null} onOpenChange={(next) => !next && onClose()}>
      <SheetContent side="bottom" className={cn(FOOD_SHEET_CLASS, "gap-0 p-0 md:rounded-2xl")}>
        {open && (
          <AddPlanBody
            key={open.planId ?? "pick"}
            initialPlanId={open.planId}
            library={library}
            today={today}
            self={self}
            onRetryLibrary={onRetryLibrary}
            onAdd={onAdd}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function AddPlanBody({
  initialPlanId,
  library,
  today,
  self,
  onRetryLibrary,
  onAdd,
}: {
  initialPlanId: string | null;
  library: Load<LibraryPlan[]>;
  today: string;
  self: boolean;
  onRetryLibrary: () => void;
  onAdd: (
    body: { entries: NewEntry[]; replace: { from: string; to: string }; planId: string },
    start: string,
  ) => Promise<AddOutcome>;
}) {
  const t = useTranslations("Schedule");
  const [planId, setPlanId] = useState<string | null>(initialPlanId);
  const [daysResult, setDaysResult] = useState<{ planId: string; load: Load<Workout[]> } | null>(
    null,
  );
  const days: Load<Workout[]> | null =
    planId === null ? null : daysResult?.planId === planId ? daysResult.load : { kind: "loading" };
  const [start, setStart] = useState(today);
  const [weekdays, setWeekdays] = useState<IsoWeekday[]>([]);
  const [weeks, setWeeks] = useState(QUICK_FILL_DEFAULT_WEEKS);
  const [state, setState] = useState<"idle" | "saving" | "failed" | "full">("idle");
  const plan = library.kind === "ready" ? library.value.find((p) => p.id === planId) : undefined;

  useEffect(() => {
    if (planId === null) return;
    let active = true;
    void fetchPlanDays(planId).then((result) => {
      if (!active) return;
      if (!result) return setDaysResult({ planId, load: { kind: "failed" } });
      setDaysResult({ planId, load: { kind: "ready", value: result.days } });
      setWeekdays(
        result.suggested.length > 0 ? result.suggested : suggestedWeekdays(result.days.length),
      );
    });
    return () => {
      active = false;
    };
  }, [planId]);

  if (planId === null) {
    return (
      <>
        <SheetHeader className="gap-1.5 px-5 pt-5 pb-3">
          <SheetTitle className="text-xl font-extrabold tracking-tight">
            {t("addPlanTitle")}
          </SheetTitle>
          <SheetDescription className="text-sm leading-relaxed">
            {t(self ? "addPlanBodySelf" : "addPlanBody")}
          </SheetDescription>
        </SheetHeader>
        <ScrollShadow className="flex min-h-0 flex-col px-5 pb-5">
          {library.kind === "loading" ? (
            <LoadingState rows={2} />
          ) : library.kind === "failed" ? (
            <ErrorState
              title={t("plansFailedTitle")}
              description={t("loadFailedBody")}
              onRetry={onRetryLibrary}
            />
          ) : library.value.length === 0 ? (
            <p className="text-muted-foreground py-4 text-base md:text-sm">{t("noPlans")}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {library.value.map((option) => (
                <li key={option.id}>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-12 w-full justify-between gap-3 rounded-xl py-2 text-left text-base whitespace-normal md:min-h-10 md:text-sm"
                    onClick={() => setPlanId(option.id)}
                  >
                    <span className="min-w-0 font-semibold">{option.title}</span>
                    <span className="text-muted-foreground shrink-0 text-sm font-normal">
                      {t("workoutCount", { count: option.dayCount })}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </ScrollShadow>
      </>
    );
  }

  // From today on: a past start would replace missed workouts (history) with already-missed ones.
  const validStart = /^\d{4}-\d{2}-\d{2}$/.test(start) && start >= today;
  const workouts = days?.kind === "ready" ? days.value : [];
  const fill = validStart ? quickFill({ start, weekdays, weeks, days: workouts }) : [];
  const tooMany = fill.length > SCHEDULE_WRITE_MAX;

  async function submit() {
    if (planId === null || fill.length === 0 || tooMany) return;
    setState("saving");
    const outcome = await onAdd(
      {
        entries: fill.map(({ localDate, day }) => ({
          id: uuidv7(),
          localDate,
          dayId: day.dayId,
        })),
        replace: { from: start, to: addDays(start, weeks * 7 - 1) },
        planId,
      },
      start,
    );
    setState(outcome === "added" ? "idle" : outcome);
  }

  return (
    <>
      <SheetHeader className="gap-1.5 px-5 pt-5 pb-3">
        <SheetTitle className="text-xl font-extrabold tracking-tight">
          {plan?.title ?? t("addPlanTitle")}
        </SheetTitle>
        <SheetDescription className="text-sm leading-relaxed">
          {t(self ? "spreadBodySelf" : "spreadBody")}
        </SheetDescription>
      </SheetHeader>
      <ScrollShadow className="flex min-h-0 flex-col">
        <form
          id="add-plan"
          className="flex flex-col gap-4 px-5 pb-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {days?.kind === "failed" && <ErrorNotice>{t("planDaysFailed")}</ErrorNotice>}
          {days?.kind === "ready" && (
            <p className="text-sm">
              {t("planWorkouts", { titles: workouts.map((w) => w.title).join(", ") })}
            </p>
          )}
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
            <WeekdayPicker labelledBy="fill-weekdays" value={weekdays} onChange={setWeekdays} />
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
          <FillPreview validStart={validStart} fill={fill} tooMany={tooMany} />
          <p className="text-muted-foreground text-sm">{t("fillReplaces")}</p>
          {state === "failed" && <ErrorNotice>{t("fillFailed")}</ErrorNotice>}
          {state === "full" && <ErrorNotice>{t("calendarFull")}</ErrorNotice>}
        </form>
      </ScrollShadow>
      <SheetFooter className="flex-col-reverse gap-2 border-t px-5 pt-4 md:flex-row md:justify-between">
        {(initialPlanId === null ||
          days?.kind === "failed" ||
          (days?.kind === "ready" && days.value.length === 0)) && (
          <Button
            type="button"
            variant="ghost"
            className="h-12 rounded-xl md:h-10"
            onClick={() => setPlanId(null)}
          >
            {t("otherPlan")}
          </Button>
        )}
        <Button
          type="submit"
          form="add-plan"
          className="h-12 rounded-xl text-base font-semibold md:ml-auto md:h-10 md:text-sm"
          focusableWhenDisabled
          disabled={fill.length === 0 || tooMany || state === "saving"}
        >
          {state === "saving" ? t("filling") : t("fill", { count: fill.length })}
        </Button>
      </SheetFooter>
    </>
  );
}

function FillPreview({
  validStart,
  fill,
  tooMany,
}: {
  validStart: boolean;
  fill: { localDate: string }[];
  tooMany: boolean;
}) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const dateLabel = (date: string) =>
    format.dateTime(utcDate(date), {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  return (
    <p className="text-sm leading-relaxed" aria-live="polite">
      {!validStart
        ? t("fillStartPast")
        : fill.length === 0
          ? t("fillNothing")
          : tooMany
            ? t("fillTooMany", { max: SCHEDULE_WRITE_MAX })
            : t("fillPreview", {
                count: fill.length,
                from: dateLabel(fill[0]!.localDate),
                to: dateLabel(fill.at(-1)!.localDate),
              })}
    </p>
  );
}
