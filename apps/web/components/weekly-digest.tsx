"use client";

import { addDays, type LoadUnit, toLocalDateString, weekOf } from "@formfuel/shared";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Heart,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  type Digest,
  digestSectionHref,
  fetchDigest,
  parseWeekParam,
  utcDate,
} from "@/components/weekly-digest-data";
import { formatLoad } from "@/lib/format";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { cn } from "@/lib/utils";

const RING_RADIUS = 42;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Coach's Weekly Pulse root dashboard (PRD §18): a calm, glanceable overview of a client's week
 * with an animated progress ring, 7-day rhythm strip, and 4 tappable gateway tiles that open
 * dedicated detail pages (Workouts, Wins & PRs, Care & Flags, Readiness & Fuel).
 */
export function WeeklyDigest({ clientId, unit }: { clientId: string; unit: LoadUnit }) {
  const t = useTranslations("Digest");
  const format = useFormatter();
  const id = useId();
  const searchParams = useSearchParams();
  const thisWeek = weekOf(toLocalDateString()).start;
  const paramWeek = searchParams.get("week");
  const baseWeek = parseWeekParam(paramWeek, thisWeek);
  const [override, setOverride] = useState<{ param: string | null; week: string } | null>(null);
  const week = override && override.param === paramWeek ? override.week : baseWeek;
  const [attempt, setAttempt] = useState(0);

  const shiftWeek = (days: number) => {
    const next = addDays(week, days);
    setOverride({ param: paramWeek, week: next > thisWeek ? thisWeek : next });
  };

  // The latest answer, for the request it answered: an older week's shows as loading.
  const key = `${clientId}:${week}:${attempt}`;
  const [result, setResult] = useState<{ key: string; digest: Digest | null } | null>(null);
  const digest = result?.key === key ? result.digest : undefined;
  const activeKeyRef = useRef(key);
  useEffect(() => {
    activeKeyRef.current = key;
  }, [key]);

  useEffect(() => {
    let active = true;
    void fetchDigest(clientId, week).then((next) => {
      if (active) setResult({ key, digest: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, week, key]);

  // Silently revalidate when returning from a detail page (e.g. after marking a care note reviewed).
  useRevalidateOnReturn(() => {
    const requestKey = key;
    void fetchDigest(clientId, week).then((next) => {
      if (activeKeyRef.current === requestKey && next !== null) {
        setResult({ key: requestKey, digest: next });
      }
    });
  }, digest !== undefined);

  const range = format.dateTimeRange(utcDate(week), utcDate(addDays(week, 6)), {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const weekStartShort = format.dateTime(utcDate(week), {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const isAtLatestWeek = week >= thisWeek;

  let body;
  if (digest === undefined) body = <LoadingState rows={3} />;
  else if (digest === null) {
    body = (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  } else {
    body = <DigestPulseBody clientId={clientId} week={week} digest={digest} unit={unit} />;
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
          {t("heading")}
        </h3>

        {/* Pill week switcher: 44 px touch targets on phone/tablet, 36 px at lg */}
        <div className="bg-surface inline-flex shrink-0 items-center gap-1 rounded-full border p-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 rounded-full lg:size-9"
            aria-label={t("previousWeek")}
            onClick={() => shiftWeek(-7)}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <div aria-live="polite" className="min-w-[140px] px-2 text-center">
            <div className="text-sm leading-tight font-semibold">
              {isAtLatestWeek ? t("thisWeek") : t("pastWeek", { start: weekStartShort })}
            </div>
            <div className="text-muted-foreground text-sm leading-tight tabular-nums">{range}</div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 rounded-full lg:size-9"
            aria-label={t("nextWeek")}
            disabled={isAtLatestWeek}
            onClick={() => shiftWeek(7)}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {body}
    </section>
  );
}

function DigestPulseBody({
  clientId,
  week,
  digest,
  unit,
}: {
  clientId: string;
  week: string;
  digest: Digest;
  unit: LoadUnit;
}) {
  const t = useTranslations("Digest");
  const ts = useTranslations("ClientSessions");
  const format = useFormatter();

  const targetMet = digest.target !== null && digest.completed >= digest.target;
  const hasOpenCare = digest.painFlags.open > 0;
  const moodTone: "celebrate" | "care" | "steady" = targetMet
    ? "celebrate"
    : hasOpenCare
      ? "care"
      : "steady";

  const heroGlowClass =
    moodTone === "celebrate"
      ? "digest-hero-celebrate"
      : moodTone === "care"
        ? "digest-hero-care"
        : "digest-hero-steady";

  const moodPillText = targetMet
    ? t("moodTargetHit")
    : hasOpenCare
      ? t("moodCare")
      : digest.completed > 0
        ? t("moodInProgress")
        : t("moodQuiet");

  const headline = targetMet
    ? t("headlineTargetHit")
    : hasOpenCare
      ? t("headlineCare", { count: digest.painFlags.open })
      : digest.target !== null
        ? t("headlineInProgress", { done: digest.completed, target: digest.target })
        : t("headlineNoTarget", { count: digest.completed });

  const pct =
    digest.target && digest.target > 0
      ? Math.min(1, digest.completed / digest.target)
      : digest.completed > 0
        ? 1
        : 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - pct);

  // Build 7-day rhythm strip from Monday (digest.weekStart) to Sunday.
  const workoutsByDate = new Map<string, Digest["workouts"]>();
  for (const w of digest.workouts) {
    const existing = workoutsByDate.get(w.localDate) ?? [];
    existing.push(w);
    workoutsByDate.set(w.localDate, existing);
  }

  const days = Array.from({ length: 7 }, (_, i) => {
    const localDate = addDays(digest.weekStart, i);
    const list = workoutsByDate.get(localDate) ?? [];
    const done = list.some((w) => w.completed);
    const inProgress = !done && list.length > 0;
    const hasPr = list.some((w) => w.prCount > 0);
    const hasCare = list.some((w) => w.painFlags > 0);
    const firstTitle = list[0]?.title ?? null;
    const shortLabel = format.dateTime(utcDate(localDate), { weekday: "narrow", timeZone: "UTC" });
    const fullWeekday = format.dateTime(utcDate(localDate), { weekday: "short", timeZone: "UTC" });
    return { localDate, shortLabel, fullWeekday, done, inProgress, hasPr, hasCare, firstTitle };
  });

  const latestWorkout = digest.workouts.at(-1) ?? null;
  const topPr = digest.prs[0] ?? null;
  const topPrDisplay = topPr
    ? topPr.kind === "reps"
      ? topPr.loadKg === 0
        ? t("prDetailBodyweight", { reps: topPr.reps })
        : t("prDetailSet", { reps: topPr.reps, load: formatLoad(format, topPr.loadKg, unit) })
      : formatLoad(format, topPr.value, unit)
    : null;

  const { readiness, previousReadiness } = digest;
  const energyDelta =
    readiness.energy !== null && previousReadiness.energy !== null
      ? format.number(readiness.energy - previousReadiness.energy, {
          signDisplay: "exceptZero",
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
      : null;

  const shortDay = (localDate: string) =>
    format.dateTime(utcDate(localDate), {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

  const workoutsHref = digestSectionHref(clientId, "workouts", week);
  const prsHref = digestSectionHref(clientId, "prs", week);
  const careHref = digestSectionHref(clientId, "care", week);
  const readinessHref = digestSectionHref(clientId, "readiness", week);

  const plannedSlots = digest.target ?? Math.max(digest.completed, 4);

  return (
    <div className="digest-fade-in @container flex flex-col gap-4">
      {/* Hero Story Card */}
      <div
        className={cn("bg-surface relative overflow-hidden rounded-2xl border p-5", heroGlowClass)}
      >
        <div className="flex flex-col items-start gap-5 @md:flex-row @md:items-center">
          {/* Weekly Rhythm Ring */}
          <div className="relative flex size-28 shrink-0 items-center justify-center">
            <svg className="size-28 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
              <circle
                cx="50"
                cy="50"
                r={RING_RADIUS}
                fill="none"
                stroke="var(--surface-raised)"
                strokeWidth="8"
              />
              <circle
                cx="50"
                cy="50"
                r={RING_RADIUS}
                fill="none"
                stroke={moodTone === "celebrate" ? "var(--success)" : "var(--primary)"}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE.toFixed(1)}
                strokeDashoffset={dashOffset.toFixed(1)}
                className="digest-ring-progress"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl leading-none font-bold tracking-tight tabular-nums">
                {format.number(digest.completed)}
                {digest.target !== null && (
                  <span className="text-muted-foreground text-sm font-medium">
                    {t("ringTarget", { target: digest.target })}
                  </span>
                )}
              </span>
              <span className="text-muted-foreground mt-1 text-sm font-medium">
                {t("sessionsUnit")}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <span
              className={cn(
                "inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold",
                moodTone === "celebrate" && "bg-success/15 text-success",
                moodTone === "care" && "bg-warning/15 text-warning",
                moodTone === "steady" && "bg-primary/15 text-primary",
              )}
            >
              <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
              {moodPillText}
            </span>

            <div>
              <h4 className="text-xl leading-snug font-semibold tracking-tight">{headline}</h4>
              <p className="text-muted-foreground mt-1 text-base leading-relaxed md:text-sm">
                {t("sublineSummary", {
                  prs: digest.prs.length,
                  fuel: digest.foodLogDays,
                  openFlags: digest.painFlags.open,
                })}
              </p>
            </div>

            {/* 7-Day Rhythm Strip (visual summary — avoids clipping on 360 px and redundant tab stops) */}
            <ul aria-label={t("rhythmStripLabel")} className="grid w-full grid-cols-7 gap-1 pt-1">
              {days.map((d) => (
                <li
                  key={d.localDate}
                  className={cn(
                    "flex min-w-0 flex-col items-center gap-1 rounded-xl border px-0.5 py-1.5",
                    d.done || d.inProgress
                      ? "bg-surface-raised border-border"
                      : "border-transparent",
                  )}
                >
                  <span className="text-muted-foreground text-sm font-medium" aria-hidden="true">
                    {d.shortLabel}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full",
                      d.done && "bg-primary text-primary-foreground",
                      d.inProgress && "border-primary bg-primary/15 border-2",
                      !d.done && !d.inProgress && "bg-surface-raised text-muted-foreground",
                    )}
                  >
                    {d.done ? (
                      <Check className="size-3.5 stroke-[2.5]" />
                    ) : (
                      !d.inProgress && (
                        <span className="bg-muted-foreground/45 size-1.5 rounded-full" />
                      )
                    )}
                  </span>
                  <span className="flex h-3.5 items-center gap-0.5" aria-hidden="true">
                    {d.hasPr && <Trophy className="text-pr size-3" />}
                    {d.hasCare && <Heart className="text-danger size-3" />}
                  </span>
                  <span className="sr-only">
                    {d.done
                      ? t("dayWorkout", {
                          day: d.fullWeekday,
                          title: d.firstTitle ?? ts("untitled"),
                        })
                      : d.inProgress
                        ? t("dayWorkoutInProgress", {
                            day: d.fullWeekday,
                            title: d.firstTitle ?? ts("untitled"),
                          })
                        : t("dayRest", { day: d.fullWeekday })}
                    {d.hasPr ? ` ${t("dayPrNote")}` : ""}
                    {d.hasCare ? ` ${t("dayCareNote")}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* 4 Calm Gateway Tiles -> Dedicated Detail Pages */}
      <nav aria-label={t("breakdownLabel")} className="grid grid-cols-1 gap-3.5 @md:grid-cols-2">
        {/* Tile 1: Workouts */}
        <Link
          href={workoutsHref}
          className="bg-surface digest-tile focus-visible:ring-ring flex flex-col justify-between gap-4 rounded-2xl border p-5 outline-none focus-visible:ring-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground inline-flex items-center gap-2 text-sm font-semibold tracking-wide uppercase">
              <span className="bg-primary/15 text-primary flex size-7 items-center justify-center rounded-lg">
                <Dumbbell className="size-4" aria-hidden="true" />
              </span>
              {t("workouts")}
            </span>
            <ArrowRight className="text-muted-foreground size-4" aria-hidden="true" />
          </div>

          <div>
            <div className="flex items-baseline gap-1.5 text-2xl font-bold tracking-tight tabular-nums">
              <span>{format.number(digest.completed)}</span>
              <span className="text-muted-foreground text-sm font-medium">
                {digest.target !== null ? t("ofPlanned", { target: digest.target }) : t("noTarget")}
              </span>
            </div>
            <p className="text-muted-foreground mt-1 truncate text-sm">
              {latestWorkout
                ? t("latestWorkout", {
                    title: latestWorkout.title ?? ts("untitled"),
                    day: shortDay(latestWorkout.localDate),
                  })
                : t("noWorkoutsYet")}
            </p>
            {digest.missed.length > 0 && (
              <p className="text-warning mt-0.5 text-sm font-medium">
                {t("missedCount", { count: digest.missed.length })}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 pt-1" aria-hidden="true">
            {Array.from({ length: Math.min(plannedSlots, 7) }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-2 flex-1 rounded-full",
                  i < digest.completed ? "bg-primary" : "bg-surface-raised",
                )}
              />
            ))}
          </div>
        </Link>

        {/* Tile 2: Wins & PRs */}
        <Link
          href={prsHref}
          className="bg-surface digest-tile focus-visible:ring-ring flex flex-col justify-between gap-4 rounded-2xl border p-5 outline-none focus-visible:ring-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground inline-flex items-center gap-2 text-sm font-semibold tracking-wide uppercase">
              <span className="bg-pr/15 text-pr flex size-7 items-center justify-center rounded-lg">
                <Trophy className="size-4" aria-hidden="true" />
              </span>
              {t("prs")}
            </span>
            <ArrowRight className="text-muted-foreground size-4" aria-hidden="true" />
          </div>

          <div>
            <div
              className={cn(
                "text-2xl font-bold tracking-tight tabular-nums",
                digest.prs.length > 0 && "text-pr",
              )}
            >
              {t("prCountHeadline", { count: digest.prs.length })}
            </div>
            <p className="text-muted-foreground mt-1 truncate text-sm">
              {topPr && topPrDisplay
                ? t("prHighlight", { exercise: topPr.exerciseName, value: topPrDisplay })
                : t("prNoneSubline")}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {digest.prs.length > 0 ? (
              digest.prs.slice(0, 2).map((pr) => (
                <span
                  key={`${pr.sessionId}:${pr.exerciseId}:${pr.kind}:${pr.loadKg}`}
                  className="bg-pr/15 text-pr max-w-full truncate rounded-full px-2.5 py-0.5 text-sm font-medium"
                >
                  {pr.exerciseName}
                </span>
              ))
            ) : (
              <span className="bg-surface-raised text-muted-foreground rounded-full px-2.5 py-0.5 text-sm font-medium">
                {t("prViewHistory")}
              </span>
            )}
          </div>
        </Link>

        {/* Tile 3: Care & Flags */}
        <Link
          href={careHref}
          className="bg-surface digest-tile focus-visible:ring-ring flex flex-col justify-between gap-4 rounded-2xl border p-5 outline-none focus-visible:ring-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground inline-flex items-center gap-2 text-sm font-semibold tracking-wide uppercase">
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-lg",
                  hasOpenCare ? "bg-danger/15 text-danger" : "bg-success/15 text-success",
                )}
              >
                <Heart className="size-4" aria-hidden="true" />
              </span>
              {t("careFlags")}
            </span>
            <ArrowRight className="text-muted-foreground size-4" aria-hidden="true" />
          </div>

          <div>
            <div
              className={cn(
                "text-2xl font-bold tracking-tight tabular-nums",
                hasOpenCare ? "text-danger" : "text-success",
              )}
            >
              {hasOpenCare
                ? t("careToReview", { count: digest.painFlags.open })
                : t("careAllClear")}
            </div>
            <p className="text-muted-foreground mt-1 truncate text-sm">
              {hasOpenCare
                ? t("careOpenSubline", { count: digest.painFlags.open })
                : digest.painFlags.total > 0
                  ? t("careReviewedSubline", { count: digest.painFlags.total })
                  : t("careNoneSubline")}
            </p>
          </div>

          <div className="pt-1">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-medium",
                hasOpenCare ? "bg-danger/15 text-danger" : "bg-success/15 text-success",
              )}
            >
              {hasOpenCare ? t("careActionPill") : t("careClearPill")}
            </span>
          </div>
        </Link>

        {/* Tile 4: Readiness & Fuel */}
        <Link
          href={readinessHref}
          className="bg-surface digest-tile focus-visible:ring-ring flex flex-col justify-between gap-4 rounded-2xl border p-5 outline-none focus-visible:ring-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground inline-flex items-center gap-2 text-sm font-semibold tracking-wide uppercase">
              <span className="bg-set-working/15 text-set-working flex size-7 items-center justify-center rounded-lg">
                <Zap className="size-4" aria-hidden="true" />
              </span>
              {t("readinessFuel")}
            </span>
            <ArrowRight className="text-muted-foreground size-4" aria-hidden="true" />
          </div>

          <div className="flex items-baseline gap-4">
            <div>
              <div className="text-2xl font-bold tracking-tight tabular-nums">
                {readiness.energy !== null
                  ? format.number(readiness.energy, { maximumFractionDigits: 1 })
                  : t("noValueDash")}
                {readiness.energy !== null && (
                  <span className="text-muted-foreground text-sm font-medium">
                    {t("outOfFive")}
                  </span>
                )}
              </div>
              <div className="text-muted-foreground text-sm">
                {readiness.energy === null
                  ? t("noCheckInsShort")
                  : energyDelta !== null
                    ? t("energyDeltaLabel", { delta: energyDelta })
                    : t("energyShortLabel")}
              </div>
            </div>

            <div className="bg-border h-8 w-px" aria-hidden="true" />

            <div>
              <div className="text-2xl font-bold tracking-tight tabular-nums">
                {t("fuelShortValue", { days: digest.foodLogDays })}
              </div>
              <div className="text-muted-foreground text-sm">{t("fuelShortLabel")}</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 pt-1" aria-hidden="true">
            {Array.from({ length: 7 }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "size-2.5 rounded-full",
                  i < digest.foodLogDays ? "bg-success" : "bg-surface-raised",
                )}
              />
            ))}
            <span className="text-muted-foreground ml-1.5 text-sm">{t("fuelSevenDay")}</span>
          </div>
        </Link>
      </nav>

      {/* Calm Contextual Footer Strip */}
      <div className="bg-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4">
        <div className="min-w-0">
          <div className="text-base font-medium md:text-sm">
            {hasOpenCare
              ? t("footerCareTitle", { count: digest.painFlags.open })
              : t("footerClearTitle")}
          </div>
          <p className="text-muted-foreground mt-0.5 text-base md:text-sm">
            {hasOpenCare ? t("footerCareBody") : t("footerClearBody")}
          </p>
        </div>
        {hasOpenCare && (
          <Link
            href={careHref}
            className="bg-primary text-primary-foreground focus-visible:ring-ring focus-visible:ring-offset-surface inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-transform outline-none focus-visible:ring-2 focus-visible:ring-offset-2 motion-safe:active:scale-95 lg:h-10"
          >
            {t("footerCareAction")}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}
