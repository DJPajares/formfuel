"use client";

import {
  categoriesOf,
  isMuscle,
  type LoadUnit,
  type Muscle,
  type PersonalRecord,
  sessionComparison,
  sessionVolumeKg,
  setsBefore,
  type ShareWorkoutData,
  withCategories,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { MessageSquarePlus, Share2, Sparkles, TrendingUp, Trophy } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { PostWorkoutRefuelCard } from "@/components/fuel-menu";
import { NoteSheet } from "@/components/live/note-sheet";
import { ShareStudioSheet } from "@/components/share-studio";
import { LoadingState } from "@/components/states";
import { Ring, RingNumber } from "@/components/summary";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatLoad, formatVolume } from "@/lib/format";
import { FADE_UP_ITEM, STAGGER_CONTAINER } from "@/lib/motion";
import { db } from "@/lib/offline/db";
import { localPreviousSets } from "@/lib/offline/workout";
import type { WorkoutDay } from "@/lib/workout-day";

/**
 * The summary after finishing a workout (PRD §9.1, §11): time, sets done of planned, volume and
 * new PRs. Read from this device, so it shows offline and after a reload.
 */
export function WorkoutSummary({
  clientId,
  unit,
  day,
  sessionId,
  todayHref,
}: {
  clientId: string;
  unit: LoadUnit;
  day: WorkoutDay;
  sessionId: string;
  todayHref: string;
}) {
  const t = useTranslations("Live");
  const tShare = useTranslations("ShareStudio");
  const format = useFormatter();
  const [noteOpen, setNoteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  // undefined while loading; null when the session isn't on this device.
  const session = useLiveQuery(
    async () => (await db.workoutSessions.get(sessionId)) ?? null,
    [sessionId],
  );
  const sessionNotes = useLiveQuery(
    async () =>
      (await db.notes.where({ subjectId: sessionId }).toArray()).filter(
        (row) =>
          row.clientId === clientId && row.deletedAt === null && row.subjectPosition === null,
      ).length,
    [clientId, sessionId],
  );
  const sets = useLiveQuery(
    async () =>
      (await db.loggedSets.where({ sessionId }).toArray())
        .filter((row) => row.clientId === clientId && row.deletedAt === null)
        .toSorted((a, b) => a.exercisePosition - b.exercisePosition || a.position - b.position),
    [clientId, sessionId],
  );
  const loggedExerciseIds = sets ? [...new Set(sets.map((set) => set.exerciseId))] : [];
  const loggedExerciseKey = loggedExerciseIds.join(",");
  const localPrev = useLiveQuery(
    async () =>
      loggedExerciseIds.length > 0 ? localPreviousSets(clientId, loggedExerciseIds) : [],
    [clientId, loggedExerciseKey],
  );

  // The page was showing the workout: focus moves to the title once, for keyboards and screen
  // readers. A stable callback, so a re-render never pulls focus back.
  const focusTitle = useCallback((node: HTMLHeadingElement | null) => node?.focus(), []);

  if (session === undefined || !sets) return <LoadingState rows={3} />;
  // Not a finished session of this day for this user on this device (an old link, another
  // account).
  if (
    !session ||
    session.clientId !== clientId ||
    session.completedAt === null ||
    session.planDayId !== day.dayId
  ) {
    return (
      <main id="main" className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 p-4">
        <EmptyState
          icon={Trophy}
          title={t("summaryMissingTitle")}
          description={t("summaryMissingBody")}
          action={
            <Link
              href={todayHref}
              replace
              className={buttonVariants({ className: "h-12 w-full md:w-auto md:px-8" })}
            >
              {t("backToToday")}
            </Link>
          }
        />
      </main>
    );
  }

  // Worked out at finish. None when the day was saved on this device before the server sent best
  // sets: comparing against this device's sessions alone could claim a PR that isn't one.
  const canCompare = Array.isArray(session.prs);
  const records = session.prs ?? [];
  const byExercise = new Map<string, PersonalRecord[]>();
  for (const record of records) {
    byExercise.set(record.exerciseId, [...(byExercise.get(record.exerciseId) ?? []), record]);
  }

  const planned = day.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  const minutes = Math.max(
    1,
    Math.round(
      (Date.parse(session.completedAt ?? session.updatedAt) - Date.parse(session.startedAt)) /
        60_000,
    ),
  );
  const duration =
    minutes < 60
      ? t("durationMinutes", { minutes })
      : t("durationHours", {
          hours: Math.floor(minutes / 60),
          minutes: minutes % 60,
        });

  // Names of every exercise a set might have been logged as (planned or swapped in).
  const exerciseName = (id: string) =>
    day.exercises.find((ex) => ex.exerciseId === id)?.name ??
    Object.values(session.swaps ?? {}).find((alt) => alt?.id === id)?.name ??
    day.exercises.flatMap((ex) => ex.alternatives ?? []).find((alt) => alt.id === id)?.name ??
    t("untitled");

  const load = (kg: number) => formatLoad(format, kg, unit);
  const reps = (count: number) => t("prRepsValue", { reps: count });
  const describe = (record: PersonalRecord, list: readonly PersonalRecord[]) => {
    const set = t("prSet", { load: load(record.loadKg), reps: record.reps });
    switch (record.kind) {
      case "load":
        return { label: t("prLoad"), value: set, detail: null, previous: load(record.previous) };
      case "e1rm": {
        // The set is named once when it also set the heaviest load.
        const sameSet = list.some(
          (other) =>
            other.kind === "load" && other.loadKg === record.loadKg && other.reps === record.reps,
        );
        return {
          label: t("prE1rm"),
          value: load(record.value),
          detail: sameSet ? null : set,
          previous: load(record.previous),
        };
      }
      case "reps":
        return {
          label:
            record.loadKg === 0
              ? t("prRepsBodyweight")
              : t("prReps", { load: load(record.loadKg) }),
          value: reps(record.value),
          detail: null,
          previous: reps(record.previous),
        };
    }
  };

  const milestoneCount = session.milestone ?? null;
  const categories = categoriesOf(day.exercises, sets);
  const currentRecordSets = withCategories(sets, categories);
  const previousRecordSets = withCategories(
    setsBefore([...day.previousSets, ...(localPrev ?? [])], session),
    categories,
  );
  const comparison = sessionComparison({
    currentSets: currentRecordSets,
    previousSets: previousRecordSets,
  });
  const volumeKg = sessionVolumeKg(currentRecordSets);
  const volume = formatVolume(format, volumeKg, unit);
  const stats = [
    { label: t("summaryDuration"), value: duration, highlight: false },
    {
      label: t("summaryPrsStat"),
      value: canCompare ? format.number(records.length) : t("summaryPrsUnavailable"),
      highlight: canCompare && records.length > 0,
    },
  ];

  // Collect muscles from exercises logged (falling back to planned exercises so the map is never empty).
  const workedIds = new Set(sets.map((s) => s.exerciseId));
  const matchedExercises = day.exercises.filter((ex) => workedIds.has(ex.exerciseId));
  const muscleSource = matchedExercises.length > 0 ? matchedExercises : day.exercises;
  const primarySet = new Set<Muscle>();
  const secondarySet = new Set<Muscle>();
  for (const ex of muscleSource) {
    for (const muscle of ex.primaryMuscles) if (isMuscle(muscle)) primarySet.add(muscle);
    for (const muscle of ex.secondaryMuscles ?? []) if (isMuscle(muscle)) secondarySet.add(muscle);
  }
  for (const muscle of primarySet) secondarySet.delete(muscle);

  const exerciseGroups = new Map<
    string,
    { name: string; sets: number; topLoadKg: number; topReps: number }
  >();
  for (const s of sets) {
    const existing = exerciseGroups.get(s.exerciseId) ?? {
      name: exerciseName(s.exerciseId),
      sets: 0,
      topLoadKg: 0,
      topReps: 0,
    };
    existing.sets += 1;
    if (
      s.setType !== "warmup" &&
      (s.loadKg > existing.topLoadKg ||
        (s.loadKg === existing.topLoadKg && s.reps > existing.topReps))
    ) {
      existing.topLoadKg = s.loadKg;
      existing.topReps = s.reps;
    }
    exerciseGroups.set(s.exerciseId, existing);
  }

  const sharePayload: ShareWorkoutData = {
    kind: "workout",
    title: day.title,
    localDate: session.localDate,
    durationMinutes: minutes,
    setsCompleted: sets.length,
    volumeKg,
    unit,
    primaryMuscles: [...primarySet],
    secondaryMuscles: [...secondarySet],
    exercises: [...exerciseGroups.values()].map((g) => ({
      name: g.name,
      sets: g.sets,
      topSetLabel:
        g.topLoadKg > 0 && g.topReps > 0
          ? tShare("prSet", { load: load(g.topLoadKg), reps: g.topReps })
          : undefined,
    })),
    prs: records.map((r) => ({
      exerciseName: exerciseName(r.exerciseId),
      detail: describe(r, byExercise.get(r.exerciseId) ?? [r]).value,
    })),
  };

  return (
    <div className="relative flex min-h-dvh flex-col">
      <m.main
        id="main"
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4 pt-[calc(1.5rem+env(safe-area-inset-top))] md:px-6 md:pb-6"
      >
        <m.header variants={FADE_UP_ITEM} className="flex flex-col items-start gap-1 pb-2">
          <h1
            id="summary-title"
            tabIndex={-1}
            ref={focusTitle}
            className="text-4xl leading-tight font-bold tracking-tight outline-none"
          >
            {t("summaryTitle")}
          </h1>
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
            {day.title}
            {milestoneCount !== null && (
              <span className="text-pr inline-flex items-center gap-1.5 font-semibold tabular-nums">
                <Sparkles className="size-4" aria-hidden="true" />
                {t("summaryMilestoneBadge", { count: milestoneCount })}
              </span>
            )}
          </p>
        </m.header>

        <m.section
          variants={FADE_UP_ITEM}
          aria-label={t("summaryStats")}
          className="summary-card flex flex-wrap items-center gap-x-6 gap-y-4 md:p-6"
        >
          <Ring value={planned > 0 ? sets.length / planned : 0} size={120} tone="success">
            <RingNumber
              value={format.number(sets.length)}
              label={t("summarySetsOf", { total: planned })}
            />
          </Ring>
          <div className="flex min-w-0 flex-1 basis-40 flex-col items-start gap-1">
            <span className="text-4xl leading-none font-bold tracking-tight tabular-nums md:text-5xl">
              {volume}
            </span>
            <span className="text-muted-foreground text-base">{t("summaryVolumeLabel")}</span>
            {comparison && comparison.previousVolumeKg > 0 && (
              <span
                className={
                  comparison.volumeDeltaKg > 0
                    ? "text-success text-base font-semibold tabular-nums"
                    : "text-muted-foreground text-base tabular-nums"
                }
              >
                {comparison.volumeDeltaKg > 0
                  ? comparison.volumeDeltaPercent !== null
                    ? t("summaryVolumeUp", {
                        delta: formatVolume(format, comparison.volumeDeltaKg, unit),
                        percent: format.number(comparison.volumeDeltaPercent, {
                          maximumFractionDigits: 1,
                        }),
                      })
                    : t("summaryVolumeUpNoPercent", {
                        delta: formatVolume(format, comparison.volumeDeltaKg, unit),
                      })
                  : comparison.volumeDeltaKg === 0
                    ? t("summaryVolumeMatched")
                    : t("summaryVolumeLighter")}
              </span>
            )}
            {comparison && comparison.progressedExercises > 0 && (
              <span className="inline-flex items-start gap-1.5 text-base tabular-nums">
                <TrendingUp className="text-success mt-1 size-4 shrink-0" aria-hidden="true" />
                {t("summaryProgressed", {
                  progressed: comparison.progressedExercises,
                  total: comparison.comparedExercises,
                })}
              </span>
            )}
          </div>
        </m.section>

        <m.dl variants={FADE_UP_ITEM} className="grid grid-cols-2 gap-3">
          {stats.map((stat) => (
            <div key={stat.label} className="summary-card flex flex-col gap-1">
              <dt
                className={stat.highlight ? "text-pr text-base" : "text-muted-foreground text-base"}
              >
                {stat.label}
              </dt>
              <dd
                className={
                  stat.highlight
                    ? "text-pr text-3xl leading-tight font-bold tracking-tight tabular-nums"
                    : "text-3xl leading-tight font-bold tracking-tight tabular-nums"
                }
              >
                {stat.value}
              </dd>
            </div>
          ))}
        </m.dl>

        {/* How it went, for the coach, plus one-tap social sharing. */}
        <m.div variants={FADE_UP_ITEM} className="flex flex-wrap gap-2.5">
          <Button
            type="button"
            variant="secondary"
            className="h-12 flex-1 gap-2 rounded-full text-base md:flex-none md:px-6 lg:h-12"
            onClick={() => setShareOpen(true)}
          >
            <Share2 className="size-5" aria-hidden="true" />
            {tShare("button")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="h-12 flex-1 gap-2 rounded-full text-base md:flex-none md:px-6 lg:h-12"
            onClick={() => setNoteOpen(true)}
          >
            <MessageSquarePlus className="size-5" aria-hidden="true" />
            {t("sessionNoteButton", { count: sessionNotes ?? 0 })}
          </Button>
        </m.div>

        <m.div variants={FADE_UP_ITEM}>
          <PostWorkoutRefuelCard clientId={clientId} localDate={session.localDate} />
        </m.div>

        <m.section
          variants={FADE_UP_ITEM}
          aria-labelledby="prs-title"
          className="flex flex-col gap-3"
        >
          <h2 id="prs-title" className="flex items-center gap-2 text-lg font-semibold">
            <Trophy className="text-pr size-5" aria-hidden="true" />
            {t("prsTitle")}
          </h2>
          {records.length === 0 ? (
            <p className="text-muted-foreground text-base">
              {t(canCompare ? "prsNone" : "prsUnavailable")}
            </p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {[...byExercise].map(([exerciseId, list]) => (
                <li key={exerciseId} className="summary-card flex flex-col gap-2">
                  <h3 className="font-semibold">{exerciseName(exerciseId)}</h3>
                  <ul className="flex flex-col gap-2">
                    {list.map((record) => {
                      const line = describe(record, list);
                      return (
                        <li
                          key={`${record.kind}:${record.loadKg}`}
                          className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4"
                        >
                          <span className="text-base">{line.label}</span>
                          <span className="flex flex-col items-end text-right">
                            <span className="text-pr font-semibold tabular-nums">{line.value}</span>
                            {line.detail && (
                              <span className="text-muted-foreground text-base tabular-nums">
                                {line.detail}
                              </span>
                            )}
                            <span className="text-muted-foreground text-base tabular-nums">
                              {t("prPrevious", { value: line.previous })}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </m.section>
      </m.main>

      {/* Thumb zone, like live mode. */}
      <div className="bg-background/90 sticky bottom-0 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-3xl px-4 pt-2 pb-3 md:px-6">
          <Link
            href={todayHref}
            replace
            className={buttonVariants({
              className: "h-16 w-full rounded-full text-lg font-semibold lg:h-16",
            })}
          >
            {t("summaryDone")}
          </Link>
        </div>
      </div>
      <NoteSheet
        open={noteOpen}
        onOpenChange={setNoteOpen}
        clientId={clientId}
        sessionId={session.id}
        exercisePosition={null}
        title={day.title}
      />
      <ShareStudioSheet open={shareOpen} onOpenChange={setShareOpen} payload={sharePayload} />
    </div>
  );
}
