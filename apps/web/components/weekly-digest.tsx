"use client";

import {
  addDays,
  daysBetween,
  type LoadUnit,
  toLocalDateString,
  weekMarks,
  weekOf,
} from "@formfuel/shared";
import { ChevronLeft, ChevronRight, HeartPulse } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { type ClientProgress, fetchClientProgress } from "@/components/client-progress-data";
import { type ClientIdentity, dashboardHref, SubPageHeader } from "@/components/client-workspace";
import { ErrorState, LoadingState } from "@/components/states";
import { CardHeading, Ring, RingNumber, TrendLine } from "@/components/summary";
import { Button } from "@/components/ui/button";
import { type StripDay, WeekStrip } from "@/components/week-strip";
import {
  type Digest,
  digestSectionHref,
  fetchDigest,
  parseWeekParam,
  utcDate,
} from "@/components/weekly-digest-data";
import { useDayWord } from "@/lib/day-word";
import { formatLoad } from "@/lib/format";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { cn } from "@/lib/utils";

/**
 * Coach: one client's week (PRD §18). The week's workouts as one big ring, a pain flag to review if
 * there is one, then a card each for workouts, new bests, energy and food, opening that part's page.
 */
export function WeeklyDigest({ who, unit }: { who: ClientIdentity; unit: LoadUnit }) {
  const { clientId } = who;
  const t = useTranslations("Digest");
  const tClients = useTranslations("Clients");
  const format = useFormatter();
  const searchParams = useSearchParams();
  const today = toLocalDateString();
  const thisWeek = weekOf(today).start;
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
    body = <DigestBody clientId={clientId} week={week} today={today} digest={digest} unit={unit} />;
  }

  const weekButton = "size-11 rounded-full";
  return (
    <div className="flex w-full flex-col gap-3">
      <SubPageHeader
        title={
          who.self
            ? t("titleSelf")
            : who.named
              ? t("title", { name: who.name.split(/\s+/)[0] ?? who.name })
              : t("titleUnnamed")
        }
        description={range}
        backHref={dashboardHref(clientId)}
        backLabel={tClients("backTo", { name: who.name })}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className={weekButton}
              aria-label={t("previousWeek")}
              onClick={() => shiftWeek(-7)}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className={weekButton}
              aria-label={t("nextWeek")}
              disabled={isAtLatestWeek}
              onClick={() => shiftWeek(7)}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </Button>
          </>
        }
      />
      <p className="sr-only" aria-live="polite">
        {range}
      </p>
      {body}
    </div>
  );
}

const cardClass =
  "summary-card focus-visible:ring-ring flex min-w-0 flex-col outline-none focus-visible:ring-3";

