"use client";

import { type LoadUnit, type PersonalRecord, sessionVolumeKg } from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { MessageSquarePlus, Trophy } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { NoteSheet } from "@/components/live/note-sheet";
import { LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatLoad, formatVolume } from "@/lib/format";
import { db } from "@/lib/offline/db";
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
      <main id="main" className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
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

  const stats = [
    { label: t("summaryDuration"), value: duration },
    {
      label: t("summarySets"),
      value: t("summarySetsValue", { done: sets.length, total: planned }),
    },
    { label: t("summaryVolume"), value: formatVolume(format, sessionVolumeKg(sets), unit) },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <main
        id="main"
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-4 pt-[calc(1.5rem+env(safe-area-inset-top))] md:px-6 md:pb-6"
      >
        <header className="flex flex-col gap-1">
          <h1
            id="summary-title"
            tabIndex={-1}
            ref={focusTitle}
            className="text-3xl font-semibold tracking-tight outline-none"
          >
            {t("summaryTitle")}
          </h1>
          <p className="text-muted-foreground text-base md:text-sm">{day.title}</p>
        </header>

        <dl aria-label={t("summaryStats")} className="grid grid-cols-3 gap-2 md:gap-4">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="bg-surface flex flex-col gap-1 rounded-xl border p-3 md:p-4"
            >
              <dt className="text-muted-foreground text-sm">{stat.label}</dt>
              <dd className="text-lg font-semibold whitespace-nowrap tabular-nums md:text-2xl">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>

        {/* How it went, for the coach: one place for anything the sets don't say (PRD §15). */}
        <Button
          type="button"
          variant="outline"
          className="h-12 gap-2 md:self-start md:px-4"
          onClick={() => setNoteOpen(true)}
        >
          <MessageSquarePlus className="size-5" aria-hidden="true" />
          {t("sessionNoteButton", { count: sessionNotes ?? 0 })}
        </Button>

        <section aria-labelledby="prs-title" className="flex flex-col gap-3">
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
                  className="bg-surface flex flex-col gap-2 rounded-xl border p-4"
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
                            <span className="font-semibold tabular-nums">{line.value}</span>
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
        </section>
      </main>

      {/* Thumb zone, like live mode. */}
      <div className="bg-background/95 sticky bottom-0 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl px-4 py-3 md:justify-end md:px-6">
          <Link
            href={todayHref}
            replace
            className={buttonVariants({ className: "h-12 w-full md:w-auto md:px-8" })}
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
