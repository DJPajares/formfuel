"use client";

import {
  type LoadUnit,
  type PersonalRecord,
  sessionComparison,
  sessionVolumeKg,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, MessageSquarePlus, Sparkles, TrendingUp, Trophy } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { NoteSheet } from "@/components/live/note-sheet";
import { LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatLoad, formatVolume } from "@/lib/format";
import { FADE_UP_ITEM, SPRING_POP, STAGGER_CONTAINER } from "@/lib/motion";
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
  const format = useFormatter();
  const [noteOpen, setNoteOpen] = useState(false);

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
    Object.values(session.swaps ?? {}).find((alt) => alt.id === id)?.name ??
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
  const categoryByExerciseId = new Map(day.exercises.map((ex) => [ex.exerciseId, ex.category]));
  for (const set of sets) {
    if (!categoryByExerciseId.has(set.exerciseId) && set.swappedFromExerciseId) {
      const inherited = categoryByExerciseId.get(set.swappedFromExerciseId);
      if (inherited) categoryByExerciseId.set(set.exerciseId, inherited);
    }
  }
  const currentRecordSets = sets.map((set) => {
    const category = categoryByExerciseId.get(set.exerciseId);
    return category ? { ...set, category } : set;
  });
  // Merge server and local previous sets, excluding this session and anything completed at/after
  // this session started so reloads after sync never compare a session against itself.
  const startedMs = Date.parse(session.startedAt);
  const earlierSets = [...day.previousSets, ...(localPrev ?? [])].filter(
    (set) => set.sessionId !== sessionId && Date.parse(set.completedAt) < startedMs,
  );
  const latestSessionByExercise = new Map<string, { sessionId: string; completedMs: number }>();
  for (const set of earlierSets) {
    const ms = Date.parse(set.completedAt);
    const prev = latestSessionByExercise.get(set.exerciseId);
    if (!prev || ms > prev.completedMs) {
      latestSessionByExercise.set(set.exerciseId, { sessionId: set.sessionId, completedMs: ms });
    }
  }
  const seenPrevKeys = new Set<string>();
  const previousRecordSets = earlierSets
    .filter((set) => {
      if (latestSessionByExercise.get(set.exerciseId)?.sessionId !== set.sessionId) return false;
      const key = `${set.exerciseId}:${set.sessionId}:${set.position}`;
      if (seenPrevKeys.has(key)) return false;
      seenPrevKeys.add(key);
      return true;
    })
    .map((set) => {
      const category = categoryByExerciseId.get(set.exerciseId);
      return category ? { ...set, category } : set;
    });
  const comparison = sessionComparison({
    currentSets: currentRecordSets,
    previousSets: previousRecordSets,
  });
  const volume = formatVolume(format, sessionVolumeKg(currentRecordSets), unit);
  const stats = [
    { label: t("summaryDuration"), value: duration, highlight: false },
    {
      label: t("summarySets"),
      value: t("summarySetsValue", { done: sets.length, total: planned }),
      highlight: false,
    },
    {
      label: t("summaryPrsStat"),
      value: canCompare ? format.number(records.length) : t("summaryPrsUnavailable"),
      highlight: canCompare && records.length > 0,
    },
  ];

  return (
    <div className="relative flex min-h-dvh flex-col">
      <div
        aria-hidden="true"
        className="from-primary/10 via-success/5 pointer-events-none fixed inset-x-0 top-0 h-56 bg-gradient-to-b to-transparent"
      />
      <m.main
        id="main"
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 p-4 pt-[calc(1.5rem+env(safe-area-inset-top))] md:px-6 md:pb-6"
      >
        <m.header variants={FADE_UP_ITEM} className="flex flex-col items-start gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <m.span
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING_POP}
              className="bg-surface border-success/50 text-success inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold"
            >
              <Check className="size-4" strokeWidth={2.75} aria-hidden="true" />
              {t("summaryCompleteBadge")}
            </m.span>
            {milestoneCount !== null && milestoneCount !== undefined && (
              <span className="bg-pr/15 text-pr inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold tabular-nums">
                <Sparkles className="size-4" aria-hidden="true" />
                {t("summaryMilestoneBadge", { count: milestoneCount })}
              </span>
            )}
          </div>
          <h1
            id="summary-title"
            tabIndex={-1}
            ref={focusTitle}
            className="text-3xl font-bold tracking-tight outline-none"
          >
            {t("summaryTitle")}
          </h1>
          <p className="text-muted-foreground text-base md:text-sm">{day.title}</p>
        </m.header>

        {/* Hero Volume Card */}
        <m.section
          variants={FADE_UP_ITEM}
          aria-label={t("summaryVolume")}
          className="from-primary/10 to-surface border-primary/40 flex flex-col items-center gap-1.5 rounded-2xl border-2 bg-gradient-to-b p-5 text-center"
        >
          <span className="text-primary text-sm font-semibold tracking-wide uppercase">
            {t("summaryVolumeLabel")}
          </span>
          <span className="text-4xl font-bold tracking-tight tabular-nums md:text-5xl">
            {volume}
          </span>
          {comparison && comparison.previousVolumeKg > 0 && (
            <span
              className={
                comparison.volumeDeltaKg > 0
                  ? "bg-success/15 text-success inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-sm font-semibold tabular-nums"
                  : "text-muted-foreground text-sm font-medium tabular-nums"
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
          <span className="text-muted-foreground text-sm">{t("summaryVolumeNote")}</span>
          {comparison && comparison.progressedExercises > 0 && (
            <span className="bg-surface text-foreground mt-1 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium tabular-nums">
              <TrendingUp className="text-success size-4" aria-hidden="true" />
              {t("summaryProgressed", {
                progressed: comparison.progressedExercises,
                total: comparison.comparedExercises,
              })}
            </span>
          )}
        </m.section>

        <m.dl
          variants={FADE_UP_ITEM}
          aria-label={t("summaryStats")}
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:gap-4"
        >
          {stats.map((stat) => (
            <div
              key={stat.label}
              className={
                stat.highlight
                  ? "bg-surface border-pr/50 flex flex-col gap-1 rounded-2xl border-2 p-3.5 last:col-span-2 sm:last:col-span-1 md:p-4"
                  : "bg-surface flex flex-col gap-1 rounded-2xl border p-3.5 last:col-span-2 sm:last:col-span-1 md:p-4"
              }
            >
              <dt
                className={
                  stat.highlight
                    ? "text-pr text-sm font-semibold"
                    : "text-muted-foreground text-sm font-semibold"
                }
              >
                {stat.label}
              </dt>
              <dd
                className={
                  stat.highlight
                    ? "text-pr text-xl font-bold tabular-nums md:text-2xl"
                    : "text-xl font-bold tabular-nums md:text-2xl"
                }
              >
                {stat.value}
              </dd>
            </div>
          ))}
        </m.dl>

        {/* How it went, for the coach: one place for anything the sets don't say (PRD §15). */}
        <m.div variants={FADE_UP_ITEM}>
          <Button
            type="button"
            variant="outline"
            className="h-12 w-full gap-2 rounded-xl md:w-auto md:px-4"
            onClick={() => setNoteOpen(true)}
          >
            <MessageSquarePlus className="size-5" aria-hidden="true" />
            {t("sessionNoteButton", { count: sessionNotes ?? 0 })}
          </Button>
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
            <p className="text-muted-foreground text-base md:text-sm">
              {t(canCompare ? "prsNone" : "prsUnavailable")}
            </p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {[...byExercise].map(([exerciseId, list]) => (
                <li
                  key={exerciseId}
                  className="bg-surface border-pr/50 flex flex-col gap-2 rounded-2xl border-2 p-4"
                >
                  <h3 className="font-semibold">{exerciseName(exerciseId)}</h3>
                  <ul className="flex flex-col gap-2">
                    {list.map((record) => {
                      const line = describe(record, list);
                      return (
                        <li
                          key={`${record.kind}:${record.loadKg}`}
                          className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4"
                        >
                          <span className="text-base md:text-sm">{line.label}</span>
                          <span className="flex flex-col items-end text-right">
                            <span className="text-pr font-semibold tabular-nums">{line.value}</span>
                            {line.detail && (
                              <span className="text-muted-foreground text-base tabular-nums md:text-sm">
                                {line.detail}
                              </span>
                            )}
                            <span className="text-muted-foreground text-base tabular-nums md:text-sm">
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
      <div className="bg-background/90 sticky bottom-0 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1200px] px-4 py-3 md:justify-end md:px-6">
          <Link
            href={todayHref}
            replace
            className={buttonVariants({
              className: "h-14 w-full rounded-2xl text-base font-bold md:w-auto md:px-8",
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
    </div>
  );
}
