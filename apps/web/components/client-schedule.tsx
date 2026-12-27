"use client";

import {
  addDays,
  isScheduledLocked,
  type IsoWeekday,
  planFill,
  REPEAT_FILL_DEFAULT,
  repeatFill,
  repeatFillMax,
  SCHEDULE_RANGE_MAX_DAYS,
  SCHEDULE_WRITE_MAX,
  planTrainingWeekdays,
  toLocalDateString,
  uuidv7,
} from "@formfuel/shared";
import {
  CalendarDays,
  Check,
  ChevronRight,
  Dumbbell,
  Minus,
  Pencil,
  Play,
  Plus,
  Repeat,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { StatusLabel } from "@/components/schedule-status";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  isoDate,
  type Load,
  pickerDate,
  ScheduleCalendar,
  useCalendarNav,
} from "@/components/schedule-calendar";
import { RepeatWeeksSheet } from "@/components/repeat-weeks-sheet";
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
import { useShortDate } from "@/lib/short-date";
import { cn } from "@/lib/utils";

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
  /** On the calendar: its next date that isn't done. */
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
  /** Its last workout's date; null when nothing is on it. */
  lastDate: string | null;
}

/** How putting workouts on the calendar went. */
type AddOutcome = "added" | "full" | "failed";

async function fetchCalendar(clientId: string): Promise<Load<CalendarInfo>> {
  try {
    const date = toLocalDateString();
    const [res, listed] = await Promise.all([
      api.clients[":clientId"].assignment.$get({ param: { clientId }, query: { date } }),
      // Every workout on the calendar, on any date: the assignment holds only the next two weeks.
      api.clients[":clientId"].calendar.workouts.$get({ param: { clientId }, query: { date } }),
    ]);
    if (!res.ok || !listed.ok) return { kind: "failed" };
    const [{ assignment }, { workouts, lastDate }] = await Promise.all([res.json(), listed.json()]);
    if (!assignment)
      return {
        kind: "ready",
        value: { planId: null, rotationTitle: null, workouts: [], lastDate: null },
      };
    const calendar = assignment.scheduleMode === "calendar";
    return {
      kind: "ready",
      value: {
        planId: calendar ? assignment.planId : null,
        rotationTitle: calendar ? null : assignment.planTitle,
        workouts: calendar
          ? workouts.map(({ dayId, title, next }) => ({ dayId, title, next: next ?? undefined }))
          : [],
        lastDate,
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
      // The plan's sessions a week decide how many days it fills (3 a week: Tue, Thu, Sat).
      suggested: planTrainingWeekdays({ ...plan, dayCount: plan.days.length }),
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
  const [today] = useState(() => toLocalDateString());
  const nav = useCalendarNav(today);
  const { windowStart, windowEnd, pickDay } = nav;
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
  const searchParams = useSearchParams();
  const addParam = searchParams.get("add");
  // Opened from a client whose plan runs out: straight to repeating their last weeks.
  const repeatParam = searchParams.get("repeat") === "1";
  const router = useRouter();
  const pathname = usePathname();
  const [planSheet, setPlanSheet] = useState<{ planId: string | null } | null>(() =>
    addParam && UUID.test(addParam) ? { planId: addParam } : null,
  );
  const [repeating, setRepeating] = useState(false);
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

  const shortDate = useShortDate();

  /** Closes "Add a plan", dropping the plans list's `?add=`, so a reload doesn't reopen it. */
  function closePlanSheet() {
    setPlanSheet(null);
    if (addParam) router.replace(pathname, { scroll: false });
  }

  /** The same for "Repeat weeks" and `?repeat=`. */
  function closeRepeat() {
    setRepeating(false);
    if (repeatParam && window.location.pathname === pathname)
      window.history.replaceState(null, "", pathname);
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
  const current = calendar.kind === "ready" ? calendar.value : null;
  /** Each date is its own session, edited on its own page (PRD §8.3). */
  const editHref = (entry: ScheduledEntry) => `/coach/clients/${clientId}/plan/session/${entry.id}`;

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
        <div className="flex flex-wrap gap-2">
          {current?.lastDate && (
            <Button
              type="button"
              variant="secondary"
              className="h-12 gap-2 rounded-xl px-4 text-base font-semibold md:text-sm lg:h-9"
              onClick={() => setRepeating(true)}
            >
              <Repeat className="size-5 md:size-4" aria-hidden="true" />
              {t("repeatWeeks")}
            </Button>
          )}
          <Button
            type="button"
            className="h-12 gap-2 rounded-xl px-4 text-base font-semibold md:text-sm lg:h-9"
            onClick={() => setPlanSheet({ planId: null })}
          >
            <Plus className="size-5 md:size-4" aria-hidden="true" />
            {t("addPlan")}
          </Button>
        </div>
      </div>

      {current?.rotationTitle && (
        <p className="bg-surface-raised text-muted-foreground rounded-xl p-3 text-sm leading-relaxed">
          {t(self ? "rotationNoteSelf" : "rotationNote", { title: current.rotationTitle })}
        </p>
      )}

      <ScheduleCalendar
        nav={nav}
        entries={entriesLoad}
        hint={t("editHint")}
        emptyText={t("dayRest")}
        onRetry={() => setEntriesResult(null)}
        onOpen={setEditing}
        onAdd={setAddingOn}
      />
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
        workouts={current?.workouts ?? []}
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
      <RepeatWeeksSheet
        open={repeating || repeatParam}
        clientId={clientId}
        onClose={closeRepeat}
        onAdd={async (repeated) => {
          const outcome = await addToCalendar({ entries: repeated });
          if (outcome === "added") {
            closeRepeat();
            pickDay(repeated[0]!.localDate);
            setEntriesResult(null);
            toast(t("filled", { count: repeated.length }));
          }
          return outcome;
        }}
      />
      <AddPlanSheet
        open={planSheet}
        clientId={clientId}
        hasCalendar={calendar.kind !== "ready" || current?.planId !== null}
        todayLocked={entries.some((e) => e.localDate === today && isScheduledLocked(e))}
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
            <StatusLabel status={status} movedFrom={entry.movedFrom} />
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

/** Past this many workouts on the calendar, "Add a session" offers a filter. */
const WORKOUT_FILTER_MIN = 8;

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
  const [filter, setFilter] = useState("");
  const headingId = useId();
  const query = filter.trim().toLocaleLowerCase();
  const shownWorkouts = query
    ? workouts.filter((w) => w.title.toLocaleLowerCase().includes(query))
    : workouts;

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
            <h3 id={headingId} className="text-sm font-semibold">
              {t("onCalendarHeading")}
            </h3>
            {workouts.length > WORKOUT_FILTER_MIN && (
              <div className="relative">
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  placeholder={t("filterWorkouts")}
                  aria-label={t("filterWorkouts")}
                  className="h-11 pl-9 lg:h-9"
                />
              </div>
            )}
            {shownWorkouts.length > 0 ? (
              <ul aria-labelledby={headingId} className="flex flex-col gap-1.5">
                {shownWorkouts.map(workoutButton)}
              </ul>
            ) : (
              <output className="text-muted-foreground block text-sm">{t("noWorkoutMatch")}</output>
            )}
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
      setWeekdays(result.suggested);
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
            [...merged.values()].filter(isScheduledLocked).map((e) => e.localDate),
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
          allEntries.some((e) => e.localDate === today && isScheduledLocked(e))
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
  const {
    fill,
    upcoming: unstartedCount,
    locked: lockedCount,
  } = planFill({
    start,
    weekdays,
    repeats: rounds,
    days: validStart ? workouts : [],
    entries: rangeEntries,
  });
  const tooMany = fill.length > SCHEDULE_WRITE_MAX;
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