function DigestBody({
  clientId,
  week,
  today,
  digest,
  unit,
}: {
  clientId: string;
  week: string;
  today: string;
  digest: Digest;
  unit: LoadUnit;
}) {
  const t = useTranslations("Digest");
  const ts = useTranslations("ClientSessions");
  const tHub = useTranslations("ClientHub");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const dayWord = useDayWord();

  // The best's trend line comes from the client's progress; the card is complete without it.
  const [progress, setProgress] = useState<ClientProgress | null>(null);
  const hasBests = digest.prs.length > 0;
  useEffect(() => {
    if (!hasBests) return;
    let active = true;
    void fetchClientProgress(clientId).then((next) => {
      if (active) setProgress(next);
    });
    return () => {
      active = false;
    };
  }, [clientId, hasBests]);

  const { completed, target, painFlags, readiness, previousReadiness } = digest;
  const missed = digest.missed.length;
  const targetMet = target !== null && completed >= target;
  const isThisWeek = week === weekOf(today).start;
  // Yesterday and weekday names only help in the week they are in.
  const day = (localDate: string) =>
    daysBetween(localDate, today) < 7
      ? dayWord(localDate, today)
      : format.dateTime(utcDate(localDate), {
          weekday: "long",
          timeZone: "UTC",
        });

  const days: StripDay[] = weekMarks({
    weekStart: digest.weekStart,
    today,
    workouts: digest.workouts,
    missed: digest.missed,
    entries: [],
  }).map(({ date, mark }) => {
    const name = format.dateTime(utcDate(date), { weekday: "long", timeZone: "UTC" });
    const started = digest.workouts.some((w) => w.localDate === date && !w.completed);
    const status = mark === "done" || mark === "missed" ? mark : started ? "inProgress" : null;
    return {
      date,
      status,
      label: status
        ? tHub("dayMark", { day: name, status: tSchedule(`status_${status}`) })
        : t("dayRest", { day: name }),
    };
  });

  const headline = targetMet
    ? t("headlineTargetHit")
    : completed === 0
      ? t("headlineNone")
      : target === null
        ? t("headlineDone", { count: completed })
        : isThisWeek
          ? t("headlineLeft", { count: target - completed })
          : t("headlineShort", { count: target - completed });

  const latest = digest.workouts.at(-1);
  // One bar a planned workout: done, then missed, then still open.
  const bars = Math.min(14, Math.max(target ?? 0, completed + missed));
  const workoutsLine = [
    t("done", { count: completed }),
    ...(missed > 0 ? [t("missed", { count: missed })] : []),
  ];

  const best = digest.prs[0];
  const bestValue =
    best &&
    (best.kind === "reps"
      ? best.loadKg === 0
        ? t("prDetailBodyweight", { reps: best.reps })
        : t("prDetailSet", { reps: best.reps, load: formatLoad(format, best.loadKg, unit) })
      : formatLoad(format, best.value, unit));
  // Reps at a load can't be compared with the most reps at any load, so only bodyweight draws them.
  const comparable = best?.kind !== "reps" || best.loadKg === 0;
  const bestTrend = (
    (comparable ? progress : null)?.exercises.find((ex) => ex.exerciseId === best?.exerciseId)
      ?.points ?? []
  )
    .filter((point) => point.localDate <= digest.weekEnd)
    .flatMap((point) => {
      const value =
        best?.kind === "reps"
          ? point.bestReps
          : best?.kind === "e1rm"
            ? point.bestE1rmKg
            : point.bestLoadKg;
      return value === null ? [] : [value];
    })
    .slice(-8);

  const energyChange =
    readiness.energy !== null && previousReadiness.energy !== null
      ? Math.round((readiness.energy - previousReadiness.energy) * 10) / 10
      : null;
  const energyNote =
    readiness.energy === null
      ? t("noCheckInsShort")
      : energyChange === null
        ? t("energyAverage")
        : energyChange === 0
          ? t("energySame")
          : t(energyChange > 0 ? "energyUp" : "energyDown", {
              delta: format.number(Math.abs(energyChange), { maximumFractionDigits: 1 }),
            });

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
      <section
        aria-labelledby="week-headline"
        className="summary-card flex flex-col items-center gap-4 pt-6 text-center lg:row-span-2 lg:h-full lg:justify-center"
      >
        <Ring
          value={target ? completed / target : completed > 0 ? 1 : 0}
          size={176}
          stroke={18}
          tone={targetMet ? "success" : "primary"}
        >
          <span className="block text-6xl leading-none font-bold tracking-tighter">
            {format.number(completed)}
          </span>
          <span className="text-muted-foreground mt-1 block text-base">
            {target !== null
              ? t("ofWorkouts", { target })
              : t("workoutsUnit", { count: completed })}
          </span>
        </Ring>
        <h2 id="week-headline" className="text-xl leading-snug font-semibold tracking-tight">
          {headline}
        </h2>
        <WeekStrip
          days={days}
          selected={today}
          today={today}
          label={t("rhythmStripLabel")}
          className="w-full"
        />
      </section>

      <nav aria-label={t("breakdownLabel")} className="grid grid-cols-2 gap-3 lg:gap-4">
        {painFlags.total > 0 && (
          <Link
            href={digestSectionHref(clientId, "care", week)}
            className={cn(
              cardClass,
              "col-span-2 flex-row items-center gap-3 text-lg font-semibold",
              painFlags.open > 0 && "bg-danger/12",
            )}
          >
            <HeartPulse
              className={cn(
                "size-6 shrink-0",
                painFlags.open > 0 ? "text-danger" : "text-muted-foreground",
              )}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">
              {painFlags.open > 0
                ? t("painOpen", { count: painFlags.open })
                : t("painReviewed", { count: painFlags.total })}
            </span>
            <ChevronRight className="text-muted-foreground size-4.5 shrink-0" aria-hidden="true" />
          </Link>
        )}

        <Link
          href={digestSectionHref(clientId, "workouts", week)}
          className={cn(cardClass, "col-span-2 gap-3")}
        >
          <CardHeading
            title={t("workouts")}
            note={
              latest &&
              t("latestWorkout", {
                title: latest.title ?? ts("untitled"),
                day: day(latest.localDate),
              })
            }
            opens
          />
          {bars > 0 && (
            <div className="flex gap-1.5 pt-1" aria-hidden="true">
              {Array.from({ length: bars }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-2.5 flex-1 rounded-full",
                    i < completed
                      ? targetMet
                        ? "bg-success"
                        : "bg-primary"
                      : i < completed + missed
                        ? "bg-warning"
                        : "bg-surface-raised",
                  )}
                />
              ))}
            </div>
          )}
          <p className="text-muted-foreground text-base">{format.list(workoutsLine)}</p>
        </Link>

        <Link
          href={digestSectionHref(clientId, "prs", week)}
          className={cn(cardClass, "col-span-2 gap-3")}
        >
          <CardHeading
            title={t("bests")}
            note={hasBests ? format.number(digest.prs.length) : undefined}
            opens
          />
          {best ? (
            <div className="flex items-center gap-5">
              <div className="flex min-w-0 flex-[1.2] flex-col">
                <span className="text-pr text-3xl leading-tight font-bold tracking-tight tabular-nums">
                  {bestValue}
                </span>
                <span className="text-muted-foreground text-base leading-snug">
                  {best.exerciseName}
                </span>
              </div>
              {bestTrend.length >= 2 && (
                <span className="min-w-0 flex-1">
                  <TrendLine values={bestTrend} />
                </span>
              )}
            </div>
          ) : (
            <p className="text-muted-foreground text-base">{t("bestsNone")}</p>
          )}
        </Link>

        <Link
          href={digestSectionHref(clientId, "readiness", week)}
          className={cn(cardClass, "gap-3")}
        >
          <CardHeading title={t("energyShortLabel")} opens />
          <Ring value={(readiness.energy ?? 0) / 5} size={92} stroke={10}>
            <RingNumber
              value={
                readiness.energy !== null
                  ? format.number(readiness.energy, { maximumFractionDigits: 1 })
                  : t("noValueDash")
              }
              label={t("ofMax", { max: 5 })}
            />
          </Ring>
          <p className="text-muted-foreground text-base leading-snug">{energyNote}</p>
        </Link>

        <Link
          href={digestSectionHref(clientId, "readiness", week)}
          className={cn(cardClass, "gap-3")}
        >
          <CardHeading title={t("foodDaysHeading")} opens />
          <Ring value={digest.foodLogDays / 7} size={92} stroke={10} tone="success">
            <RingNumber value={format.number(digest.foodLogDays)} label={t("ofMax", { max: 7 })} />
          </Ring>
          <p className="text-muted-foreground text-base leading-snug">{t("foodDaysNote")}</p>
        </Link>
      </nav>
    </div>
  );
}
