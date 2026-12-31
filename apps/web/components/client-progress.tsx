"use client";

import {
  headlineOf,
  isMuscle,
  type LoadUnit,
  type ShareProgressData,
  toLocalDateString,
  trendOf,
} from "@formfuel/shared";
import { ArrowRight, Check, Dumbbell, Share2, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import {
  type ClientProgress,
  type ClientProgressExercise,
  fetchClientProgress,
} from "@/components/client-progress-data";
import { ClientSessions } from "@/components/client-sessions";
import { SubPageHeader } from "@/components/client-workspace";
import { EmptyState } from "@/components/empty-state";
import { isSolo, useMe } from "@/components/me-provider";
import { MuscleDiagram } from "@/components/muscle-indicator";
import { ShareStudioSheet } from "@/components/share-studio";
import { ErrorState, LoadingState } from "@/components/states";
import { CardHeading, MeterBar, TrendLine, WeekColumns } from "@/components/summary";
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
 * the last 12 weeks with streaks, this week's muscles, all-time bests with their trends (tap one for
 * its sessions), and the full workout history.
 */
export function ClientProgressView() {
  const t = useTranslations("Progress");
  const tShare = useTranslations("ShareStudio");
  const format = useFormatter();
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  const displayName = state.kind === "ready" ? state.me.displayName : "";
  const unit: LoadUnit = state.kind === "ready" ? state.me.unitPreference : "kg";
  const noCoach = state.kind === "ready" && !state.me.hasActiveCoach && !isSolo(state.me);

  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [selectedExercise, setSelectedExercise] = useState<ClientProgressExercise | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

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

  const sharePayload: ShareProgressData | null =
    load.kind === "ready" && load.data.totalWorkouts > 0
      ? {
          kind: "progress",
          totalWorkouts: load.data.totalWorkouts,
          currentStreak: load.data.streak.current,
          bestStreak: load.data.streak.best,
          weeks: load.data.weeks.map((w) => ({ completed: w.completed, target: w.target })),
          primaryMuscles: load.data.muscleSetsThisWeek
            .map((m) => m.muscle)
            .filter(isMuscle)
            .slice(0, 6),
          secondaryMuscles: load.data.muscleSetsThisWeek
            .map((m) => m.muscle)
            .filter(isMuscle)
            .slice(6),
          topPrs: load.data.exercises.slice(0, 3).map((ex) => {
            const headline = headlineOf(ex);
            return {
              exerciseName: ex.exerciseName,
              detail:
                headline === "reps"
                  ? t("repsOnlyValue", { reps: ex.bestReps })
                  : headline === "e1rm"
                    ? formatLoad(format, ex.bestE1rmKg ?? 0, unit)
                    : t("loadRepsValue", {
                        load: formatLoad(format, ex.bestLoadKg, unit),
                        reps: ex.bestLoadReps,
                      }),
            };
          }),
          unit,
        }
      : null;

  return (
    <div className="flex w-full flex-col gap-4 md:gap-6">
      <SubPageHeader
        title={t("pageTitle")}
        backHref="/profile"
        backLabel={t("backToProfile")}
        actions={
          sharePayload && (
            <Button
              type="button"
              variant="secondary"
              className="h-11 gap-2 rounded-full px-4 font-semibold"
              onClick={() => setShareOpen(true)}
            >
              <Share2 className="size-4" aria-hidden="true" />
              {tShare("button")}
            </Button>
          )
        }
      />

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
          description={t(noCoach ? "emptyBodyNoCoach" : "emptyBody")}
          action={
            <Link
              href={noCoach ? "/invite" : "/today"}
              className={buttonVariants({
                className: "h-12 w-full rounded-full md:w-auto md:px-6",
              })}
            >
              {t(noCoach ? "enterCoachCode" : "startTraining")}
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:gap-4 lg:grid-cols-2">
            <ConsistencyCard data={load.data} />
            <MuscleFocusCard muscleSets={load.data.muscleSetsThisWeek} />
          </div>

          <PersonalBests
            exercises={load.data.exercises}
            unit={unit}
            onSelect={setSelectedExercise}
          />

          <ClientSessions clientId={clientId} name={displayName} unit={unit} self />

          <ExerciseTrendSheet
            exercise={selectedExercise}
            unit={unit}
            onClose={() => setSelectedExercise(null)}
          />

          {sharePayload && (
            <ShareStudioSheet open={shareOpen} onOpenChange={setShareOpen} payload={sharePayload} />
          )}
        </>
      )}
    </div>
  );
}

