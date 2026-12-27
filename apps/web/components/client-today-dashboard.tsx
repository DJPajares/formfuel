"use client";

import {
  addDays,
  type DaySummary,
  type DayType,
  type FoodInput,
  isMuscle,
  type LoadUnit,
  nextScheduledAfter,
  resolveDayType,
  type ScheduledEntry,
  type ScheduledStatus,
  sumMacros,
  toDisplayLoad,
  toLocalDateString,
  weekOf,
  weeklyPace,
  DEFAULT_NUTRITION_LEVEL,
  type NutritionLevel,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertTriangle, Check, Moon, Play, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { FLOATING_ACTION, FloatingAction } from "@/components/floating-action";
import { PageHeader } from "@/components/app-shell";
import {
  OverviewStates,
  startHref,
  useOpenWorkout,
  useOverview,
  useCalendarChanged,
} from "@/components/client-plan";
import { type ClientProgress, fetchClientProgress } from "@/components/client-progress-data";
import { MacroLine } from "@/components/favorite-meals";
import { LogMealSheet } from "@/components/log-meal-sheet";
import { NutritionCheckIn } from "@/components/nutrition-check-in";
import { useMoveWorkout } from "@/components/move-workout";
import { useMe } from "@/components/me-provider";
import { MuscleDiagram } from "@/components/muscle-indicator";
import { useMeStats } from "@/components/profile-stats";
import { StatusLabel } from "@/components/schedule-status";
import { LoadingState } from "@/components/states";
import {
  CardHeading,
  MeterBar,
  Ring,
  RingNumber,
  TrendLine,
  WeekColumns,
} from "@/components/summary";
import { CoachReplies } from "@/components/coach-replies";
import { SyncStatus, type SyncState, useOnline } from "@/components/sync-status";
import { Button, buttonVariants } from "@/components/ui/button";
import { type StripDay, WeekStrip } from "@/components/week-strip";
import { type Digest, fetchDigest, utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { formatEnergy, formatGrams, formatLoad } from "@/lib/format";
import { SPRING_GENTLE } from "@/lib/motion";
import { db } from "@/lib/offline/db";
import { addFoodEntry, readCache, refreshFood, writeCache } from "@/lib/offline/food";
import { flushSyncQuick } from "@/lib/offline/sync";
import { discardSession, restartSession } from "@/lib/offline/workout";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { entryStatus } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { DAY_TYPE_OVERRIDE_PREFIX } from "@/lib/sign-out";
import { MuscleZoom } from "@/components/muscle-zoom";

interface NutritionTargetDto {
  id: string;
  dayType: DayType;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

interface NutritionTargetsDayDto {
  date: string;
  hasWorkout: boolean;
  /** A calendar-mode workout is scheduled on this date (PRD §8.3, §12). */
  scheduled: boolean;
  dayType: DayType;
  training: NutritionTargetDto | null;
  rest: NutritionTargetDto | null;
  activeTarget: NutritionTargetDto | null;
  /** How much the coach asks the client to track (PRD §12.3); absent in older cached copies. */
  level?: NutritionLevel;
}

const TARGETS_CACHE_KEY = "nutrition-targets";
/** Which status speaks for a day with several workouts: what is still to do comes first. */
const DAY_STATUS_ORDER: ScheduledStatus[] = ["inProgress", "today", "missed", "upcoming", "done"];

function readDayTypeOverride(clientId: string, localDate: string): DayType | null {
  try {
    const raw = localStorage.getItem(`${DAY_TYPE_OVERRIDE_PREFIX}${clientId}:${localDate}`);
    return raw === "training" || raw === "rest" ? raw : null;
  } catch {
    return null;
  }
}

function subscribeVisibility(onChange: () => void) {
  const handle = () => {
    if (document.visibilityState === "visible") onChange();
  };
  document.addEventListener("visibilitychange", handle);
  return () => document.removeEventListener("visibilitychange", handle);
}

const getClientToday = () => toLocalDateString();
const getServerToday = () => null;

/**
 * Client home ("Today"): this week's days, today's workout with one tap to start it, then summary
 * cards for the week, today's food (offline-first quick add) and the latest best.
 */
export function ClientTodayDashboard() {
  const t = useTranslations("Today");
  const tDay = useTranslations("PlanDay");
  const tDigest = useTranslations("Digest");
  const tNutrition = useTranslations("Nutrition");
  const tLive = useTranslations("Live");
  const tUnits = useTranslations("Units");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();

  const { state: meState } = useMe();
  const clientId = meState.kind === "ready" ? meState.me.id : null;
  const displayName = meState.kind === "ready" ? meState.me.displayName : null;
  const unit: LoadUnit = meState.kind === "ready" ? meState.me.unitPreference : "kg";

  // Hydration-safe local date that also rolls over when foregrounded after midnight.
  const today = useSyncExternalStore(subscribeVisibility, getClientToday, getServerToday);
  const thisWeek = today ? weekOf(today).start : null;

  const online = useOnline();
  const pendingCount = useLiveQuery(
    async () => (clientId ? db.outbox.where({ clientId }).count() : 0),
    [clientId],
  );
  const syncState: SyncState = !online ? "offline" : (pendingCount ?? 0) > 0 ? "pending" : "synced";

  const [load, retry] = useOverview();
  const open = useOpenWorkout();

  // Today's food entries from Dexie (reactive & offline-first).
  const todayEntries = useLiveQuery(async () => {
    if (!clientId || !today) return [];
    const rows = await db.foodEntries.where({ clientId, localDate: today }).toArray();
    return rows.filter((row) => row.deletedAt === null);
  }, [clientId, today]);

  // Pull food entries logged on other devices when online (return/foreground handled below).
  useEffect(() => {
    if (!clientId || !today || !online) return;
    void refreshFood(clientId, [today]);
  }, [clientId, today, online]);

  // Unsynced finished workouts on this device so the week's ticks match the This week ring.
  const unsyncedWorkoutDates = useLiveQuery(async () => {
    if (!clientId) return [];
    const items = await db.outbox
      .where({ clientId })
      .filter((item) => item.kind === "workoutSession")
      .toArray();
    const rows = await db.workoutSessions.bulkGet(items.map((item) => item.id));
    return rows.flatMap((row) =>
      row && row.completedAt !== null && row.deletedAt === null ? [row.localDate] : [],
    );
  }, [clientId]);

  // Today's nutrition targets (network with offline cache fallback + day-type override sync).
  const [targetState, setTargetState] = useState<{
    key: string;
    data: NutritionTargetsDayDto | null;
  } | null>(null);
  const targetKey = clientId && today ? `${clientId}:${today}` : null;
  const targetsData = targetKey && targetState?.key === targetKey ? targetState.data : null;

  useEffect(() => {
    if (!clientId || !today || !targetKey) return;
    let active = true;
    const fromCache = async () => {
      const cached = await readCache<NutritionTargetsDayDto>(clientId, TARGETS_CACHE_KEY).catch(
        () => undefined,
      );
      if (!active) return;
      if (!cached) return setTargetState({ key: targetKey, data: null });
      // Saved for another day: keep the targets, but don't carry over yesterday's workout flag.
      const normalized =
        cached.date === today
          ? cached
          : { ...cached, date: today, hasWorkout: false, scheduled: false };
      setTargetState({ key: targetKey, data: normalized });
    };
    void api.clients[":clientId"].nutrition.targets
      .$get({ param: { clientId }, query: { date: today } })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) return fromCache();
        const body = (await res.json()) as NutritionTargetsDayDto;
        if (!active) return;
        void writeCache(clientId, TARGETS_CACHE_KEY, body).catch(() => undefined);
        setTargetState({ key: targetKey, data: body });
      })
      .catch(() => (active ? fromCache() : undefined));
    return () => {
      active = false;
    };
  }, [clientId, today, targetKey]);

  // Current week digest (silent enrichment for M–S workout dots & Latest PR card).
  const [digestState, setDigestState] = useState<{ key: string; digest: Digest | null } | null>(
    null,
  );
  const digestKey = clientId && thisWeek ? `${clientId}:${thisWeek}` : null;
  const digest = digestKey && digestState?.key === digestKey ? digestState.digest : null;

  const meStats = useMeStats(clientId);
  const [progressState, setProgressState] = useState<{
    key: string;
    progress: ClientProgress | null;
  } | null>(null);
  const progressKey = clientId && today ? `${clientId}:${today}` : null;
  const progress =
    progressKey && progressState?.key === progressKey ? progressState.progress : null;

  useEffect(() => {
    if (!clientId || !thisWeek || !digestKey) return;
    let active = true;
    void fetchDigest(clientId, thisWeek).then((next) => {
      if (active) setDigestState({ key: digestKey, digest: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, thisWeek, digestKey]);

  useEffect(() => {
    if (!clientId || !today || !progressKey) return;
    let active = true;
    void fetchClientProgress(clientId, today).then((next) => {
      if (active) setProgressState({ key: progressKey, progress: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, today, progressKey]);

  const activeTargetKeyRef = useRef(targetKey);
  const activeDigestKeyRef = useRef(digestKey);
  const activeProgressKeyRef = useRef(progressKey);
  useEffect(() => {
    activeTargetKeyRef.current = targetKey;
    activeDigestKeyRef.current = digestKey;
    activeProgressKeyRef.current = progressKey;
  }, [targetKey, digestKey, progressKey]);

  // Silently refresh digest, progress, nutrition targets, and food entries when returning or foregrounding.
  useRevalidateOnReturn(() => {
    if (!clientId) return;
    if (thisWeek && digestKey) {
      const reqDigestKey = digestKey;
      void fetchDigest(clientId, thisWeek).then((next) => {
        if (activeDigestKeyRef.current === reqDigestKey && next) {
          setDigestState({ key: reqDigestKey, digest: next });
        }
      });
    }
    if (today && progressKey) {
      const reqProgressKey = progressKey;
      void fetchClientProgress(clientId, today).then((next) => {
        if (activeProgressKeyRef.current === reqProgressKey && next) {
          setProgressState({ key: reqProgressKey, progress: next });
        }
      });
    }
    refreshTargets();
    if (today && online) void refreshFood(clientId, [today]);
  }, Boolean(clientId));

  /** Whether today is a training day, and so its targets, follows the calendar (PRD §12). */
  function refreshTargets() {
    if (clientId && today && targetKey) {
      const reqTargetKey = targetKey;
      void api.clients[":clientId"].nutrition.targets
        .$get({ param: { clientId }, query: { date: today } })
        .then(async (res) => {
          if (!res.ok || activeTargetKeyRef.current !== reqTargetKey) return;
          const body = (await res.json()) as NutritionTargetsDayDto;
          if (activeTargetKeyRef.current !== reqTargetKey) return;
          void writeCache(clientId, TARGETS_CACHE_KEY, body).catch(() => undefined);
          setTargetState({ key: reqTargetKey, data: body });
        })
        .catch(() => undefined);
    }
  }
  useCalendarChanged(refreshTargets);
  const mover = useMoveWorkout({ clientId, today });

  const router = useRouter();
  // A day picked on the strip, kept only for this visit and only until the date changes: coming back
  // to Today always opens on today (Next hides a page you leave and keeps its state).
  const [pick, setPick] = useState<{ date: string; madeOn: string } | null>(null);
  useLayoutEffect(() => () => setPick(null), []);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [resumeAction, setResumeAction] = useState<"restart" | "cancel" | null>(null);
  const [resumeBusy, setResumeBusy] = useState(false);

  const firstName = displayName?.trim().split(/\s+/)[0] || null;
  const header = (
    <PageHeader
      title={firstName ? t("greeting", { name: firstName }) : t("greetingFallback")}
      actions={syncState === "pending" && <SyncStatus state={syncState} />}
    />
  );
  const withHeader = (content: ReactNode) => (
    <div className="flex w-full flex-col gap-4">
      {header}
      {content}
    </div>
  );
  if (!today) return withHeader(<LoadingState rows={3} />);

  const states = withHeader(<OverviewStates load={load} retry={retry} namespace="Today" />);
  if (load.kind !== "ready" || !load.assignment) return states;
  // Calendar mode (PRD §8.3) has no Next up on a rest day; rotation has one once it has days.
  const calendar = load.assignment.calendar !== null;
  if (!calendar && !load.assignment.nextUp) return states;

  const overview = load.assignment;
  const { nextUp, nextUpScheduledId, dayCount, week, planTitle } = overview;
  const resume = open?.planDayId ? { ...open, planDayId: open.planDayId } : null;
  const targetMet = week.target !== null && week.completed >= week.target;
  const nextScheduled = calendar && !nextUp ? nextScheduledAfter(overview, today) : null;
  // Calendar mode with nothing left today: done if something was scheduled, else a rest day.
  const doneToday =
    calendar &&
    !nextUp &&
    (overview.calendar?.entries ?? []).some((e) => e.localDate === today && e.doneDate !== null);

  // Resolve today's active nutrition target honoring any day-type override set on /nutrition.
  const override = clientId ? readDayTypeOverride(clientId, today) : null;
  const activeTarget = targetsData
    ? (() => {
        const sessionDates = [
          ...(targetsData.hasWorkout ? [today] : []),
          ...(unsyncedWorkoutDates ?? []),
        ];
        const { dayType } = resolveDayType({
          localDate: today,
          sessionDates,
          // Offline on a new day the cached targets can't tell; the cached schedule can.
          scheduledDates:
            targetsData.scheduled === true ||
            (overview.calendar?.entries ?? []).some((e) => e.localDate === today)
              ? [today]
              : [],
          override,
        });
        return dayType === "training" ? targetsData.training : targetsData.rest;
      })()
    : null;

  const level = targetsData?.level ?? DEFAULT_NUTRITION_LEVEL;
  // Compute today's fuel totals using shared macro summation rule.
  const entries = todayEntries ?? [];
  const totals = sumMacros(entries);
  const overTarget = activeTarget !== null && totals.kcal > activeTarget.kcal;

  // Rotation pace (PRD §8.5): worked out on this device, so it stays right offline.
  const pace = calendar
    ? null
    : weeklyPace({ today, target: week.target, completed: week.completed });
  // Completed workout dates from digest + unsynced local completions for honest M–S dots.
  const completedDates = new Set([
    ...(digest?.workouts ?? []).filter((w) => w.completed).map((w) => w.localDate),
    ...(unsyncedWorkoutDates ?? []),
  ]);
  const currentWeek = weekOf(today);
  const weekEntries = (overview.calendar?.entries ?? []).filter(
    (e) => e.localDate >= currentWeek.start && e.localDate <= currentWeek.end,
  );
  const stripDays: StripDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(currentWeek.start, i);
    const statuses = weekEntries
      .filter((e) => e.localDate === date)
      .map((entry) => ({ title: entry.title, status: entryStatus(entry, today) }));
    // Several on one day: what's still to do speaks for it.
    const status = calendar
      ? (DAY_STATUS_ORDER.find((s) => statuses.some((e) => e.status === s)) ?? null)
      : digest && completedDates.has(date)
        ? "done"
        : null;
    const summary = calendar
      ? statuses.length > 0
        ? format.list(statuses.map((e) => `${e.title} (${tSchedule(`status_${e.status}`)})`))
        : tSchedule("dayNothing")
      : status === "done"
        ? tSchedule("status_done")
        : null;
    const dateLabel = {
      date: format.dateTime(utcDate(date), {
        weekday: "long",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      }),
      today: date === today ? "yes" : "no",
    };
    return {
      date,
      status,
      // A rotation has no dates, and offline the done days aren't known: then only the date is said.
      label:
        summary === null
          ? tSchedule("dayLabelPlain", dateLabel)
          : tSchedule("dayLabel", { ...dateLabel, summary }),
    };
  });
  // The day the hero shows: today, or another day of this week picked on the strip.
  const picked =
    calendar && !resume && pick?.madeOn === today && weekOf(pick.date).start === currentWeek.start
      ? pick.date
      : today;
  const pickedEntries = weekEntries.filter((e) => e.localDate === picked);

  // The last 8 weeks, with this week as this device counts it (workouts not synced yet included).
  const recentWeeks = (progress?.weeks ?? []).slice(-8).map((w) =>
    w.weekStart === currentWeek.start
      ? {
          ...w,
          completed: week.completed,
          target: week.target,
          met: week.target !== null ? targetMet : week.completed > 0,
        }
      : w,
  );
  const currentStreak = progress?.streak.current ?? meStats?.client?.streak.current ?? 0;

  // Latest PR this week, falling back to the most recent PR in the last 30 days.
  const weekPr = digest?.prs.at(-1) ?? null;
  const latestPr = weekPr ?? progress?.recentPr ?? null;
  const latestPrIsThisWeek = weekPr !== null;
  const latestPrValue = latestPr
    ? latestPr.kind === "reps"
      ? latestPr.loadKg === 0
        ? tDigest("prDetailBodyweight", { reps: latestPr.reps })
        : tDigest("prDetailSet", {
            reps: latestPr.reps,
            load: formatLoad(format, latestPr.loadKg, unit),
          })
      : formatLoad(format, latestPr.value, unit)
    : null;
  const latestPrTrend = latestPr
    ? (
        progress?.exercises.find((ex) => ex.exerciseId === latestPr.exerciseId)?.points ?? []
      ).flatMap((point) => {
        const value =
          latestPr.kind === "reps"
            ? point.bestReps
            : latestPr.kind === "e1rm"
              ? point.bestE1rmKg
              : point.bestLoadKg;
        return value === null ? [] : [value];
      })
    : [];
  const latestPrDiff = latestPr ? latestPr.value - latestPr.previous : 0;
  const latestPrDelta = latestPr
    ? latestPr.kind === "reps"
      ? Math.round(latestPrDiff) > 0
        ? t("bestUpReps", { delta: Math.round(latestPrDiff) })
        : null
      : latestPrDiff > 0 && toDisplayLoad(latestPrDiff, unit) > 0
        ? t("bestUp", { delta: formatLoad(format, latestPrDiff, unit) })
        : null
    : null;

  function handleQuickAddSave(input: FoodInput) {
    if (!clientId || !today) return;
    void addFoodEntry(clientId, today, input);
    setQuickAddOpen(false);
  }

  const dayDate = (localDate: string) =>
    format.dateTime(utcDate(localDate), {
      weekday: "long",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  const summaryOf = (dayId: string | null) => overview.days.find((day) => day.dayId === dayId);

  /** One scheduled workout as the hero: done, missed, or still ahead. */
  const scheduledHero = (entry: ScheduledEntry) => {
    const status = entryStatus(entry, today);
    const day = summaryOf(entry.dayId);
    const openDays = mover.openFor(entry);
    return (
      <WorkoutHero
        title={entry.title}
        note={
          status === "done" ? (
            <StatusLabel status="done" className="text-base" />
          ) : (
            <>
              {(status !== "today" || entry.movedFrom) && (
                <StatusLabel status={status} movedFrom={entry.movedFrom} className="text-base" />
              )}
              {day && <span>{tDay("minutes", { minutes: day.estimatedMinutes })}</span>}
            </>
          )
        }
        day={day}
      >
        {status === "done" ? (
          <Link href="/profile/progress" className={heroLink("secondary")}>
            {t("seeResults")}
          </Link>
        ) : (
          entry.dayId && (
            <StartLink
              href={startHref(entry.dayId, entry.id)}
              label={
                status === "missed"
                  ? tSchedule("doLate")
                  : status === "inProgress"
                    ? tSchedule("resume")
                    : t("start")
              }
            />
          )
        )}
        {openDays && (
          <Button type="button" variant="ghost" className={QUIET_ACTION} onClick={openDays}>
            {tSchedule("moveOther")}
          </Button>
        )}
      </WorkoutHero>
    );
  };

  const restHero = (title: string, body: string, done = false) => (
    <div className="flex flex-1 flex-col justify-between gap-8">
      <div className="flex flex-col gap-3 px-1">
        {done ? (
          <Check className="text-success size-9" strokeWidth={2.5} aria-hidden="true" />
        ) : (
          <Moon className="text-muted-foreground size-9" aria-hidden="true" />
        )}
        <h2 id="today-hero-title" className={HERO_TITLE}>
          {title}
        </h2>
        <p className="text-muted-foreground max-w-prose text-base">{body}</p>
      </div>
      <Link href="/plan" className={heroLink("secondary")}>
        {tSchedule("trainAnyway")}
      </Link>
    </div>
  );

  const nextLine = nextScheduled
    ? tSchedule("restNext", {
        title: nextScheduled.title,
        date: dayDate(nextScheduled.localDate),
      })
    : tSchedule("restNothingNext");

  // The hero's own workout, so the day's others can be listed under it.
  const heroEntry =
    picked === today
      ? (pickedEntries.find((e) =>
          // No Next up while the first one left was deleted from the plan: the next startable one is.
          nextUp ? e.id === nextUpScheduledId : e.doneDate === null && e.dayId !== null,
        ) ?? null)
      : (pickedEntries.find((e) => e.doneDate === null) ?? pickedEntries[0] ?? null);
  const otherEntries = resume
    ? []
    : pickedEntries.filter(
        (e) =>
          e.id !== heroEntry?.id && (picked !== today || nextUp !== null || heroEntry !== null),
      );

  let hero: ReactNode;
  if (resume) {
    hero = (
      <div className="flex flex-1 flex-col justify-between gap-6">
        <div className="flex flex-col gap-2 px-1">
          <span className="text-warning inline-flex items-center gap-2 text-base font-medium">
            <span
              className="bg-warning size-2 rounded-full motion-safe:animate-pulse"
              aria-hidden="true"
            />
            {t("inProgressBadge")}
          </span>
          <h2 id="today-hero-title" className={HERO_TITLE}>
            {resume.planDayTitle ?? tLive("untitled")}
          </h2>
          <p className="text-muted-foreground text-base">{t("planName", { title: planTitle })}</p>
        </div>
        {resumeAction ? (
          <div className="bg-surface-raised flex flex-col gap-3 rounded-2xl p-3.5">
            <p className="text-sm leading-relaxed font-medium" aria-live="polite">
              {resumeAction === "restart"
                ? tLive("restartConfirmToday")
                : tLive("cancelConfirmToday")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="bg-surface border-transparent h-12 rounded-full px-4"
                disabled={resumeBusy}
                onClick={() => setResumeAction(null)}
              >
                {tLive("keepGoing")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="h-12 rounded-full px-4"
                disabled={resumeBusy}
                onClick={async () => {
                  setResumeBusy(true);
                  try {
                    if (resumeAction === "restart") {
                      const restartedId = await restartSession(resume, toLocalDateString());
                      setResumeAction(null);
                      if (restartedId !== null) router.push(startHref(resume.planDayId));
                    } else {
                      await discardSession(resume);
                      if (resume.scheduledWorkoutId && (await flushSyncQuick())) {
                        retry();
                      }
                      setResumeAction(null);
                      toast(tLive("workoutCancelled"));
                    }
                  } finally {
                    setResumeBusy(false);
                  }
                }}
              >
                {resumeAction === "restart" ? tLive("restartWorkout") : tLive("cancelWorkout")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <StartLink
              href={startHref(resume.planDayId)}
              label={tLive("resume")}
              className={buttonVariants({
                size: "lg",
                className:
                  "focus-visible:ring-offset-surface h-12 w-full gap-2 rounded-full text-base font-semibold focus-visible:ring-offset-2 motion-safe:active:scale-[0.99] sm:w-auto sm:px-6",
              })}
            />
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <Button
                type="button"
                variant="secondary"
                className="h-12 gap-1.5 rounded-full px-4 text-sm font-semibold"
                onClick={() => setResumeAction("restart")}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                {tLive("restart")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive h-12 gap-1.5 rounded-full px-4 text-sm font-semibold"
                onClick={() => setResumeAction("cancel")}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {tLive("cancel")}
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  } else if (heroEntry) {
    hero = scheduledHero(heroEntry);
  } else if (picked !== today) {
    hero = restHero(
      tSchedule("restBadge"),
      tSchedule(picked < today ? "dayNothingPast" : "dayRest"),
    );
  } else if (!calendar && nextUp && targetMet && week.target !== null) {
    hero = (
      <div className="flex flex-1 flex-col justify-between gap-8">
        <div className="flex flex-col gap-3 px-1">
          <Sparkles className="text-success size-9" aria-hidden="true" />
          <h2 id="today-hero-title" className={HERO_TITLE}>
            {t("targetHitHeadline")}
          </h2>
          <p className="text-muted-foreground max-w-prose text-base">
            {t("targetHitBody", { target: week.target })}
          </p>
        </div>
        <Link href={startHref(nextUp.dayId)} className={heroLink("secondary")}>
          <Play className="size-5" aria-hidden="true" />
          <span className="truncate">{t("startNextRotation", { title: nextUp.title })}</span>
        </Link>
      </div>
    );
  } else if (!nextUp) {
    hero = doneToday
      ? restHero(tSchedule("doneToday"), nextLine, true)
      : restHero(tSchedule("restBadge"), nextLine);
  } else {
    hero = (
      <WorkoutHero
        title={nextUp.title}
        note={
          <span>
            {calendar
              ? tDay("minutes", { minutes: nextUp.estimatedMinutes })
              : t("rotationNote", {
                  minutes: nextUp.estimatedMinutes,
                  position: nextUp.position + 1,
                  count: dayCount,
                })}
          </span>
        }
        day={nextUp}
      >
        <StartLink href={startHref(nextUp.dayId, nextUpScheduledId)} label={t("start")} />
        {!calendar && (
          <Link href="/plan" className={QUIET_ACTION}>
            {t("pickAnother")}
          </Link>
        )}
      </WorkoutHero>
    );
  }

  const strip = (
    <WeekStrip
      days={stripDays}
      selected={picked}
      label={t("thisWeekHeading")}
      today={today}
      onSelect={calendar && !resume ? (date) => setPick({ date, madeOn: today }) : undefined}
    />
  );
  const kcalLeft = activeTarget ? activeTarget.kcal - totals.kcal : null;
  const macroRows = (
    level === "full"
      ? ([
          ["protein", "proteinG"],
          ["carbs", "carbsG"],
          ["fat", "fatG"],
        ] as const)
      : ([["protein", "proteinG"]] as const)
  ).map(([key, field]) => {
    const target = activeTarget?.[field] ?? null;
    return (
      <MeterBar
        key={key}
        label={tNutrition(key)}
        note={
          target !== null
            ? tNutrition("eatenOfTarget", {
                eaten: format.number(totals[field], { maximumFractionDigits: 0 }),
                target: formatGrams(format, target),
              })
            : formatGrams(format, totals[field])
        }
        value={target ? totals[field] / target : 0}
        tone="success"
      />
    );
  });

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_GENTLE}
      className="flex w-full flex-col gap-3 md:gap-5"
    >
      {header}
      <CoachReplies />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_auto_auto_1fr]">
        {/* Bare on a phone; a card in the desktop's side column. */}
        <div className="lg:summary-card md:col-span-2 lg:col-span-1 lg:col-start-2">{strip}</div>

        <section
          aria-labelledby="today-hero-title"
          className="summary-card flex flex-col gap-3 p-4 md:col-span-2 md:p-6 lg:col-span-1 lg:col-start-1 lg:row-span-4 lg:row-start-1 lg:self-start lg:p-8 xl:self-stretch"
        >
          {hero}
          {otherEntries.length > 0 && (
            <ul className="flex flex-col gap-2">
              {otherEntries.map((entry) => {
                const status = entryStatus(entry, today);
                return (
                  <li
                    key={entry.id}
                    className="bg-surface-raised flex min-h-14 items-center gap-3 rounded-2xl py-2 pr-2 pl-4"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-semibold">{entry.title}</span>
                      <StatusLabel status={status} />
                    </span>
                    {status !== "done" && entry.dayId && (
                      <Link
                        href={startHref(entry.dayId, entry.id)}
                        aria-label={tSchedule(
                          status === "missed"
                            ? "doLateLabel"
                            : status === "inProgress"
                              ? "resumeLabelFor"
                              : "startLabelFor",
                          {
                            title: entry.title,
                          },
                        )}
                        className={buttonVariants({ className: "h-11 rounded-full px-4" })}
                      >
                        {tSchedule(
                          status === "missed"
                            ? "doLate"
                            : status === "inProgress"
                              ? "resume"
                              : "start",
                        )}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* This week: done of target, and the weeks before it */}
        <Link
          href="/profile/progress"
          className="summary-card focus-visible:ring-ring flex flex-col gap-3.5 outline-none focus-visible:ring-3 lg:col-start-2"
        >
          <CardHeading
            title={t("thisWeekHeading")}
            note={currentStreak > 0 ? t("streak", { weeks: currentStreak }) : undefined}
            opens
          />
          <div className="flex items-center gap-5">
            <Ring
              value={week.target ? week.completed / week.target : week.completed > 0 ? 1 : 0}
              tone={targetMet ? "success" : "primary"}
            >
              <RingNumber
                value={format.number(week.completed)}
                label={
                  week.target !== null ? t("ofTarget", { target: week.target }) : t("doneLabel")
                }
              />
            </Ring>
            {recentWeeks.length > 0 ? (
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <WeekColumns
                  weeks={recentWeeks}
                  label={t("weeksChartLabel", {
                    counts: format.list(recentWeeks.map((w) => format.number(w.completed))),
                  })}
                  className="h-21"
                />
                <span className="text-muted-foreground text-sm">
                  {t("weeksCaption", { count: recentWeeks.length })}
                </span>
              </div>
            ) : (
              <p className="text-base font-medium">
                {week.target === null
                  ? t("sessionsDoneNoTarget", { count: week.completed })
                  : targetMet
                    ? t("targetHitShort")
                    : t("sessionsLeft", { count: week.target - week.completed })}
              </p>
            )}
          </div>
          {pace && pace.left > 0 && pace.left >= pace.daysLeft && (
            <p
              className={cn(
                "flex items-start gap-1.5 text-sm leading-snug",
                pace.behind ? "text-warning" : "text-muted-foreground",
              )}
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {pace.behind
                ? t("paceBehind", { left: pace.left, days: pace.daysLeft })
                : t("paceTight", { days: pace.daysLeft })}
            </p>
          )}
        </Link>

        {/* Food today, or the day's check-in at that level */}
        {level === "check_in" && clientId ? (
          <div className="lg:col-start-2">
            <NutritionCheckIn clientId={clientId} localDate={today} />
          </div>
        ) : (
          <section
            aria-labelledby="today-food-title"
            className="summary-card flex flex-col gap-3 lg:col-start-2"
          >
            <div className="-mt-1 -mr-1 flex items-center justify-between gap-2">
              <h2 id="today-food-title" className="text-lg font-semibold tracking-tight">
                <Link
                  href="/nutrition"
                  className="focus-visible:ring-ring inline-flex min-h-11 items-center rounded-lg outline-none focus-visible:ring-3"
                >
                  {t("foodHeading")}
                </Link>
              </h2>
              <Button
                type="button"
                variant="secondary"
                className="h-12 gap-1.5 rounded-full pr-4.5 pl-3.5 text-base font-semibold lg:h-11"
                aria-label={t("quickAdd")}
                onClick={() => setQuickAddOpen(true)}
              >
                <Plus className="size-4.5" aria-hidden="true" />
                {t("logShort")}
              </Button>
            </div>
            {level === "portions" ? (
              entries.length > 0 ? (
                <MacroLine macros={totals} level="portions" />
              ) : (
                <p className="text-muted-foreground text-sm">{t("fuelEmpty")}</p>
              )
            ) : (
              <div className="flex items-center gap-5">
                <Ring
                  value={activeTarget ? totals.kcal / activeTarget.kcal : 0}
                  tone={overTarget ? "warning" : "success"}
                >
                  <RingNumber
                    value={format.number(Math.abs(kcalLeft ?? totals.kcal), {
                      maximumFractionDigits: 0,
                    })}
                    label={
                      kcalLeft === null ? t("kcalEaten") : t(kcalLeft < 0 ? "kcalOver" : "kcalLeft")
                    }
                  />
                </Ring>
                <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                  {macroRows}
                  {activeTarget && (
                    <p className="text-muted-foreground text-sm tabular-nums">
                      {tNutrition("eatenOfTarget", {
                        eaten: format.number(totals.kcal, { maximumFractionDigits: 0 }),
                        target: formatEnergy(tUnits, activeTarget.kcal),
                      })}
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* The latest best, this week or in the last 30 days */}
        {latestPr && latestPrValue && (
          <Link
            href="/profile/progress#prs"
            className="summary-card focus-visible:ring-ring flex items-center gap-5 self-start outline-none focus-visible:ring-3 md:col-span-2 lg:col-span-1 lg:col-start-2"
          >
            <span className="flex min-w-0 flex-[1.3] flex-col gap-0.5">
              <span className="text-muted-foreground text-sm">
                {t(latestPrIsThisWeek ? "newBest" : "recentBest", {
                  exercise: latestPr.exerciseName,
                })}
              </span>
              <span className="text-3xl leading-tight font-bold tracking-tight tabular-nums">
                {latestPrValue}
              </span>
              {latestPrDelta && (
                <span className="text-success text-sm font-medium tabular-nums">
                  {latestPrDelta}
                </span>
              )}
            </span>
            {latestPrTrend.length >= 2 && (
              <span className="min-w-0 flex-1">
                <TrendLine values={latestPrTrend.slice(-8)} />
              </span>
            )}
          </Link>
        )}
      </div>

      {/* Offline-first Quick Add Food Sheet */}
      <LogMealSheet
        open={quickAddOpen}
        level={level}
        onOpenChange={setQuickAddOpen}
        onLog={handleQuickAddSave}
      />
      {mover.sheet}
    </m.div>
  );
}

const HERO_TITLE =
  "text-[2.75rem] leading-none font-bold tracking-tighter text-balance wrap-break-word lg:text-6xl";

/** What else can be done with the hero's workout, under its button. */
const QUIET_ACTION =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring -mb-1 inline-flex min-h-11 items-center justify-center self-center rounded-full px-3 text-sm font-medium outline-none focus-visible:ring-2";

const heroLink = (variant: "default" | "secondary") =>
  buttonVariants({
    variant,
    className:
      "focus-visible:ring-offset-surface h-14 w-full gap-2 rounded-full px-6 text-lg font-semibold focus-visible:ring-offset-2 motion-safe:active:scale-[0.99] md:max-w-80 md:self-center lg:max-w-none lg:self-auto",
  });

/** The one filled action of the day. On a phone it floats over the page while it is out of view. */
function StartLink({
  href,
  label,
  className = heroLink("default"),
}: {
  href: string;
  label: string;
  className?: string;
}) {
  const [link, setLink] = useState<HTMLAnchorElement | null>(null);
  const content = (
    <>
      <Play className="size-5 fill-current" aria-hidden="true" />
      {label}
    </>
  );
  return (
    <>
      <Link ref={setLink} href={href} className={className}>
        {content}
      </Link>
      <FloatingAction anchor={link}>
        <Link href={href} className={buttonVariants({ className: FLOATING_ACTION })}>
          {content}
        </Link>
      </FloatingAction>
    </>
  );
}

/** The day's workout, big: its name, the muscles it works, and one action. */
function WorkoutHero({
  title,
  note,
  day,
  children,
}: {
  title: string;
  note: ReactNode;
  day: DaySummary | undefined;
  children: ReactNode;
}) {
  const tMuscles = useTranslations("Muscles");
  const format = useFormatter();
  const tags = day?.muscleTags ?? [];
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-col gap-2 px-1">
        <h2 id="today-hero-title" className={HERO_TITLE}>
          {title}
        </h2>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-base tabular-nums">
          {note}
        </div>
      </div>
      {day && tags.length > 0 && (
        <MuscleZoom
          name={title}
          primary={tags}
          badge="sm"
          className="mx-auto w-[min(18.5rem,86%)] md:w-80 lg:my-auto lg:w-full lg:max-w-lg"
        >
          <MuscleDiagram tags={tags} texture className="size-full" />
        </MuscleZoom>
      )}
      <div className="mt-auto flex flex-col gap-1 px-1">
        {tags.length > 0 && (
          <p className="text-base font-medium">
            {format.list(tags.map((tag) => (isMuscle(tag) ? tMuscles(tag) : tag)))}
          </p>
        )}
        {day?.description && (
          <p className="text-muted-foreground line-clamp-2 text-sm whitespace-pre-line">
            {day.description}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}
