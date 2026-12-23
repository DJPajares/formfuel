"use client";

import {
  addDays,
  type DayType,
  type LoadUnit,
  nextScheduledAfter,
  resolveDayType,
  sumMacros,
  toDisplayLoad,
  toLocalDateString,
  weekOf,
  weeklyPace,
  DEFAULT_NUTRITION_LEVEL,
  type NutritionLevel,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  Flame,
  Moon,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { OverviewStates, startHref, useOpenWorkout, useOverview } from "@/components/client-plan";
import { type ClientProgress, fetchClientProgress } from "@/components/client-progress-data";
import { ClientWeekSchedule } from "@/components/client-week-schedule";
import { MacroLine } from "@/components/favorite-meals";
import { LogMealSheet } from "@/components/log-meal-sheet";
import { NutritionCheckIn } from "@/components/nutrition-check-in";
import { useMe } from "@/components/me-provider";
import { MuscleDiagram, MuscleTags } from "@/components/muscle-indicator";
import { useMeStats } from "@/components/profile-stats";
import { LoadingState } from "@/components/states";
import { SyncStatus, type SyncState, useOnline } from "@/components/sync-status";
import { Button, buttonVariants } from "@/components/ui/button";
import { type Digest, fetchDigest, utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { formatEnergy, formatGrams, formatLoad } from "@/lib/format";
import { SPRING_GENTLE, SPRING_RING } from "@/lib/motion";
import { db } from "@/lib/offline/db";
import {
  addFoodEntry,
  type FoodInput,
  readCache,
  refreshFood,
  writeCache,
} from "@/lib/offline/food";
import { flushSyncQuick } from "@/lib/offline/sync";
import { discardSession, restartSession } from "@/lib/offline/workout";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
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
const MINI_RING_RADIUS = 24;
const MINI_RING_CIRC = 2 * Math.PI * MINI_RING_RADIUS;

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
 * Client Home Dashboard ("Today"): calm, phone-first, one-thumb overview combining Today's
 * Workout hero (Training day / In progress / Target hit), Weekly Rhythm ring, Today's Fuel with
 * offline-first Quick Add, and Latest PR celebration.
 */
export function ClientTodayDashboard() {
  const t = useTranslations("Today");
  const tDay = useTranslations("PlanDay");
  const tDigest = useTranslations("Digest");
  const tLive = useTranslations("Live");
  const tUnits = useTranslations("Units");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const reducedMotion = useReducedMotion();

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

  // Unsynced finished workouts on this device so the M–S dots match the Weekly Rhythm ring.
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
    if (today && targetKey) {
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
    if (today && online) void refreshFood(clientId, [today]);
  }, Boolean(clientId));

  const router = useRouter();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [resumeAction, setResumeAction] = useState<"restart" | "cancel" | null>(null);
  const [resumeBusy, setResumeBusy] = useState(false);

  if (!today) return <LoadingState rows={3} />;

  const states = <OverviewStates load={load} retry={retry} namespace="Today" />;
  if (load.kind !== "ready" || !load.assignment || load.assignment.days.length === 0) return states;
  // Calendar mode (PRD §8.3) has no Next up on a rest day; rotation always has one.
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

  const firstName = displayName?.trim().split(/\s+/)[0] || null;
  const formattedToday = format.dateTime(utcDate(today), {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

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
  const calPct =
    activeTarget && activeTarget.kcal > 0 ? Math.round((totals.kcal / activeTarget.kcal) * 100) : 0;
  const overTarget = activeTarget !== null && totals.kcal > activeTarget.kcal;

  // Rotation pace (PRD §8.5): worked out on this device, so it stays right offline.
  const pace = calendar
    ? null
    : weeklyPace({ today, target: week.target, completed: week.completed });
  // Weekly ring progress.
  const ringTarget = week.target ?? Math.max(week.completed, 1);
  const ringPct = week.target
    ? Math.min(1, week.completed / week.target)
    : week.completed > 0
      ? 1
      : 0;
  const ringOffset = MINI_RING_CIRC * (1 - ringPct);

  // Completed workout dates from digest + unsynced local completions for honest M–S dots.
  const completedDates = new Set([
    ...(digest?.workouts ?? []).filter((w) => w.completed).map((w) => w.localDate),
    ...(unsyncedWorkoutDates ?? []),
  ]);
  const weekDays = thisWeek
    ? Array.from({ length: 7 }, (_, i) => {
        const date = addDays(thisWeek, i);
        return {
          date,
          narrow: format.dateTime(utcDate(date), { weekday: "narrow", timeZone: "UTC" }),
          done: completedDates.has(date),
        };
      })
    : [];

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
  const latestPrDiff = latestPr ? latestPr.value - latestPr.previous : 0;
  const latestPrDelta = latestPr
    ? latestPr.kind === "reps"
      ? Math.round(latestPrDiff) > 0
        ? t("latestPrDeltaReps", { delta: Math.round(latestPrDiff) })
        : null
      : latestPrDiff > 0 && toDisplayLoad(latestPrDiff, unit) > 0
        ? t("latestPrDelta", { delta: formatLoad(format, latestPrDiff, unit) })
        : null
    : null;

  function handleQuickAddSave(input: FoodInput) {
    if (!clientId || !today) return;
    void addFoodEntry(clientId, today, input);
    setQuickAddOpen(false);
  }

  const heroClass = resume
    ? "digest-hero-care border-primary/40"
    : targetMet
      ? "digest-hero-celebrate"
      : "digest-hero-steady";

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_GENTLE}
      className="flex w-full flex-col gap-4"
    >
      {/* Calm Greeting Header + Sync Status Pill */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-muted-foreground text-sm font-medium">{formattedToday}</p>
          <h1 className="truncate text-2xl font-bold tracking-tight">
            {firstName ? t("greeting", { name: firstName }) : t("greetingFallback")}
          </h1>
        </div>
        <div className="bg-surface inline-flex h-10 shrink-0 items-center rounded-full border px-3">
          <SyncStatus state={syncState} />
        </div>
      </header>

      {/* Hero Card: Today's Workout (3 dynamic states) */}
      <section
        aria-labelledby="today-hero-title"
        className={cn(
          "bg-surface relative flex flex-col gap-4 overflow-hidden rounded-2xl border p-5 md:p-6",
          heroClass,
        )}
      >
        {resume ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="bg-warning/15 text-warning inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold">
                <span
                  className="bg-warning size-2 rounded-full motion-safe:animate-pulse"
                  aria-hidden="true"
                />
                {t("inProgressBadge")}
              </span>
            </div>
            <div>
              <h2 id="today-hero-title" className="text-2xl font-bold tracking-tight">
                {resume.planDayTitle ?? tLive("untitled")}
              </h2>
              <p className="text-muted-foreground mt-1 text-base md:text-sm">
                {t("planName", { title: planTitle })}
              </p>
            </div>
            {resumeAction ? (
              <div className="bg-surface-raised flex flex-col gap-3 rounded-xl border p-3.5">
                <p className="text-sm leading-relaxed font-medium" aria-live="polite">
                  {resumeAction === "restart"
                    ? tLive("restartConfirmToday")
                    : tLive("cancelConfirmToday")}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 rounded-full px-4"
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
                <Link
                  href={startHref(resume.planDayId)}
                  className={buttonVariants({
                    size: "lg",
                    className:
                      "focus-visible:ring-offset-surface h-12 w-full gap-2 rounded-full text-base font-semibold focus-visible:ring-offset-2 motion-safe:active:scale-[0.99] sm:w-auto sm:px-6",
                  })}
                >
                  <Play className="size-5" aria-hidden="true" />
                  {tLive("resume")}
                </Link>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  <Button
                    type="button"
                    variant="outline"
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
          </>
        ) : !calendar && nextUp && targetMet && week.target !== null ? (
          <>
            <span className="bg-success/15 text-success inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold">
              <Sparkles className="size-4" aria-hidden="true" />
              {t("targetHitBadge", { done: week.completed, target: week.target })}
            </span>
            <div>
              <h2 id="today-hero-title" className="text-2xl font-bold tracking-tight">
                {t("targetHitHeadline")}
              </h2>
              <p className="text-muted-foreground mt-1 text-base leading-relaxed md:text-sm">
                {t("targetHitBody", { target: week.target })}
              </p>
            </div>
            <Link
              href={startHref(nextUp.dayId)}
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className:
                  "bg-surface-raised h-12 w-full gap-2 rounded-full text-base font-semibold motion-safe:active:scale-[0.99] md:w-auto md:self-start md:px-6",
              })}
            >
              <Play className="size-5" aria-hidden="true" />
              {t("startNextRotation", { title: nextUp.title })}
            </Link>
          </>
        ) : !nextUp ? (
          <>
            <span className="bg-surface-raised text-muted-foreground inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold">
              {doneToday ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <Moon className="size-4" aria-hidden="true" />
              )}
              {tSchedule(doneToday ? "doneTodayBadge" : "restBadge")}
            </span>
            <div>
              <h2 id="today-hero-title" className="text-2xl font-bold tracking-tight">
                {tSchedule(doneToday ? "doneToday" : "restHeadline")}
              </h2>
              <p className="text-muted-foreground mt-1 text-base leading-relaxed md:text-sm">
                {nextScheduled
                  ? tSchedule("restNext", {
                      title: nextScheduled.title,
                      date: format.dateTime(utcDate(nextScheduled.localDate), {
                        weekday: "long",
                        month: "short",
                        day: "numeric",
                        timeZone: "UTC",
                      }),
                    })
                  : tSchedule("restNothingNext")}
              </p>
            </div>
            <Link
              href="/plan"
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className:
                  "bg-surface-raised h-12 w-full gap-2 rounded-full text-base font-semibold motion-safe:active:scale-[0.99] md:w-auto md:self-start md:px-6",
              })}
            >
              <Play className="size-5" aria-hidden="true" />
              {tSchedule("trainAnyway")}
            </Link>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="bg-primary/15 text-primary inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold">
                {calendar ? (
                  <CalendarDays className="size-4" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-4" aria-hidden="true" />
                )}
                {calendar
                  ? tSchedule("scheduledToday")
                  : tDay("nextUpDay", { position: nextUp.position + 1, count: dayCount })}
              </span>
              <span className="text-muted-foreground inline-flex items-center gap-1.5 text-sm font-medium tabular-nums">
                <Clock className="size-4" aria-hidden="true" />
                {tDay("minutes", { minutes: nextUp.estimatedMinutes })}
              </span>
            </div>

            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <h2 id="today-hero-title" className="text-2xl font-bold tracking-tight md:text-3xl">
                  {nextUp.title}
                </h2>
                <MuscleTags tags={nextUp.muscleTags} />
                {nextUp.description && (
                  <p className="text-muted-foreground line-clamp-3 max-w-prose text-base whitespace-pre-line md:text-sm">
                    {nextUp.description}
                  </p>
                )}
              </div>
              <MuscleZoom
                name={nextUp.title}
                primary={nextUp.muscleTags}
                badge="sm"
                className="w-24 shrink-0 md:w-32"
              >
                <MuscleDiagram tags={nextUp.muscleTags} className="size-full" />
              </MuscleZoom>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={startHref(nextUp.dayId, nextUpScheduledId)}
                className={buttonVariants({
                  size: "lg",
                  className:
                    "focus-visible:ring-offset-surface h-12 w-full gap-2 rounded-full text-base font-semibold focus-visible:ring-offset-2 motion-safe:active:scale-[0.99] md:w-auto md:px-6",
                })}
              >
                <Play className="size-5" aria-hidden="true" />
                {t("start")}
              </Link>
              <Link
                href="/plan"
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium outline-none focus-visible:ring-2"
              >
                {t("pickAnother")}
              </Link>
            </div>
          </>
        )}
      </section>

      {calendar && <ClientWeekSchedule overview={overview} today={today} />}

      {/* Calm Bento Grid */}
      <section
        aria-label={t("dashboardSummaryLabel")}
        className="grid grid-cols-1 gap-3.5 md:grid-cols-2"
      >
        {/* Card 1: Weekly Rhythm -> /plan (visible progress announced naturally to screen readers) */}
        <Link
          href="/plan"
          className="bg-surface digest-tile focus-visible:ring-ring flex items-center justify-between gap-4 rounded-2xl border p-5 outline-none focus-visible:ring-2"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground text-sm font-semibold tracking-wider uppercase">
                  {t("thisWeekHeading")}
                </span>
                {currentStreak > 0 && (
                  <span className="bg-primary/15 text-primary inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums">
                    <Flame className="size-3.5" aria-hidden="true" />
                    <span aria-hidden="true">{t("streakPill", { weeks: currentStreak })}</span>
                    <span className="sr-only">{t("streakSr", { weeks: currentStreak })}</span>
                  </span>
                )}
              </div>
              <ArrowRight className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
            </div>
            <div className="text-base font-semibold">
              {calendar
                ? week.target === null
                  ? tSchedule("weekNothing")
                  : targetMet
                    ? tSchedule("weekAllDone")
                    : tSchedule("weekLeft", { count: Math.max(0, week.target - week.completed) })
                : week.target === null
                  ? t("sessionsDoneNoTarget", { count: week.completed })
                  : targetMet
                    ? t("targetHitShort")
                    : t("sessionsLeft", { count: Math.max(0, week.target - week.completed) })}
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
            {digest ? (
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {weekDays.map((d) => (
                  <span
                    key={d.date}
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full text-sm font-semibold",
                      d.done
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-raised text-muted-foreground",
                    )}
                  >
                    {d.narrow}
                  </span>
                ))}
              </div>
            ) : (
              week.target !== null && (
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {Array.from({ length: Math.min(week.target, 7) }, (_, i) => (
                    <span
                      key={i}
                      className={cn(
                        "h-2 flex-1 rounded-full",
                        i < week.completed
                          ? targetMet
                            ? "bg-success"
                            : "bg-primary"
                          : "bg-surface-raised",
                      )}
                    />
                  ))}
                </div>
              )
            )}
          </div>

          {/* Mini Progress Ring */}
          <div className="relative flex size-16 shrink-0 items-center justify-center">
            <svg className="size-16 -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
              <circle
                cx="30"
                cy="30"
                r={MINI_RING_RADIUS}
                fill="none"
                stroke="var(--surface-raised)"
                strokeWidth="6"
              />
              <m.circle
                cx="30"
                cy="30"
                r={MINI_RING_RADIUS}
                fill="none"
                stroke={targetMet ? "var(--success)" : "var(--primary)"}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={MINI_RING_CIRC}
                initial={reducedMotion !== false ? false : { strokeDashoffset: MINI_RING_CIRC }}
                animate={{ strokeDashoffset: ringOffset }}
                transition={reducedMotion !== false ? { duration: 0 } : SPRING_RING}
              />
            </svg>
            <span className="absolute text-sm font-bold tabular-nums">
              {week.target !== null
                ? t("ringFraction", { done: week.completed, target: ringTarget })
                : format.number(week.completed)}
            </span>
          </div>
          <span className="sr-only">{t("viewPlan")}</span>
        </Link>

        {/* Card 2: Today's Fuel + One-Tap Quick Add, or the day's check-in at that level */}
        {level === "check_in" && clientId ? (
          <NutritionCheckIn clientId={clientId} localDate={today} />
        ) : (
          <article className="bg-surface flex flex-col justify-between gap-3 rounded-2xl border p-5">
            <div className="flex items-center justify-between gap-2">
              <Link
                href="/nutrition"
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold tracking-wider uppercase outline-none focus-visible:ring-2 lg:min-h-8"
              >
                <span className="bg-success/15 text-success flex size-7 items-center justify-center rounded-lg">
                  <Flame className="size-4" aria-hidden="true" />
                </span>
                {t("fuelHeading")}
                <span className="sr-only">{t("viewNutrition")}</span>
              </Link>
              <Button
                type="button"
                variant="secondary"
                className="bg-primary/15 text-primary hover:bg-primary/20 h-12 shrink-0 gap-1 rounded-full px-3.5 text-sm font-semibold lg:h-10"
                onClick={() => setQuickAddOpen(true)}
              >
                <Plus className="size-4" aria-hidden="true" />
                {t("quickAdd")}
              </Button>
            </div>

            {level !== "portions" && (
              <div>
                <div className="flex items-baseline justify-between gap-2 tabular-nums">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="text-xl font-bold">{formatEnergy(tUnits, totals.kcal)}</span>
                    {activeTarget && (
                      <span className="text-muted-foreground text-sm font-medium">
                        {t("fuelOfTarget", { target: formatEnergy(tUnits, activeTarget.kcal) })}
                      </span>
                    )}
                  </div>
                  {activeTarget ? (
                    <span
                      className={cn(
                        "text-sm font-semibold",
                        overTarget ? "text-warning" : "text-success",
                      )}
                    >
                      {t("fuelPercent", { percent: calPct })}
                    </span>
                  ) : (
                    <span className="text-muted-foreground text-sm">{t("fuelNoTarget")}</span>
                  )}
                </div>

                {activeTarget && (
                  <div
                    className="bg-surface-raised mt-2 h-2 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-200",
                        overTarget ? "bg-warning" : "bg-success",
                      )}
                      style={{ width: `${Math.min(100, calPct)}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {entries.length > 0 && level === "portions" ? (
              <MacroLine macros={totals} level="portions" />
            ) : entries.length > 0 ? (
              <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm tabular-nums">
                <span className="bg-surface-raised text-foreground rounded-full px-2.5 py-0.5 font-medium">
                  {t("macroP", { grams: formatGrams(format, totals.proteinG) })}
                </span>
                {level === "full" && (
                  <>
                    <span className="bg-surface-raised rounded-full px-2.5 py-0.5">
                      {t("macroC", { grams: formatGrams(format, totals.carbsG) })}
                    </span>
                    <span className="bg-surface-raised rounded-full px-2.5 py-0.5">
                      {t("macroF", { grams: formatGrams(format, totals.fatG) })}
                    </span>
                  </>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">{t("fuelEmpty")}</p>
            )}
          </article>
        )}

        {/* Card 3: Latest PR Celebration (this week or last 30 days) -> /profile/progress#prs */}
        {latestPr && latestPrValue && (
          <Link
            href="/profile/progress#prs"
            className="bg-surface digest-tile focus-visible:ring-ring flex items-center justify-between gap-3 rounded-2xl border p-5 outline-none focus-visible:ring-2 md:col-span-2"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="bg-pr/15 text-pr flex size-11 shrink-0 items-center justify-center rounded-xl">
                <Trophy className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-pr text-sm font-semibold tracking-wider uppercase">
                  {latestPrIsThisWeek ? t("latestPrBadge") : t("latestPrRecentBadge")}
                </div>
                <div className="flex flex-wrap items-baseline gap-2 text-base font-semibold tabular-nums">
                  <span className="truncate">
                    {t("latestPrLine", { exercise: latestPr.exerciseName, value: latestPrValue })}
                  </span>
                  {latestPrDelta && (
                    <span className="bg-success/15 text-success rounded-full px-2 py-0.5 text-sm font-semibold">
                      {latestPrDelta}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <ArrowRight className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">{t("viewProgress")}</span>
          </Link>
        )}
      </section>

      {/* Offline-first Quick Add Food Sheet */}
      <LogMealSheet
        open={quickAddOpen}
        level={level}
        onOpenChange={setQuickAddOpen}
        onLog={handleQuickAddSave}
      />
    </m.div>
  );
}