/** One number of a card with what it counts under it. */
function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end">
      <dt className="text-muted-foreground text-sm leading-snug">{label}</dt>
      <dd className="text-3xl leading-tight font-bold tracking-tight tabular-nums">{value}</dd>
    </div>
  );
}

function ConsistencyCard({ data }: { data: ClientProgress }) {
  const t = useTranslations("Progress");
  const format = useFormatter();
  // Without a weekly target no week is over or under it.
  const hasTarget = data.weeks.some((week) => week.target !== null);
  const weekLabel = (week: ClientProgress["weeks"][number]) => {
    const date = format.dateTime(utcDate(week.weekStart), {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    return week.target
      ? t("weekCellTargetLabel", { date, completed: week.completed, target: week.target })
      : t("weekCellLabel", { date, completed: week.completed });
  };

  return (
    <section
      aria-labelledby="progress-consistency-heading"
      className="summary-card flex flex-col gap-4 md:p-6"
    >
      <CardHeading
        id="progress-consistency-heading"
        title={t("consistencyHeading")}
        note={t("consistencySubtitle")}
      />
      <dl className="grid grid-cols-3 gap-2">
        <Stat
          value={format.number(data.streak.current)}
          label={t("currentStreakLabel", { count: data.streak.current })}
        />
        <Stat
          value={format.number(data.streak.best)}
          label={t("bestStreakLabel", { count: data.streak.best })}
        />
        <Stat
          value={format.number(data.totalWorkouts)}
          label={t("totalWorkoutsLabel", { count: data.totalWorkouts })}
        />
      </dl>
      <div className="flex flex-1 flex-col justify-end gap-3">
        <WeekColumns
          weeks={data.weeks}
          label={format.list(data.weeks.map(weekLabel), { type: "unit" })}
          className="h-32 lg:h-44"
        />
        {hasTarget && (
          <div
            className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"
            aria-hidden="true"
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="bg-primary text-primary-foreground grid size-4 place-items-center rounded-sm">
                <Check className="size-3" strokeWidth={3} />
              </span>
              {t("weekLegendMet")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="bg-primary/50 size-4 rounded-sm" />
              {t("weekLegendUnder")}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

function MuscleFocusCard({ muscleSets }: { muscleSets: { muscle: string; sets: number }[] }) {
  const t = useTranslations("Progress");
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
  const topMuscles = muscleSets.slice(0, 6);
  const maxSets = Math.max(1, ...topMuscles.map((m) => m.sets));

  return (
    <section
      aria-labelledby="progress-muscle-heading"
      className="summary-card flex flex-col gap-4 md:p-6"
    >
      <CardHeading
        id="progress-muscle-heading"
        title={t("muscleHeading")}
        note={topMuscles.length > 0 ? t("muscleSubtitle") : undefined}
      />
      {topMuscles.length === 0 ? (
        <p className="text-muted-foreground">{t("muscleEmpty")}</p>
      ) : (
        <>
          <MuscleDiagram
            tags={muscleSets.map((m) => m.muscle)}
            texture
            className="mx-auto w-58 md:w-68"
          />
          <ul className="grid grid-cols-2 gap-x-5 gap-y-3">
            {topMuscles.map(({ muscle, sets }) => (
              <li key={muscle} className="min-w-0">
                <MeterBar
                  label={isMuscle(muscle) ? tMuscle(muscle) : muscle}
                  note={format.number(sets)}
                  value={sets / maxSets}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** How many bests show before "Show all". */
const FIRST_BESTS = 6;

function PersonalBests({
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
  const [all, setAll] = useState(false);
  const shown = all ? exercises : exercises.slice(0, FIRST_BESTS);

  return (
    <section
      id="prs"
      aria-labelledby="progress-prs-heading"
      className="flex scroll-mt-4 flex-col gap-3"
    >
      <div className="flex flex-col gap-0.5 px-1">
        <h2 id="progress-prs-heading" className="text-lg font-semibold tracking-tight">
          {t("prWallHeading")}
        </h2>
        <p className="text-muted-foreground text-sm">
          {t(exercises.length === 0 ? "prWallEmpty" : "prWallSubtitle")}
        </p>
      </div>

      {shown.length > 0 && (
        <ul id="progress-bests" className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          {shown.map((ex) => {
            const headline = headlineOf(ex);
            const value =
              headline === "reps"
                ? t("repsOnlyValue", { reps: ex.bestReps })
                : headline === "e1rm"
                  ? formatLoad(format, ex.bestE1rmKg ?? 0, unit)
                  : t("loadRepsValue", {
                      load: formatLoad(format, ex.bestLoadKg, unit),
                      reps: ex.bestLoadReps,
                    });
            return (
              <li key={ex.exerciseId}>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onSelect(ex)}
                  className="bg-surface hover:bg-surface-raised dark:hover:bg-surface-raised flex h-full rounded-[1.625rem] p-4.5 w-full flex-col items-stretch justify-start gap-0 text-left font-normal whitespace-normal"
                >
                  <span className="text-muted-foreground line-clamp-2 text-sm leading-snug">
                    {ex.exerciseName}
                  </span>
                  <span className="text-2xl leading-tight font-bold tracking-tight tabular-nums md:text-3xl">
                    {value}
                  </span>
                  {/* `size-full`: a button draws any other svg as a small icon. */}
                  <span className="mt-auto block h-15 pt-3">
                    <TrendLine values={trendOf(ex).slice(-8)} className="size-full" />
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {exercises.length > FIRST_BESTS && (
        <Button
          type="button"
          variant="secondary"
          className="h-11 self-center rounded-full px-5 font-semibold"
          aria-expanded={all}
          aria-controls="progress-bests"
          onClick={() => setAll((value) => !value)}
        >
          {all ? t("showFewer") : t("showAll", { count: exercises.length })}
        </Button>
      )}
    </section>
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
              <SheetTitle className="text-2xl font-bold tracking-tight">
                {t("exerciseDetailTitle", { name: exercise.exerciseName })}
              </SheetTitle>
              <SheetDescription>
                {t("sessionsLogged", { count: exercise.sessionCount })}
              </SheetDescription>
            </SheetHeader>

            <div className="px-4 empty:hidden">
              <TrendLine values={trendOf(exercise)} className="h-24" />
            </div>

            <dl className="grid grid-cols-2 gap-2.5 px-4 sm:grid-cols-3">
              <div className="bg-surface flex flex-col gap-0.5 rounded-2xl p-3.5">
                <dt className="text-muted-foreground text-sm">{t("exerciseDetailBestSet")}</dt>
                <dd className="text-lg font-bold tabular-nums">
                  {exercise.bestLoadKg === 0
                    ? t("repsOnlyValue", { reps: exercise.bestLoadReps })
                    : t("loadRepsValue", {
                        load: formatLoad(format, exercise.bestLoadKg, unit),
                        reps: exercise.bestLoadReps,
                      })}
                </dd>
              </div>
              <div className="bg-surface flex flex-col gap-0.5 rounded-2xl p-3.5">
                <dt className="text-muted-foreground text-sm">{t("exerciseDetailBestE1rm")}</dt>
                <dd className="text-pr text-lg font-bold tabular-nums">
                  {exercise.bestE1rmKg !== null
                    ? formatLoad(format, exercise.bestE1rmKg, unit)
                    : t("emptyValue")}
                </dd>
              </div>
              <div className="bg-surface col-span-2 flex flex-col gap-0.5 rounded-2xl p-3.5 sm:col-span-1">
                <dt className="text-muted-foreground text-sm">{t("exerciseDetailBestReps")}</dt>
                <dd className="text-lg font-bold tabular-nums">
                  {t("repsOnlyValue", { reps: exercise.bestReps })}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2 px-4">
              <h3 className="text-lg font-semibold tracking-tight">
                {t("exerciseDetailSessions")}
              </h3>
              <ul className="divide-border divide-y">
                {exercise.points.toReversed().map((point, index) => (
                  <li
                    key={`${point.localDate}-${index}`}
                    className="flex items-center justify-between gap-3 py-2.5 text-base tabular-nums"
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
