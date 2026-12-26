"use client";

import { toLocalDateString } from "@formfuel/shared";
import { CalendarDays, Clock, ListChecks, Play, Sparkles } from "lucide-react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { OverviewStates, startHref, useOpenWorkout, useOverview } from "@/components/client-plan";
import { ClientWeekSchedule } from "@/components/client-week-schedule";
import { CoachSwitch } from "@/components/coach-switch";
import { useMe } from "@/components/me-provider";
import { MuscleDiagram, MuscleTags } from "@/components/muscle-indicator";
import { Button, buttonVariants } from "@/components/ui/button";
import { WorkoutPreviewSheet } from "@/components/workout-preview-sheet";
import { SPRING_GENTLE, SPRING_RING } from "@/lib/motion";
import { utcDate } from "@/components/weekly-digest-data";
import { cn } from "@/lib/utils";
import { MuscleZoom } from "@/components/muscle-zoom";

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

  // Whose plan to train with, when the client has more than one (no coach is told).
  const coachSwitch = <CoachSwitch inProgress={Boolean(open)} onSwitched={retry} />;
  const states = <OverviewStates load={load} retry={retry} namespace="PlanPage" />;
  if (load.kind !== "ready" || !load.assignment || load.assignment.days.length === 0) {
    return (
      <div className="flex w-full flex-col gap-5">
        <PageHeader title={t("title")} />
        {coachSwitch}
        {states}
      </div>
    );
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
  const dateOf = (localDate: string) =>
    format.dateTime(utcDate(localDate), {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  const otherDays = days.filter(
    (d) => d.dayId !== spotlight?.dayId && (coming === null || coming.has(d.dayId)),
  );

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_GENTLE}
      className="flex w-full flex-col gap-5"
    >
      <PageHeader title={t("title")} />
      {coachSwitch}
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
          <h2 className="truncate text-2xl font-bold tracking-tight">{planTitle}</h2>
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
                <p className="text-muted-foreground line-clamp-3 max-w-prose text-base leading-relaxed whitespace-pre-line md:text-sm">
                  {spotlight.description}
                </p>
              )}
            </div>
            <MuscleZoom
              name={spotlight.title}
              primary={spotlight.muscleTags}
              badge="sm"
              className="w-24 shrink-0 md:w-32"
            >
              <MuscleDiagram tags={spotlight.muscleTags} className="size-full" />
            </MuscleZoom>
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
                        <p className="text-muted-foreground line-clamp-2 text-base whitespace-pre-line md:text-sm">
                          {day.description}
                        </p>
                      )}
                    </div>
                    <MuscleZoom
                      name={day.title}
                      primary={day.muscleTags}
                      badge="sm"
                      className="w-20 shrink-0"
                    >
                      <MuscleDiagram tags={day.muscleTags} className="size-full" />
                    </MuscleZoom>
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
      <WorkoutPreviewSheet
        clientId={clientId}
        target={
          previewTarget && {
            dayId: previewTarget.dayId,
            title: previewTarget.title,
            meta: t("previewMeta", {
              position: previewTarget.position,
              minutes: previewTarget.estimatedMinutes,
            }),
            start: {
              href: startHref(previewTarget.dayId),
              label: t("startDay", { title: previewTarget.title }),
            },
          }
        }
        onOpenChange={(isOpen) => {
          if (!isOpen) setPreviewTarget(null);
        }}
      />
    </m.div>
  );
}
