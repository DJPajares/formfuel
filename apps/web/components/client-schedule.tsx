"use client";

import {
  addDays,
  type IsoWeekday,
  REPEAT_FILL_DEFAULT,
  repeatFill,
  repeatFillMax,
  SCHEDULE_RANGE_MAX_DAYS,
  SCHEDULE_WRITE_MAX,
  suggestedWeekdays,
  toLocalDateString,
  uuidv7,
  weekOf,
} from "@formfuel/shared";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Minus,
  Pencil,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  type ComponentProps,
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { type DayButton } from "react-day-picker";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { StatusLabel } from "@/components/schedule-status";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Calendar, CalendarDayButton } from "@/components/ui/calendar";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WeekdayPicker } from "@/components/weekday-picker";
import { utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { entryStatus, type ScheduledEntry } from "@/lib/schedule";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { cn } from "@/lib/utils";

type CalendarView = "month" | "week";

/** The first day of `date`'s month. */
const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`;

/** The last day of `date`'s month. */
function lastOfMonth(date: string): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** A calendar date as the date picker's local midnight, and back: no time zone shifts it. */
function pickerDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}
const pad = (n: number) => String(n).padStart(2, "0");
function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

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

/** The chosen day under or beside the month: its workouts, and adding one from today on. */
function DayPanel({
  date,
  today,
  entries,
  load,
  onRetry,
  onOpen,
  onAdd,
  shortDate,
}: {
  date: string;
  today: string;
  entries: ScheduledEntry[];
  load: Load<ScheduledEntry[]>;
  onRetry: () => void;
  onOpen: (entry: ScheduledEntry) => void;
  onAdd: () => void;
  shortDate: (date: string) => string;
}) {
  const t = useTranslations("Schedule");
  return (
    <section
      aria-labelledby="schedule-day"
      className="bg-surface flex flex-col gap-2.5 rounded-2xl border p-3 md:p-4"
    >
      <h3
        id="schedule-day"
        aria-live="polite"
        className="flex items-baseline gap-2 text-lg font-bold"
      >
        {shortDate(date)}
        {date === today && (
          <span className="text-primary text-sm font-semibold">{t("status_today")}</span>
        )}
      </h3>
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
              <EntryChip entry={entry} today={today} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-base md:text-sm">
          {t(date < today ? "dayNothingPast" : "dayRest")}
        </p>
      )}
      {/* Past days are history: sessions go on today or later. */}
      {date >= today && (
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

/** A date field: the date on a button that opens a month calendar to pick from. */
function DatePickerField({
  id,
  label,
  value,
  min,
  onChange,
  action,
}: {
  id: string;
  label: string;
  value: string;
  min: string;
  onChange: (date: string) => void;
  /** Optional button rendered inline beside the date trigger (e.g. Move). */
  action?: React.ReactNode;
}) {
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex flex-col gap-2">
      <Label id={`${id}-label`} className="text-sm font-medium">
        {label}
      </Label>
      <div className="flex items-center gap-2">
        <Button
          id={id}
          ref={trigger}
          type="button"
          variant="outline"
          // The label and the chosen date both name it, as a date input's value would.
          aria-labelledby={`${id}-label ${id}-value`}
          aria-expanded={open}
          aria-controls={open ? `${id}-calendar` : undefined}
          className={cn(
            "bg-surface h-11 min-w-0 justify-start gap-2 rounded-xl text-base md:text-sm lg:h-10",
            action ? "flex-1" : "w-full md:max-w-xs",
          )}
          onClick={() => setOpen((was) => !was)}
        >
          <CalendarDays className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          <span id={`${id}-value`} className="truncate">
            {format.dateTime(utcDate(value), {
              weekday: "short",
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            })}
          </span>
        </Button>
        {action}
      </div>
      {open && (
        <Calendar
          id={`${id}-calendar`}
          mode="single"
          required
          weekStartsOn={1}
          selected={pickerDate(value)}
          defaultMonth={pickerDate(value)}
          startMonth={pickerDate(min)}
          disabled={{ before: pickerDate(min) }}
          onSelect={(date) => {
            onChange(isoDate(date));
            setOpen(false);
            // Back to the field: the picked day's button is gone with the calendar.
            trigger.current?.focus();
          }}
          className="bg-surface w-fit rounded-xl border p-2 [--cell-size:--spacing(9)] sm:[--cell-size:--spacing(10)]"
        />
      )}
    </div>
  );
}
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
interface CalendarInfo {
  planId: string | null;
  /** Set when the client still follows a plan in rotation, from before the calendar. */
  rotationTitle: string | null;
  workouts: Workout[];
}

type Load<T> = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; value: T };

/** How putting workouts on the calendar went. */
type AddOutcome = "added" | "full" | "failed";

async function fetchCalendar(clientId: string): Promise<Load<CalendarInfo>> {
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
        // Each date is its own copy, so a workout on several dates is offered once.
        workouts: calendar
          ? [
              ...new Map(assignment.days.map((d) => [d.title, { dayId: d.dayId, title: d.title }])),
            ].map(([, workout]) => workout)
          : [],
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

/** Fetches scheduled entries across an arbitrary date span in API-sized chunks. */
async function fetchEntriesRange(
  clientId: string,
  from: string,
  to: string,
): Promise<Load<ScheduledEntry[]>> {
  if (from > to) return { kind: "ready", value: [] };
  const chunks: { from: string; to: string }[] = [];
  let cursor = from;
  while (cursor <= to) {
    const maxEnd = addDays(cursor, SCHEDULE_RANGE_MAX_DAYS - 1);
    const chunkEnd = maxEnd < to ? maxEnd : to;
    chunks.push({ from: cursor, to: chunkEnd });
    cursor = addDays(chunkEnd, 1);
  }
  const results = await Promise.all(
    chunks.map((chunk) => fetchEntries(clientId, chunk.from, chunk.to)),
  );
  const combined = new Map<string, ScheduledEntry>();
  for (const res of results) {
    if (res.kind !== "ready") return { kind: "failed" };
    for (const entry of res.value) combined.set(entry.id, entry);
  }
  return { kind: "ready", value: [...combined.values()] };
}

/** True once the client has started or finished the scheduled workout (locked on its date). */
function isEntryLocked(entry: ScheduledEntry): boolean {
  return entry.startedDate != null || entry.doneDate != null;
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
  const [view, setView] = useState<CalendarView>("month");
  // The chosen day, and the month the calendar shows (its first day).
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(() => firstOfMonth(today));
  // The dates loaded: the month's whole weeks, or the chosen day's week.
  const windowStart = view === "month" ? weekOf(month).start : weekOf(selected).start;
  const windowEnd =
    view === "month" ? addDays(weekOf(lastOfMonth(month)).start, 6) : addDays(windowStart, 6);
  const [entriesResult, setEntriesResult] = useState<{
    key: string;
    load: Load<ScheduledEntry[]>;
  } | null>(null);
  const key = `${clientId}:${windowStart}:${windowEnd}`;
  const entriesLoad: Load<ScheduledEntry[]> =
    entriesResult?.key === key ? entriesResult.load : { kind: "loading" };
  const [calendar, setCalendar] = useState<Load<CalendarInfo>>({ kind: "loading" });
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
    setEntriesResult({ key: `${clientId}:${windowStart}:${windowEnd}`, load: entries });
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
    await changed();
    // Its session stays until the calendar next changes, so the same id and day put it back.
    if (entry.dayId === null) {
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

  const entries = entriesLoad.kind === "ready" ? entriesLoad.value : [];
  const byDate = new Map<string, ScheduledEntry[]>();
  for (const entry of entries) {
    byDate.set(entry.localDate, [...(byDate.get(entry.localDate) ?? []), entry]);
  }
  const current = calendar.kind === "ready" ? calendar.value : null;
  /** Each date is its own session, edited on its own page (PRD §8.3). */
  const editHref = (entry: ScheduledEntry) => `/coach/clients/${clientId}/plan/session/${entry.id}`;
  const week = Array.from({ length: 7 }, (_d, d) => addDays(weekOf(selected).start, d));
  const onToday = selected === today && (view === "week" || month === firstOfMonth(today));

  /** Chooses a day, and shows its month. */
  function pickDay(date: string) {
    setSelected(date);
    setMonth(firstOfMonth(date));
  }

  const dayPanel = (
    <DayPanel
      date={selected}
      today={today}
      entries={byDate.get(selected) ?? []}
      load={entriesLoad}
      onRetry={() => setEntriesResult(null)}
      onOpen={setEditing}
      onAdd={() => setAddingOn(selected)}
      shortDate={shortDate}
    />
  );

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

      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          aria-label={t("viewLabel")}
          variant="outline"
          value={[view]}
          onValueChange={(next) => {
            const picked = next[0] as CalendarView | undefined;
            if (picked) setView(picked);
            if (picked === "month") setMonth(firstOfMonth(selected));
          }}
        >
          <ToggleGroupItem value="month" className="h-11 px-4 text-sm lg:h-9">
            {t("viewMonth")}
          </ToggleGroupItem>
          <ToggleGroupItem value="week" className="h-11 px-4 text-sm lg:h-9">
            {t("viewWeek")}
          </ToggleGroupItem>
        </ToggleGroup>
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

      {view === "week" && entriesLoad.kind === "failed" ? (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => setEntriesResult(null)}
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
          <div className="xl:sticky xl:top-4 xl:w-80 xl:shrink-0">{dayPanel}</div>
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
                        <EntryChip key={entry.id} entry={entry} today={today} onOpen={setEditing} />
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
                          <span className={cn(onDate.length > 0 && "md:sr-only")}>{t("add")}</span>
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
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
        clientId={clientId}
        hasCalendar={calendar.kind !== "ready" || current?.planId !== null}
        todayLocked={entries.some((e) => e.localDate === today && isEntryLocked(e))}
        library={library}
        today={today}
        self={self}
        onRetryLibrary={() => setLibrary({ kind: "loading" })}
        onClose={closePlanSheet}
        onAdd={async (body, start) => {
          const outcome = await addToCalendar(body);
          if (outcome === "added") {
            closePlanSheet();
            pickDay(start);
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
        status === "inProgress" && "border-primary/40 bg-primary/10",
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
  editHref: (entry: ScheduledEntry) => string | null;
  onClose: () => void;
  onMove: (entry: ScheduledEntry, localDate: string) => Promise<boolean>;
  onRemove: (entry: ScheduledEntry) => Promise<void>;
  shortDate: (date: string) => string;
}) {
  const t = useTranslations("Schedule");
  return (
    <Sheet open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        closeLabel={t("close")}
        className={cn(
          FOOD_SHEET_CLASS,
          "gap-0 overflow-hidden rounded-t-3xl p-0 md:rounded-2xl md:pb-0",
        )}
      >
        {entry && (
          <EntryBody
            key={entry.id}
            entry={entry}
            today={today}
            editHref={entry.dayId ? editHref(entry) : null}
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
  onMove,
  onRemove,
  shortDate,
}: {
  entry: ScheduledEntry;
  today: string;
  editHref: string | null;
  onMove: (entry: ScheduledEntry, localDate: string) => Promise<boolean>;
  onRemove: (entry: ScheduledEntry) => Promise<void>;
  shortDate: (date: string) => string;
}) {
  const t = useTranslations("Schedule");
  const [date, setDate] = useState(entry.localDate);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const status = entryStatus(entry, today);
  const done = status === "done";
  const inProgress = status === "inProgress";
  const locked = done || inProgress;
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today;
  const canMove = validDate && date !== entry.localDate && state !== "saving";

  const tomorrow = addDays(today, 1);
  const nextWeek = addDays(entry.localDate >= today ? entry.localDate : today, 7);
  const quickDates = [
    entry.localDate !== today ? { label: t("goToday"), value: today } : null,
    entry.localDate !== tomorrow ? { label: t("moveTomorrow"), value: tomorrow } : null,
    { label: t("moveNextWeek"), value: nextWeek },
  ].filter((item): item is { label: string; value: string } => item !== null);

  return (
    <>
      {/* Subtle drag-handle visual cue on phone */}
      <div aria-hidden="true" className="flex justify-center pt-2.5 md:hidden">
        <span className="bg-muted-foreground/30 h-1 w-10 rounded-full" />
      </div>

      <SheetHeader className="flex-row items-center gap-3.5 px-5 pt-4 pr-14 pb-4 md:pt-5">
        <div
          aria-hidden="true"
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-2xl border",
            done
              ? "bg-surface border-success/50 text-success"
              : "bg-surface-raised border-primary/30 text-primary",
          )}
        >
          {done ? (
            <Check className="size-5" strokeWidth={2.5} />
          ) : inProgress ? (
            <Play className="size-5" />
          ) : (
            <Dumbbell className="size-5" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
          <SheetTitle className="truncate text-xl font-bold tracking-tight">
            {entry.title}
          </SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-2 text-sm">
            <span>{shortDate(entry.localDate)}</span>
            <StatusLabel status={status} />
          </SheetDescription>
        </div>
      </SheetHeader>

      <ScrollShadow
        className={cn(
          "flex min-h-0 flex-1 flex-col gap-4 px-5",
          locked ? "pb-[max(1.25rem,env(safe-area-inset-bottom))] md:pb-5" : "pb-5",
        )}
      >
        {done ? (
          <div className="bg-surface border-success/40 flex items-center gap-3 rounded-2xl border p-4">
            <span
              aria-hidden="true"
              className="bg-surface border-success/50 text-success flex size-8 shrink-0 items-center justify-center rounded-full border"
            >
              <Check className="size-4" strokeWidth={2.75} />
            </span>
            <p className="text-sm font-medium">
              {t("doneOn", { date: shortDate(entry.doneDate!) })}
            </p>
          </div>
        ) : inProgress ? (
          <div className="bg-surface border-primary/40 flex items-start gap-3 rounded-2xl border p-4">
            <span
              aria-hidden="true"
              className="bg-surface border-primary/50 text-primary flex size-8 shrink-0 items-center justify-center rounded-full border"
            >
              <Play className="size-4" />
            </span>
            <div className="flex flex-col gap-1">
              <p className="text-sm font-semibold">
                {t("inProgressOn", { date: shortDate(entry.startedDate ?? entry.localDate) })}
              </p>
              <p className="text-muted-foreground text-sm">{t("inProgressLocked")}</p>
            </div>
          </div>
        ) : (
          <>
            {editHref && (
              <Link
                href={editHref}
                className={cn(
                  buttonVariants({ variant: "default" }),
                  "h-13 w-full shrink-0 justify-between rounded-2xl px-4 text-base font-semibold md:h-12",
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Pencil className="size-4 shrink-0" aria-hidden="true" />
                  {t("editExercises")}
                </span>
                <ChevronRight className="size-5 shrink-0 opacity-80" aria-hidden="true" />
              </Link>
            )}

            <form
              className="bg-surface flex flex-col gap-3 rounded-2xl border p-3.5"
              onSubmit={(event) => {
                event.preventDefault();
                if (!canMove) return;
                setState("saving");
                void onMove(entry, date).then((ok) => setState(ok ? "idle" : "failed"));
              }}
            >
              <DatePickerField
                id="move-date"
                label={t("moveLabel")}
                value={date}
                min={today}
                onChange={setDate}
                action={
                  <Button
                    type="submit"
                    variant={canMove ? "default" : "secondary"}
                    className="h-11 shrink-0 rounded-xl px-4 font-semibold lg:h-10"
                    focusableWhenDisabled
                    disabled={!canMove}
                  >
                    {state === "saving" ? t("moving") : t("move")}
                  </Button>
                }
              />

              <div className="flex flex-wrap gap-2">
                {quickDates.map((preset) => {
                  const selected = date === preset.value;
                  return (
                    <Button
                      key={preset.value}
                      type="button"
                      variant={selected ? "default" : "outline"}
                      aria-pressed={selected}
                      className="h-11 rounded-full px-3.5 text-sm font-medium lg:h-9"
                      onClick={() => setDate(preset.value)}
                    >
                      {preset.label}
                    </Button>
                  );
                })}
              </div>

              {state === "failed" && <ErrorNotice>{t("moveFailed")}</ErrorNotice>}
            </form>
          </>
        )}
      </ScrollShadow>

      {/* A started or done workout stays on the calendar: it can't be removed. */}
      {!locked && (
        <div className="border-t px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-3">
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive h-12 w-full gap-2 rounded-xl font-medium md:h-10"
            onClick={() => void onRemove(entry)}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            {t("remove")}
          </Button>
        </div>
      )}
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

/** A whole plan spread over the calendar: a start date, training days and how many times it
 *  repeats. It lasts as long as its sessions take. */
function AddPlanSheet({
  open,
  clientId,
  hasCalendar,
  todayLocked,
  library,
  today,
  self,
  onRetryLibrary,
  onClose,
  onAdd,
}: {
  open: { planId: string | null } | null;
  clientId: string;
  hasCalendar: boolean;
  todayLocked: boolean;
  library: Load<LibraryPlan[]>;
  today: string;
  self: boolean;
  onRetryLibrary: () => void;
  onClose: () => void;
  onAdd: (
    body: {
      entries: NewEntry[];
      replace?: { from: string; to: string };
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
            clientId={clientId}
            hasCalendar={hasCalendar}
            todayLocked={todayLocked}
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
  clientId,
  hasCalendar,
  todayLocked,
  initialPlanId,
  library,
  today,
  self,
  onRetryLibrary,
  onAdd,
}: {
  clientId: string;
  hasCalendar: boolean;
  todayLocked: boolean;
  initialPlanId: string | null;
  library: Load<LibraryPlan[]>;
  today: string;
  self: boolean;
  onRetryLibrary: () => void;
  onAdd: (
    body: { entries: NewEntry[]; replace?: { from: string; to: string }; planId: string },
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
  // Default to tomorrow when today already has a started or completed workout.
  const [start, setStart] = useState(() => (todayLocked ? addDays(today, 1) : today));
  const startTouchedRef = useRef(false);
  const [weekdays, setWeekdays] = useState<IsoWeekday[]>([]);
  const [repeats, setRepeats] = useState(REPEAT_FILL_DEFAULT);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [overlapRetry, setOverlapRetry] = useState(0);
  const [overlapResult, setOverlapResult] = useState<{
    key: string;
    load: Load<ScheduledEntry[]>;
  } | null>(null);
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

  // From today on: a past start would replace missed workouts (history) with already-missed ones.
  const validStart = /^\d{4}-\d{2}-\d{2}$/.test(start) && start >= today;
  const workouts = days?.kind === "ready" ? days.value : [];
  const workoutCount = workouts.length;
  const maxRepeats = repeatFillMax(workoutCount);
  const rounds = Math.min(repeats, maxRepeats);
  const rawFill = validStart
    ? repeatFill({ start, weekdays, repeats: rounds, days: workouts })
    : [];
  const rawEnd = rawFill.at(-1)?.localDate ?? null;
  const weekdaysKey = weekdays.join(",");
  const overlapKey =
    hasCalendar && planId !== null && rawEnd !== null
      ? `${clientId}:${start}:${weekdaysKey}:${rounds}:${workoutCount}:${overlapRetry}`
      : null;
  const overlapLoad: Load<ScheduledEntry[]> =
    overlapKey === null
      ? { kind: "ready", value: [] }
      : overlapResult?.key === overlapKey
        ? overlapResult.load
        : { kind: "loading" };

  useEffect(() => {
    if (overlapKey === null || rawEnd === null) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        const merged = new Map<string, ScheduledEntry>();
        let fetchedTo = addDays(rawEnd, 28);
        let load = await fetchEntriesRange(clientId, start, fetchedTo);
        if (!active) return;
        if (load.kind !== "ready") {
          setOverlapResult({ key: overlapKey, load });
          return;
        }
        for (const entry of load.value) merged.set(entry.id, entry);

        // If skipping locked dates pushes the plan past fetchedTo, expand the window until covered.
        const MAX_EXPANSIONS = 5;
        const placeholderDays = Array.from({ length: workoutCount });
        for (let step = 0; step < MAX_EXPANSIONS; step++) {
          const locked = new Set(
            [...merged.values()].filter(isEntryLocked).map((e) => e.localDate),
          );
          const shifted = repeatFill({
            start,
            weekdays,
            repeats: rounds,
            days: placeholderDays,
            skipDates: locked,
          });
          const shiftedEnd = shifted.at(-1)?.localDate;
          if (!shiftedEnd || shiftedEnd <= fetchedTo) break;
          const nextFrom = addDays(fetchedTo, 1);
          const nextTo = addDays(shiftedEnd, 28);
          load = await fetchEntriesRange(clientId, nextFrom, nextTo);
          if (!active) return;
          if (load.kind !== "ready") {
            setOverlapResult({ key: overlapKey, load });
            return;
          }
          for (const entry of load.value) merged.set(entry.id, entry);
          fetchedTo = nextTo;
        }

        const allEntries = [...merged.values()];
        // If opened before today's window loaded (e.g. ?add= or another month) and today is locked,
        // advance the default start to tomorrow unless the user already picked a date.
        if (
          !startTouchedRef.current &&
          start === today &&
          allEntries.some((e) => e.localDate === today && isEntryLocked(e))
        ) {
          setStart(addDays(today, 1));
          return;
        }
        setOverlapResult({ key: overlapKey, load: { kind: "ready", value: allEntries } });
      })();
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [overlapKey, clientId, start, rawEnd, today, weekdays, rounds, workoutCount]);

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

  const rangeEntries = overlapLoad.kind === "ready" ? overlapLoad.value : [];
  const lockedDates = new Set(rangeEntries.filter(isEntryLocked).map((e) => e.localDate));
  const fill = validStart
    ? repeatFill({ start, weekdays, repeats: rounds, days: workouts, skipDates: lockedDates })
    : [];
  const tooMany = fill.length > SCHEDULE_WRITE_MAX;
  const finalEnd = fill.at(-1)?.localDate ?? null;
  const entriesInRange =
    finalEnd !== null
      ? rangeEntries.filter((e) => e.localDate >= start && e.localDate <= finalEnd)
      : [];
  const unstartedCount = entriesInRange.filter((e) => !isEntryLocked(e)).length;
  const lockedCount = entriesInRange.filter(isEntryLocked).length;
  const showReplaceChoice = unstartedCount > 0 || overlapLoad.kind === "failed";

  async function submit() {
    if (planId === null || fill.length === 0 || tooMany || overlapLoad.kind === "loading") return;
    setState("saving");
    const outcome = await onAdd(
      {
        entries: fill.map(({ localDate, day }) => ({
          id: uuidv7(),
          localDate,
          dayId: day.dayId,
        })),
        ...(replaceExisting ? { replace: { from: start, to: fill.at(-1)!.localDate } } : {}),
        planId,
      },
      fill[0]!.localDate,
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
          <DatePickerField
            id="fill-start"
            label={t("startLabel")}
            value={start}
            min={today}
            onChange={(next) => {
              startTouchedRef.current = true;
              setStart(next);
            }}
          />
          <div className="flex flex-col gap-1.5">
            <span id="fill-weekdays" className="text-sm font-medium">
              {t("weekdaysLabel")}
            </span>
            <WeekdayPicker labelledBy="fill-weekdays" value={weekdays} onChange={setWeekdays} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span id="fill-repeats" className="text-sm font-medium">
              {t("repeatsLabel")}
            </span>
            <fieldset className="flex items-center gap-2" aria-labelledby="fill-repeats">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 rounded-full lg:size-9"
                aria-label={t("fewerRepeats")}
                disabled={rounds <= 1}
                onClick={() => setRepeats(Math.max(1, rounds - 1))}
              >
                <Minus className="size-4" aria-hidden="true" />
              </Button>
              <span
                className="min-w-20 text-center text-base font-semibold tabular-nums"
                aria-live="polite"
              >
                {t("repeats", { count: rounds })}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 rounded-full lg:size-9"
                aria-label={t("moreRepeats")}
                disabled={rounds >= maxRepeats}
                onClick={() => setRepeats(Math.min(maxRepeats, rounds + 1))}
              >
                <Plus className="size-4" aria-hidden="true" />
              </Button>
            </fieldset>
          </div>
          <FillPreview validStart={validStart} fill={fill} tooMany={tooMany} />
          {overlapLoad.kind === "loading" && (
            <output className="text-muted-foreground block text-sm" aria-live="polite">
              {t("overlapChecking")}
            </output>
          )}
          {(showReplaceChoice || lockedCount > 0) && (
            <div className="bg-surface-raised flex flex-col gap-2.5 rounded-xl border p-3.5 text-sm">
              {overlapLoad.kind === "failed" ? (
                <div className="flex items-start justify-between gap-2">
                  <p className="text-muted-foreground leading-relaxed">{t("overlapCheckFailed")}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9 shrink-0 px-2.5 text-sm font-medium"
                    onClick={() => setOverlapRetry((n) => n + 1)}
                  >
                    {t("overlapRetry")}
                  </Button>
                </div>
              ) : (
                unstartedCount > 0 && (
                  <p className="leading-relaxed font-medium">
                    {t("overlapUnstarted", { count: unstartedCount })}
                  </p>
                )
              )}
              {showReplaceChoice && (
                <div className="flex flex-col gap-2">
                  <ToggleGroup
                    aria-label={t("overlapModeLabel")}
                    variant="outline"
                    value={[replaceExisting ? "replace" : "keep"]}
                    onValueChange={(next) => {
                      const picked = next[0];
                      if (picked === "replace") setReplaceExisting(true);
                      else if (picked === "keep") setReplaceExisting(false);
                    }}
                    className="grid w-full grid-cols-2"
                  >
                    <ToggleGroupItem
                      value="replace"
                      className="h-11 px-3 text-sm font-medium lg:h-9"
                    >
                      {t("overlapReplace")}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="keep" className="h-11 px-3 text-sm font-medium lg:h-9">
                      {t("overlapKeep")}
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <p className="text-muted-foreground leading-relaxed">
                    {replaceExisting ? t("overlapReplaceHint") : t("overlapKeepHint")}
                  </p>
                </div>
              )}
              {lockedCount > 0 && (
                <p className="text-muted-foreground leading-relaxed">
                  {t("overlapLocked", { count: lockedCount })}
                </p>
              )}
            </div>
          )}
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
          disabled={
            fill.length === 0 || tooMany || state === "saving" || overlapLoad.kind === "loading"
          }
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
