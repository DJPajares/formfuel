"use client";

import { isMuscle, type LoadUnit, toLocalDateString } from "@formfuel/shared";
import { ArrowRight, Check, ChevronLeft, Dumbbell, Flame, TrendingUp, Trophy } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/app-shell";
import {
  type ClientProgress,
  type ClientProgressExercise,
  fetchClientProgress,
} from "@/components/client-progress-data";
import { ClientSessions } from "@/components/client-sessions";
import { EmptyState } from "@/components/empty-state";
import { useMe } from "@/components/me-provider";
import { MuscleDiagram } from "@/components/muscle-indicator";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { utcDate } from "@/components/weekly-digest-data";
import { formatLoad } from "@/lib/format";
import { cn } from "@/lib/utils";

type Load = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; data: ClientProgress };

/** On Profile: the gateway card into the client's Progress & history page. */
export function ClientProgressLink() {
  const t = useTranslations("Progress");
  return (
    <Link
      href="/profile/progress"
      className="bg-surface hover:bg-surface-raised focus-visible:ring-ring flex min-h-16 items-center gap-3 rounded-xl border px-4 py-3 outline-none focus-visible:ring-3"
    >
      <span className="bg-primary/15 text-primary grid size-10 shrink-0 place-items-center rounded-full">
        <TrendingUp className="size-5" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{t("gatewayTitle")}</span>
        <span className="text-muted-foreground text-sm">{t("gatewayDescription")}</span>
      </span>
      <ArrowRight className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
    </Link>
  );
}

/**
 * Client Progress & history page (/profile/progress):
 * 12-week consistency rhythm + streaks, this week's muscle focus, all-time PR wall with
 * tap-to-inspect strength trends, and full workout history.
 */
export function ClientProgressView() {
  const t = useTranslations("Progress");
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  const displayName = state.kind === "ready" ? state.me.displayName : "";
  const unit: LoadUnit = state.kind === "ready" ? state.me.unitPreference : "kg";

  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [selectedExercise, setSelectedExercise] = useState<ClientProgressExercise | null>(null);

  const fetchAll = useCallback(async (id: string) => {
    setLoad({ kind: "loading" });
    const data = await fetchClientProgress(id, toLocalDateString());
    setLoad(data ? { kind: "ready", data } : { kind: "failed" });
  }, []);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    void fetchClientProgress(clientId, toLocalDateString()).then((data) => {
      if (active) setLoad(data ? { kind: "ready", data } : { kind: "failed" });
    });
    return () => {
      active = false;
    };
  }, [clientId]);

  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/profile"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-1 flex min-h-11 w-fit items-center gap-1 rounded-md px-1 text-base outline-none focus-visible:ring-3 md:text-sm"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
          {t("backToProfile")}
        </Link>
        <PageHeader title={t("pageTitle")} description={t("pageDescription")} />
      </div>

      {!clientId || load.kind === "loading" ? (
        <LoadingState rows={4} />
      ) : load.kind === "failed" ? (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => void fetchAll(clientId)}
        />
      ) : load.data.totalWorkouts === 0 ? (
        <EmptyState
          icon={Dumbbell}
          title={t("emptyTitle")}
          description={t("emptyBody")}
          action={
            <Link
              href="/today"
              className={buttonVariants({
                className: "h-12 w-full rounded-full md:w-auto md:px-6",
              })}
            >
              {t("startTraining")}
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ConsistencyCard data={load.data} />
            <MuscleFocusCard muscleSets={load.data.muscleSetsThisWeek} />
          </div>

          <PrWallSection
            exercises={load.data.exercises}
            unit={unit}
            onSelect={setSelectedExercise}
          />

          <section aria-labelledby="progress-history-heading" className="flex flex-col gap-3">
            <h2 id="progress-history-heading" className="sr-only">
              {t("historyHeading")}
            </h2>
            <ClientSessions clientId={clientId} name={displayName} unit={unit} self />
          </section>

          <ExerciseTrendSheet
            exercise={selectedExercise}
            unit={unit}
            onClose={() => setSelectedExercise(null)}
          />
        </>
      )}
    </div>
  );
}

