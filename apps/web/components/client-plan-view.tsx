"use client";

import { formatRepRange, toLocalDateString } from "@formfuel/shared";
import { CalendarDays, Clock, ListChecks, Play, Sparkles } from "lucide-react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { OverviewStates, startHref, useOpenWorkout, useOverview } from "@/components/client-plan";
import { ClientWeekSchedule } from "@/components/client-week-schedule";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { restClock } from "@/components/live/rest-bar";
import { useMe } from "@/components/me-provider";
import { MuscleDiagram, MuscleTags } from "@/components/muscle-indicator";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { type DayLoad, loadWorkoutDay } from "@/lib/workout-day";

const MINI_RING_RADIUS = 24;
const MINI_RING_CIRC = 2 * Math.PI * MINI_RING_RADIUS;

interface PreviewTarget {
  dayId: string;
  position: number;
  title: string;
  estimatedMinutes: number;
}

/**
 * Redesigned Client Plan page (/plan): Plan Hero with Weekly Rhythm Ring, a glowing "Up Next"
 * spotlight card with a subtle breathing aura, clean rotation cards for all other days, and an
 * on-demand Exercise Preview Sheet backed by the offline workout-day cache.
 */
export function ClientPlanView() {
  const t = useTranslations("PlanPage");
  const tDay = useTranslations("PlanDay");
  const tLive = useTranslations("Live");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const reducedMotion = useReducedMotion();

  const { state: meState } = useMe();
  const clientId = meState.kind === "ready" ? meState.me.id : null;

  const [load, retry] = useOverview();
  const open = useOpenWorkout();
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const states = <OverviewStates load={load} retry={retry} namespace="PlanPage" />;
  if (load.kind !== "ready" || !load.assignment || load.assignment.days.length === 0) {
    return states;
  }

  const overview = load.assignment;
  const { days, dayCount, nextUp, nextUpScheduledId, week, planTitle } = overview;
  // Calendar mode (PRD §8.3): the spotlight is today's scheduled workout, and none on a rest day.
  const calendar = overview.calendar !== null;
  const resume = open?.planDayId ? { ...open, planDayId: open.planDayId } : null;
  const targetMet = week.target !== null && week.completed >= week.target;

  const ringTarget = week.target ?? Math.max(week.completed, 1);
  const ringPct = week.target
    ? Math.min(1, week.completed / week.target)
    : week.completed > 0
      ? 1
      : 0;
  const ringOffset = MINI_RING_CIRC * (1 - ringPct);

  const spotlight = nextUp ?? (calendar ? null : days[0]!);
  // Calendar mode: each date is its own session, so list this week's and next week's sessions
  // still to do, not every session ahead.
  const coming = overview.calendar
    ? new Map(
        overview.calendar.entries.flatMap((e) =>
          e.dayId && e.doneDate === null ? [[e.dayId, e.localDate] as const] : [],
        ),
      )
    : null;
  const dateOf = (localDate: string) => {
    const [year, month, day] = localDate.split("-").map(Number) as [number, number, number];
    return format.dateTime(new Date(year, month - 1, day), {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  };
  const otherDays = days.filter(
    (d) => d.dayId !== spotlight?.dayId && (coming === null || coming.has(d.dayId)),
  );

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 32 }}
      className="flex w-full flex-col gap-5"
    >
      {/* Resume open workout banner if a session is active on this device */}
      {resume && (
        <section className="bg-surface digest-hero-care border-primary/40 flex flex-col gap-3 rounded-2xl border p-4 md:flex-row md:items-center md:justify-between md:p-5">
          <div className="flex items-center gap-2.5">
            <span
              className="bg-warning size-2.5 shrink-0 rounded-full motion-safe:animate-pulse"
              aria-hidden="true"
            />
            <p className="text-base font-semibold md:text-sm">
              {tLive("inProgress", { title: resume.planDayTitle ?? tLive("untitled") })}
            </p>
          </div>
          <Link
            href={startHref(resume.planDayId)}
            className={buttonVariants({
              className:
                "focus-visible:ring-offset-surface h-12 w-full gap-2 rounded-full text-base font-semibold focus-visible:ring-offset-2 motion-safe:active:scale-[0.99] md:h-11 md:w-auto md:px-6 md:text-sm",
            })}
          >
            <Play className="size-4" aria-hidden="true" />
            {tLive("resume")}
          </Link>
        </section>
      )}

      {/* Plan Hero Header + Weekly Rhythm Ring */}
      <section
        className={cn(
          "bg-surface flex items-center justify-between gap-4 rounded-2xl border p-5",
          targetMet ? "digest-hero-celebrate" : "digest-hero-steady",
        )}
      >
        <div className="min-w-0 space-y-1">
          <span className="text-primary text-sm font-semibold tracking-wider uppercase">
            {t("activePlan")}
          </span>
          <h1 className="truncate text-2xl font-bold tracking-tight">{planTitle}</h1>
          <p className="text-muted-foreground text-base md:text-sm">
            {t(calendar ? "workoutsSummary" : "splitSummary", { count: dayCount })}
          </p>
        </div>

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
            <circle
              cx="30"
              cy="30"
              r={MINI_RING_RADIUS}
              fill="none"
              stroke={targetMet ? "var(--success)" : "var(--primary)"}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={MINI_RING_CIRC.toFixed(1)}
              strokeDashoffset={ringOffset.toFixed(1)}
              className="digest-ring-progress"
            />
          </svg>
          <span aria-hidden="true" className="absolute text-sm font-bold tabular-nums">
            {week.target !== null
              ? t("ringFraction", { done: week.completed, target: ringTarget })
              : format.number(week.completed)}
          </span>
          <span className="sr-only">
            {calendar
              ? week.target !== null
                ? tSchedule("weekDone", { completed: week.completed, target: week.target })
                : tSchedule("weekNothing")
              : week.target !== null
                ? tDay("week", { completed: week.completed, target: week.target })
                : tDay("weekNoTarget", { completed: week.completed })}
          </span>
        </div>
      </section>

      {calendar && <ClientWeekSchedule overview={overview} today={toLocalDateString()} />}

      {/* Spotlight: Up Next Day */}
      {spotlight && (
        <section
          aria-labelledby="plan-spotlight-title"
          className="bg-surface digest-hero-steady border-primary/40 relative flex flex-col gap-4 rounded-2xl border p-5 md:p-6"
        >
          {reducedMotion === false && (
            <m.span
              aria-hidden="true"
              className="border-primary/65 pointer-events-none absolute -inset-px rounded-2xl border"
              style={{
                boxShadow: "0 0 22px -4px color-mix(in oklch, var(--primary) 38%, transparent)",
              }}
              animate={{ opacity: [0.2, 0.9, 0.2] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            />
          )}

          <div className="relative flex flex-wrap items-center justify-between gap-2">
            <span className="bg-primary/15 text-primary inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold">
              {calendar ? (
                <CalendarDays className="size-4" aria-hidden="true" />
              ) : (
                <Sparkles className="size-4" aria-hidden="true" />
              )}
              {calendar
                ? tSchedule("scheduledToday")
                : tDay("nextUpDay", { position: spotlight.position + 1, count: dayCount })}
            </span>
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-sm font-medium tabular-nums">
              <Clock className="size-4" aria-hidden="true" />
              {tDay("minutes", { minutes: spotlight.estimatedMinutes })}
            </span>
          </div>

          <div className="relative flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <h2
                id="plan-spotlight-title"
                className="text-2xl font-bold tracking-tight md:text-3xl"
              >
                {spotlight.title}
              </h2>
              <MuscleTags tags={spotlight.muscleTags} />
              {spotlight.description && (
                <p className="text-muted-foreground max-w-prose text-base leading-relaxed md:text-sm">
                  {spotlight.description}
                </p>
              )}
            </div>
            <MuscleDiagram tags={spotlight.muscleTags} className="w-24 shrink-0 md:w-32" />
          </div>

          <div className="relative flex flex-wrap items-center gap-2.5 pt-1">
            <Link
              href={startHref(spotlight.dayId, nextUpScheduledId)}
              aria-label={t("startWorkoutLabel", { title: spotlight.title })}
              className={buttonVariants({
                size: "lg",
                className:
                  "focus-visible:ring-offset-surface h-12 flex-1 gap-2 rounded-full text-base font-semibold focus-visible:ring-offset-2 motion-safe:active:scale-[0.99] sm:flex-none sm:px-6",
              })}
            >
              <Play className="size-4" aria-hidden="true" />
              {t("startWorkout")}
            </Link>
            <Button
              type="button"
              variant="outline"
              className="bg-surface-raised h-12 gap-1.5 rounded-full px-4 text-sm font-semibold"
              aria-label={t("previewDay", { title: spotlight.title })}
              onClick={() =>
                setPreviewTarget({
                  dayId: spotlight.dayId,
                  position: spotlight.position + 1,
                  title: spotlight.title,
                  estimatedMinutes: spotlight.estimatedMinutes,
                })
              }
            >
              <ListChecks className="size-4" aria-hidden="true" />
              {t("preview")}
            </Button>
          </div>
        </section>
      )}

      {/* The other days: in rotation, or the calendar's other workouts */}
      {otherDays.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-muted-foreground text-sm font-semibold tracking-wider uppercase">
              {t(calendar ? "allWorkoutsHeading" : "allDaysHeading")}
            </h2>
            <span className="text-muted-foreground text-sm">{t("anyDay")}</span>
          </div>

          <ol className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {otherDays.map((day) => (
              <li
                key={day.dayId}
                className="bg-surface digest-tile flex flex-col justify-between gap-4 rounded-2xl border p-5"
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground text-sm font-semibold tracking-wider uppercase tabular-nums">
                      {coming?.has(day.dayId)
                        ? dateOf(coming.get(day.dayId)!)
                        : t("dayOf", { position: day.position + 1, count: dayCount })}
                    </span>
                    <span className="text-muted-foreground inline-flex items-center gap-1 text-sm tabular-nums">
                      <Clock className="size-3.5" aria-hidden="true" />
                      {tDay("minutes", { minutes: day.estimatedMinutes })}
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-lg font-semibold tracking-tight">{day.title}</h3>
                      {day.description && (
                        <p className="text-muted-foreground line-clamp-2 text-base md:text-sm">
                          {day.description}
                        </p>
                      )}
                    </div>
                    <MuscleDiagram tags={day.muscleTags} className="w-20 shrink-0" />
                  </div>

                  <MuscleTags tags={day.muscleTags} />
                </div>

                <div className="flex items-center gap-2 border-t pt-3">
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-11 flex-1 gap-1.5 rounded-full text-sm font-semibold"
                    aria-label={t("previewDay", { title: day.title })}
                    onClick={() =>
                      setPreviewTarget({
                        dayId: day.dayId,
                        position: day.position + 1,
                        title: day.title,
                        estimatedMinutes: day.estimatedMinutes,
                      })
                    }
                  >
                    <ListChecks className="size-4" aria-hidden="true" />
                    {t("preview")}
                  </Button>
                  <Link
                    href={startHref(day.dayId)}
                    aria-label={t("startDay", { title: day.title })}
                    className={buttonVariants({
                      variant: "outline",
                      className:
                        "bg-primary/15 text-primary border-primary/30 hover:bg-primary/20 h-11 gap-1.5 rounded-full px-4 text-sm font-semibold",
                    })}
                  >
                    <Play className="size-4" aria-hidden="true" />
                    {t("start")}
                  </Link>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* On-Demand Exercise Preview Sheet */}
      <ExercisePreviewSheet
        clientId={clientId}
        target={previewTarget}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPreviewTarget(null);
        }}
      />
    </m.div>
  );
}

function ExercisePreviewSheet({
  clientId,
  target,
  onOpenChange,
}: {
  clientId: string | null;
  target: PreviewTarget | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("PlanPage");
  const [attempt, setAttempt] = useState(0);
  const key = clientId && target ? `${clientId}:${target.dayId}:${attempt}` : null;
  const [loaded, setLoaded] = useState<{ key: string; result: DayLoad } | null>(null);
  const result = key && loaded?.key === key ? loaded.result : undefined;

  useEffect(() => {
    if (!clientId || !target || !key) return;
    let active = true;
    void loadWorkoutDay(clientId, target.dayId).then((next) => {
      if (active) setLoaded({ key, result: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, target, key]);

  return (
    <Sheet open={target !== null} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        desktop="right"
        scrollable
        className={FOOD_SHEET_CLASS}
        closeLabel={t("previewClose")}
      >
        {target && (
          <div className="flex flex-col gap-4 px-4 pt-4">
            <SheetHeader className="p-0 pr-12 text-left">
              <SheetDescription className="text-primary text-sm font-semibold tracking-wider uppercase tabular-nums">
                {t("previewMeta", {
                  position: target.position,
                  minutes: target.estimatedMinutes,
                })}
              </SheetDescription>
              <SheetTitle className="text-xl font-bold tracking-tight">{target.title}</SheetTitle>
            </SheetHeader>

            {result === undefined && <LoadingState rows={3} />}

            {result && result.kind !== "ready" && (
              <ErrorState
                title={t("previewLoadFailedTitle")}
                description={t("previewLoadFailedBody")}
                onRetry={() => setAttempt((n) => n + 1)}
              />
            )}

            {result?.kind === "ready" &&
              (result.day.exercises.length === 0 ? (
                <p className="text-muted-foreground py-4 text-center text-base md:text-sm">
                  {t("previewEmpty")}
                </p>
              ) : (
                <ol className="flex flex-col gap-2.5">
                  {result.day.exercises.map((ex, idx) => {
                    const warmups = ex.sets.filter((s) => s.setType === "warmup").length;
                    const working = ex.sets.filter((s) => s.setType === "working");
                    const drops = ex.sets.filter((s) => s.setType === "drop").length;
                    const repMin =
                      working.length > 0 ? Math.min(...working.map((s) => s.repMin)) : null;
                    const repMax =
                      working.length > 0 ? Math.max(...working.map((s) => s.repMax)) : null;
                    const repText =
                      repMin !== null && repMax !== null ? formatRepRange(repMin, repMax) : null;

                    return (
                      <li
                        key={`${ex.exerciseId}:${ex.position}`}
                        className="bg-surface flex items-center justify-between gap-3 rounded-xl border p-3.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-base font-semibold md:text-sm">
                            {t("exerciseRow", { index: idx + 1, name: ex.name })}
                          </div>
                          <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-2.5 text-sm tabular-nums">
                            {warmups > 0 && (
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="bg-set-warmup size-2 rounded-full"
                                  aria-hidden="true"
                                />
                                {t("warmupSets", { count: warmups })}
                              </span>
                            )}
                            {working.length > 0 && repText && (
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="bg-set-working size-2 rounded-full"
                                  aria-hidden="true"
                                />
                                {t("workingSets", { count: working.length, reps: repText })}
                              </span>
                            )}
                            {drops > 0 && (
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="bg-set-drop size-2 rounded-full"
                                  aria-hidden="true"
                                />
                                {t("dropSets", { count: drops })}
                              </span>
                            )}
                          </div>
                        </div>
                        {ex.restSeconds > 0 && (
                          <span className="bg-surface-raised text-muted-foreground shrink-0 rounded-full px-2.5 py-0.5 text-sm tabular-nums">
                            {t("restShort", { time: restClock(ex.restSeconds) })}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              ))}

            <Link
              href={startHref(target.dayId)}
              onClick={() => onOpenChange(false)}
              className={buttonVariants({
                size: "lg",
                className:
                  "focus-visible:ring-offset-surface h-12 w-full gap-2 rounded-full text-base font-semibold focus-visible:ring-offset-2 motion-safe:active:scale-[0.99]",
              })}
            >
              <Play className="size-4" aria-hidden="true" />
              {t("startDay", { title: target.title })}
            </Link>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