function ConsistencyCard({ data }: { data: ClientProgress }) {
  const t = useTranslations("Progress");
  const format = useFormatter();

  const maxCompleted = Math.max(1, ...data.weeks.map((w) => Math.max(w.completed, w.target ?? 0)));

  return (
    <section
      aria-labelledby="progress-consistency-heading"
      className="bg-surface flex flex-col gap-4 rounded-2xl border p-5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="progress-consistency-heading" className="text-lg font-semibold tracking-tight">
          {t("consistencyHeading")}
        </h2>
        <span className="text-muted-foreground text-sm">{t("consistencySubtitle")}</span>
      </div>

      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <div className="bg-surface-raised flex flex-col gap-0.5 rounded-xl p-3">
          <dt className="text-muted-foreground text-sm font-medium">{t("currentStreakLabel")}</dt>
          <dd className="text-primary flex items-center gap-1 text-xl font-bold tabular-nums">
            <Flame className="size-4 shrink-0" aria-hidden="true" />
            {data.streak.current > 0
              ? t("weeksCount", { count: data.streak.current })
              : t("streakNone")}
          </dd>
        </div>
        <div className="bg-surface-raised flex flex-col gap-0.5 rounded-xl p-3">
          <dt className="text-muted-foreground text-sm font-medium">{t("bestStreakLabel")}</dt>
          <dd className="text-xl font-bold tabular-nums">
            {data.streak.best > 0 ? t("weeksCount", { count: data.streak.best }) : t("streakNone")}
          </dd>
        </div>
        <div className="bg-surface-raised col-span-2 flex flex-col gap-0.5 rounded-xl p-3 sm:col-span-1">
          <dt className="text-muted-foreground text-sm font-medium">{t("totalWorkoutsLabel")}</dt>
          <dd className="text-xl font-bold tabular-nums">{format.number(data.totalWorkouts)}</dd>
        </div>
      </dl>

      {/* 12-week rhythm bars */}
      <div className="flex flex-col gap-2.5">
        <ul
          className="grid h-28 grid-cols-12 items-end gap-1.5"
          aria-label={t("consistencySubtitle")}
        >
          {data.weeks.map((week) => {
            const pct =
              week.completed === 0
                ? 10
                : Math.max(24, Math.round((week.completed / maxCompleted) * 100));
            const weekDate = format.dateTime(utcDate(week.weekStart), {
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            });
            const label = week.target
              ? t("weekCellTargetLabel", {
                  date: weekDate,
                  completed: week.completed,
                  target: week.target,
                })
              : t("weekCellLabel", { date: weekDate, completed: week.completed });
            return (
              <li
                key={week.weekStart}
                title={label}
                className="flex h-full flex-col items-center justify-end gap-1"
              >
                <span className="sr-only">{label}</span>
                <span
                  aria-hidden="true"
                  className="text-muted-foreground text-sm font-medium tabular-nums"
                >
                  {week.completed > 0 ? format.number(week.completed) : ""}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex w-full items-start justify-center rounded-md pt-1 motion-safe:transition-[height]",
                    week.met
                      ? "bg-success text-background"
                      : week.completed > 0
                        ? "bg-primary/65"
                        : "bg-surface-raised",
                  )}
                  style={{ height: `${pct}%` }}
                >
                  {week.met && <Check className="size-3" strokeWidth={3} />}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="text-muted-foreground flex flex-wrap items-center gap-4 text-sm">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="bg-success text-background inline-flex size-4 items-center justify-center rounded-sm"
              aria-hidden="true"
            >
              <Check className="size-3" strokeWidth={3} />
            </span>
            {t("weekLegendMet")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="bg-primary/65 size-3.5 rounded-sm" aria-hidden="true" />
            {t("weekLegendActive")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="bg-surface-raised size-3.5 rounded-sm" aria-hidden="true" />
            {t("weekLegendEmpty")}
          </span>
        </div>
      </div>
    </section>
  );
}

function MuscleFocusCard({ muscleSets }: { muscleSets: { muscle: string; sets: number }[] }) {
  const t = useTranslations("Progress");
  const tMuscle = useTranslations("Muscles");
  const topMuscles = muscleSets.slice(0, 6);
  const maxSets = Math.max(1, ...topMuscles.map((m) => m.sets));
  const diagramTags = muscleSets.map((m) => m.muscle);

  return (
    <section
      aria-labelledby="progress-muscle-heading"
      className="bg-surface flex flex-col gap-4 rounded-2xl border p-5"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id="progress-muscle-heading" className="text-lg font-semibold tracking-tight">
          {t("muscleHeading")}
        </h2>
        <p className="text-muted-foreground text-sm">{t("muscleSubtitle")}</p>
      </div>

      {topMuscles.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("muscleEmpty")}</p>
      ) : (
        <div className="flex items-center gap-4">
          <div className="w-24 shrink-0 sm:w-28" aria-hidden="true">
            <MuscleDiagram tags={diagramTags} className="size-full" />
          </div>
          <ul className="flex min-w-0 flex-1 flex-col gap-2.5">
            {topMuscles.map(({ muscle, sets }) => {
              const label = isMuscle(muscle) ? tMuscle(muscle) : muscle;
              const widthPct = Math.max(12, Math.round((sets / maxSets) * 100));
              return (
                <li key={muscle} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{label}</span>
                    <span className="text-muted-foreground shrink-0 tabular-nums">
                      {t("setsCount", { count: sets })}
                    </span>
                  </div>
                  <div
                    className="bg-surface-raised h-2 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    <div
                      className="bg-primary h-full rounded-full"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function PrWallSection({
  exercises,
  unit,
  onSelect,
}: {
  exercises: ClientProgressExercise[];
  unit: LoadUnit;
  onSelect: (exercise: ClientProgressExercise) => void;
}) {
  const t = useTranslations("Progress");
  const format = useFormatter();

  return (
    <section id="prs" aria-labelledby="progress-prs-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2
          id="progress-prs-heading"
          className="flex items-center gap-2 text-lg font-semibold tracking-tight"
        >
          <Trophy className="text-pr size-5" aria-hidden="true" />
          {t("prWallHeading")}
        </h2>
        <p className="text-muted-foreground text-sm">{t("prWallSubtitle")}</p>
      </div>

      {exercises.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("prWallEmpty")}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {exercises.map((ex) => {
            const isBodyweight = ex.bestLoadKg === 0;
            const headlineLabel = isBodyweight
              ? t("bestRepsLabel")
              : ex.bestE1rmKg !== null
                ? t("bestE1rmLabel")
                : t("bestLoadLabel");
            const headlineValue = isBodyweight
              ? t("repsOnlyValue", { reps: ex.bestReps })
              : ex.bestE1rmKg !== null
                ? formatLoad(format, ex.bestE1rmKg, unit)
                : t("loadRepsValue", {
                    load: formatLoad(format, ex.bestLoadKg, unit),
                    reps: ex.bestLoadReps,
                  });
            const series = ex.points.map((p) =>
              isBodyweight ? p.bestReps : (p.bestE1rmKg ?? p.bestLoadKg),
            );
            return (
              <li key={ex.exerciseId}>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onSelect(ex)}
                  className="bg-surface hover:bg-surface-raised flex h-auto w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left font-normal"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate font-semibold">{ex.exerciseName}</span>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
                      <span className="text-pr text-lg font-bold">{headlineValue}</span>
                      <span className="text-muted-foreground text-sm">{headlineLabel}</span>
                    </div>
                    <span className="text-muted-foreground text-sm tabular-nums">
                      {t("sessionsLogged", { count: ex.sessionCount })}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {series.length >= 2 && <TrendSparkline values={series} />}
                    <ArrowRight className="text-muted-foreground size-4" aria-hidden="true" />
                  </div>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function TrendSparkline({ values }: { values: readonly number[] }) {
  const width = 76;
  const height = 28;
  const pad = 3;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = (width - pad * 2) / Math.max(1, values.length - 1);
  const points = values
    .map((v, i) => {
      const x = pad + i * step;
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const last = values[values.length - 1] ?? 0;
  const first = values[0] ?? 0;
  const strokeClass = last > first ? "stroke-success" : "stroke-primary";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={strokeClass}
        points={points}
      />
    </svg>
  );
}

function ExerciseTrendSheet({
  exercise,
  unit,
  onClose,
}: {
  exercise: ClientProgressExercise | null;
  unit: LoadUnit;
  onClose: () => void;
}) {
  const t = useTranslations("Progress");
  const format = useFormatter();

  const formatDate = (localDate: string) =>
    format.dateTime(utcDate(localDate), { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <Sheet open={exercise !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        scrollable
        closeLabel={t("exerciseDetailClose")}
        className="mx-auto max-h-[85dvh] max-w-2xl rounded-t-2xl"
      >
        {exercise && (
          <div className="flex flex-col gap-5 pb-4">
            <SheetHeader className="pr-12">
              <SheetTitle>{t("exerciseDetailTitle", { name: exercise.exerciseName })}</SheetTitle>
              <SheetDescription>
                {t("sessionsLogged", { count: exercise.sessionCount })}
              </SheetDescription>
            </SheetHeader>

            <dl className="grid grid-cols-2 gap-2.5 px-4 sm:grid-cols-3">
              <div className="bg-surface-raised flex flex-col gap-0.5 rounded-xl p-3">
                <dt className="text-muted-foreground text-sm">{t("exerciseDetailBestSet")}</dt>
                <dd className="text-base font-bold tabular-nums">
                  {exercise.bestLoadKg === 0
                    ? t("repsOnlyValue", { reps: exercise.bestLoadReps })
                    : t("loadRepsValue", {
                        load: formatLoad(format, exercise.bestLoadKg, unit),
                        reps: exercise.bestLoadReps,
                      })}
                </dd>
              </div>
              <div className="bg-surface-raised flex flex-col gap-0.5 rounded-xl p-3">
                <dt className="text-muted-foreground text-sm">{t("exerciseDetailBestE1rm")}</dt>
                <dd className="text-pr text-base font-bold tabular-nums">
                  {exercise.bestE1rmKg !== null
                    ? formatLoad(format, exercise.bestE1rmKg, unit)
                    : t("emptyValue")}
                </dd>
              </div>
              <div className="bg-surface-raised col-span-2 flex flex-col gap-0.5 rounded-xl p-3 sm:col-span-1">
                <dt className="text-muted-foreground text-sm">{t("exerciseDetailBestReps")}</dt>
                <dd className="text-base font-bold tabular-nums">
                  {t("repsOnlyValue", { reps: exercise.bestReps })}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2 px-4">
              <h3 className="text-sm font-semibold">{t("exerciseDetailSessions")}</h3>
              <ul className="divide-border divide-y rounded-xl border">
                {exercise.points.toReversed().map((point, index) => (
                  <li
                    key={`${point.localDate}-${index}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm tabular-nums"
                  >
                    <span className="text-muted-foreground">{formatDate(point.localDate)}</span>
                    <span className="font-medium">
                      {point.bestLoadKg === 0
                        ? t("repsOnlyValue", { reps: point.bestReps })
                        : t("loadRepsValue", {
                            load: formatLoad(format, point.bestLoadKg, unit),
                            reps: point.bestLoadReps,
                          })}
                    </span>
                    {point.bestE1rmKg !== null && (
                      <span className="text-pr font-semibold">
                        {formatLoad(format, point.bestE1rmKg, unit)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
