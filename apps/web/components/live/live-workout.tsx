"use client";

import {
  latestSetsByExercise,
  nextFocus,
  prefillSet,
  type SetValues,
  toLocalDateString,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight, Dumbbell, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorNotice } from "@/components/error-notice";
import { ExerciseDemo } from "@/components/exercise-demo";
import { SetRow } from "@/components/live/set-row";
import { useMe } from "@/components/me-provider";
import { MuscleDiagram } from "@/components/muscle-indicator";
import { ErrorState, LoadingState } from "@/components/states";
import { SyncStatus, type SyncState, useOnline } from "@/components/sync-status";
import { Button, buttonVariants } from "@/components/ui/button";
import { db, type LocalLoggedSet, type LocalWorkoutSession } from "@/lib/offline/db";
import {
  activeSession,
  completeSet,
  discardSession,
  finishSession,
  localPreviousSets,
  setFocus,
  startSession,
  undoSet,
  updateSet,
} from "@/lib/offline/workout";
import { SUPABASE_URL } from "@/lib/supabase/env";
import { type DayLoad, loadWorkoutDay, type WorkoutDay } from "@/lib/workout-day";
import { cn } from "@/lib/utils";

const TODAY_HREF = "/today";
const IMAGE_BUCKET = "formfuel-exercise-images";

/** Keeps the screen on while live mode is showing, where the browser allows (#6 spike). */
function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (cancelled) void lock.release();
      } catch {
        // Not allowed here (battery saver, old iOS): the screen just follows its own timeout.
      }
    };
    void request();
    // The browser releases the lock when the page is hidden; take it again on return.
    document.addEventListener("visibilitychange", request);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);
}

function useSyncState(clientId: string): SyncState {
  const online = useOnline();
  const pending = useLiveQuery(() => db.outbox.where({ clientId }).count(), [clientId]) ?? 0;
  if (!online) return "offline";
  return pending > 0 ? "pending" : "synced";
}

/** Live workout mode for one plan day (PRD §9.1): `/workout/[dayId]`. */
export function LiveWorkout({ dayId }: { dayId: string }) {
  const { state } = useMe();
  if (state.kind !== "ready") return <LoadingState />;
  return (
    <LiveWorkoutFor
      key={`${state.me.id}:${dayId}`}
      clientId={state.me.id}
      unit={state.me.unitPreference}
      dayId={dayId}
    />
  );
}

function LiveWorkoutFor({
  clientId,
  unit,
  dayId,
}: {
  clientId: string;
  unit: "kg" | "lb";
  dayId: string;
}) {
  const t = useTranslations("Live");
  const [load, setLoad] = useState<DayLoad | null>(null);
  useWakeLock();

  useEffect(() => {
    let active = true;
    void loadWorkoutDay(clientId, dayId).then((next) => {
      if (active) setLoad(next);
    });
    return () => {
      active = false;
    };
  }, [clientId, dayId]);

  // undefined while loading; null when there is no unfinished session.
  const session = useLiveQuery(async () => (await activeSession(clientId)) ?? null, [clientId]);

  if (load === null || session === undefined) return <LoadingState rows={3} />;
  if (load.kind === "notFound") {
    return (
      <Frame>
        <EmptyState
          icon={Dumbbell}
          title={t("notFoundTitle")}
          description={t("notFoundBody")}
          action={<BackToToday />}
        />
      </Frame>
    );
  }
  if (load.kind === "failed") {
    return (
      <Frame>
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => {
            setLoad(null);
            void loadWorkoutDay(clientId, dayId).then(setLoad);
          }}
        />
        <BackToToday />
      </Frame>
    );
  }
  if (session && session.planDayId !== dayId) {
    return <OtherSessionInProgress session={session} />;
  }
  if (load.day.exercises.length === 0) {
    return (
      <Frame>
        <EmptyState
          icon={Dumbbell}
          title={t("emptyDayTitle")}
          description={t("emptyDayBody")}
          action={<BackToToday />}
        />
      </Frame>
    );
  }
  return <Session clientId={clientId} unit={unit} day={load.day} session={session} />;
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 pt-[calc(1rem+env(safe-area-inset-top))] outline-none"
    >
      {children}
    </main>
  );
}

function BackToToday() {
  const t = useTranslations("Live");
  return (
    <Link
      href={TODAY_HREF}
      className={buttonVariants({ variant: "outline", className: "h-12 w-full md:w-auto" })}
    >
      {t("backToToday")}
    </Link>
  );
}

/** A session for another day is still open: resume it, or finish it first. */
function OtherSessionInProgress({ session }: { session: LocalWorkoutSession }) {
  const t = useTranslations("Live");
  const [finishing, setFinishing] = useState(false);
  return (
    <Frame>
      <EmptyState
        icon={Dumbbell}
        title={t("otherTitle")}
        description={t("otherBody", { title: session.planDayTitle ?? t("untitled") })}
        action={
          <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row">
            {session.planDayId && (
              <Link
                href={`/workout/${session.planDayId}`}
                className={buttonVariants({ className: "h-12 w-full md:w-auto md:px-6" })}
              >
                {t("resumeOther")}
              </Link>
            )}
            <Button
              type="button"
              variant="outline"
              className="h-12 w-full md:w-auto"
              disabled={finishing}
              onClick={() => {
                setFinishing(true);
                // The live query then shows this day, ready to start.
                void finishSession(session);
              }}
            >
              {t("finishOther")}
            </Button>
          </div>
        }
      />
    </Frame>
  );
}

const setKey = (exercisePosition: number, position: number) => `${exercisePosition}:${position}`;

function Session({
  clientId,
  unit,
  day,
  session,
}: {
  clientId: string;
  unit: "kg" | "lb";
  day: WorkoutDay;
  session: LocalWorkoutSession | null;
}) {
  const t = useTranslations("Live");
  const router = useRouter();
  const syncState = useSyncState(clientId);
  const [startFailed, setStartFailed] = useState(false);
  // The bottom bar asks before finishing early, or before leaving a workout with sets logged.
  const [confirm, setConfirm] = useState<"finish" | "leave" | null>(null);
  // Values changed on sets not done yet; done sets keep theirs in the store.
  const [drafts, setDrafts] = useState<Record<string, SetValues>>({});

  // Set while starting (once, even when effects run twice) and while leaving, so finishing or
  // leaving never starts a new session as the old one closes.
  const busy = useRef(false);

  // Opening a day starts its session, so the first set is one tap away.
  useEffect(() => {
    if (session !== null || busy.current) return;
    busy.current = true;
    void startSession(
      clientId,
      { assignmentId: day.assignmentId, dayId: day.dayId, title: day.title },
      toLocalDateString(),
    )
      .catch(() => setStartFailed(true))
      .finally(() => {
        busy.current = false;
      });
  }, [clientId, day, session]);

  const sessionId = session?.id ?? null;
  const logged = useLiveQuery(
    async () =>
      sessionId
        ? (await db.loggedSets.where({ sessionId }).toArray()).filter(
            (row) => row.clientId === clientId,
          )
        : [],
    [clientId, sessionId],
  );
  const exerciseIds = useMemo(() => day.exercises.map((ex) => ex.exerciseId), [day]);
  const localPrevious = useLiveQuery(
    () => localPreviousSets(clientId, exerciseIds),
    [clientId, exerciseIds],
  );

  const previous = useMemo(
    () => latestSetsByExercise([...day.previousSets, ...(localPrevious ?? [])]),
    [day.previousSets, localPrevious],
  );

  // When the exercise changes (auto-advance or Previous/Next), bring its name into view.
  const shownFocus = session ? session.focus : null;
  const firstFocus = useRef(true);
  useEffect(() => {
    if (shownFocus === null) return;
    if (firstFocus.current) {
      firstFocus.current = false;
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document
      .getElementById("exercise-top")
      ?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [shownFocus]);

  if (startFailed) {
    return (
      <Frame>
        <ErrorNotice>{t("startFailed")}</ErrorNotice>
        <BackToToday />
      </Frame>
    );
  }
  if (!session || !logged) return <LoadingState rows={3} />;

  const byKey = new Map<string, LocalLoggedSet>();
  for (const row of logged) byKey.set(setKey(row.exercisePosition, row.position), row);
  const doneRow = (exercisePosition: number, position: number) => {
    const row = byKey.get(setKey(exercisePosition, position));
    return row && row.deletedAt === null ? row : undefined;
  };

  const focusExercises = day.exercises.map((ex) => ({
    supersetGroup: ex.supersetGroup,
    setCount: ex.sets.length,
    doneCount: ex.sets.filter((set) => doneRow(ex.position, set.position)).length,
  }));
  const totalSets = focusExercises.reduce((sum, ex) => sum + ex.setCount, 0);
  const doneSets = focusExercises.reduce((sum, ex) => sum + ex.doneCount, 0);
  const focus = Math.min(Math.max(0, session.focus), day.exercises.length - 1);
  const exercise = day.exercises[focus]!;
  const inSuperset = exercise.supersetGroup !== null;

  const valuesFor = (planned: (typeof exercise.sets)[number]): SetValues => {
    const row = doneRow(exercise.position, planned.position);
    if (row) return { reps: row.reps, loadKg: row.loadKg };
    return (
      drafts[setKey(exercise.position, planned.position)] ??
      prefillSet(planned, previous.get(exercise.exerciseId)?.get(planned.position))
    );
  };

  async function toggle(planned: (typeof exercise.sets)[number]) {
    const row = doneRow(exercise.position, planned.position);
    if (row) return undoSet(row);
    if (!(await completeSet(session!, exercise, planned, valuesFor(planned)))) return;
    // Move on: the next superset member, or the next exercise once this one is done.
    const after = focusExercises.map((ex, index) =>
      index === focus ? { ...ex, doneCount: ex.doneCount + 1 } : ex,
    );
    const next = nextFocus(after, focus);
    if (next !== focus) await setFocus(session!.id, next);
  }

  function change(planned: (typeof exercise.sets)[number], values: SetValues) {
    const row = doneRow(exercise.position, planned.position);
    if (row) void updateSet(row, values);
    else setDrafts((prev) => ({ ...prev, [setKey(exercise.position, planned.position)]: values }));
  }

  async function finish() {
    busy.current = true;
    await finishSession(session!);
    router.replace(TODAY_HREF);
  }

  async function leave() {
    busy.current = true;
    // Opened by mistake: nothing logged, so nothing is kept. Otherwise it waits to be resumed.
    if (doneSets === 0) await discardSession(session!);
    router.push(TODAY_HREF);
  }

  // Leaving with sets logged is a choice: finish, keep going, or leave it open for later.
  const close = () => (doneSets === 0 ? void leave() : setConfirm("leave"));

  // Working and drop sets are numbered; warm-ups aren't.
  const setNumbers = exercise.sets.reduce<(number | null)[]>((numbers, planned) => {
    const counted = numbers.filter((n) => n !== null).length;
    return [...numbers, planned.setType === "warmup" ? null : counted + 1];
  }, []);
  const imageUrl =
    exercise.imagePath && SUPABASE_URL
      ? `${SUPABASE_URL}/storage/v1/object/public/${IMAGE_BUCKET}/${exercise.imagePath}`
      : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-background/95 sticky top-0 z-20 border-b pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-2 py-1 md:px-4">
          <Button
            type="button"
            variant="ghost"
            className="size-12 shrink-0"
            aria-label={t("close")}
            onClick={close}
          >
            <X className="size-6" aria-hidden="true" />
          </Button>
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="truncate font-semibold">{day.title}</h1>
            <p className="text-muted-foreground text-sm tabular-nums">
              {t("progress", { done: doneSets, total: totalSets })}
            </p>
          </div>
          <SyncStatus state={syncState} className="shrink-0 text-right" />
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none md:px-6"
      >
        {/* Announces the exercise when it changes; the first one is the page itself. */}
        <p className="sr-only" aria-live="polite">
          {t("nowShowing", {
            number: focus + 1,
            count: day.exercises.length,
            name: exercise.name,
          })}
        </p>
        <section
          id="exercise-top"
          aria-labelledby="exercise-name"
          className="grid scroll-mt-20 gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-6"
        >
          <div className="flex flex-col gap-3">
            <p className="text-muted-foreground text-sm font-medium">
              {t(inSuperset ? "exerciseOfSuperset" : "exerciseOf", {
                number: focus + 1,
                count: day.exercises.length,
              })}
            </p>
            <h2 id="exercise-name" className="text-2xl font-semibold tracking-tight">
              {exercise.name}
            </h2>
            <ExerciseVisual
              key={exercise.exerciseId}
              imageUrl={imageUrl}
              name={exercise.name}
              muscles={exercise.primaryMuscles}
            />
            {exercise.cues.length > 0 && (
              <ul
                aria-label={t("cues")}
                className="text-muted-foreground flex list-disc flex-col gap-1 pl-5 text-base md:text-sm"
              >
                {exercise.cues.map((cue) => (
                  <li key={cue}>{cue}</li>
                ))}
              </ul>
            )}
            <ExerciseDemo
              name={exercise.name}
              videoUrl={exercise.videoUrl}
              buttonClassName="h-12 lg:h-12"
            />
          </div>

          <ol aria-label={t("sets", { name: exercise.name })} className="flex flex-col gap-3">
            {exercise.sets.map((planned, index) => {
              const done = Boolean(doneRow(exercise.position, planned.position));
              return (
                <SetRow
                  key={setKey(exercise.position, planned.position)}
                  number={setNumbers[index] ?? null}
                  planned={planned}
                  values={valuesFor(planned)}
                  done={done}
                  unit={unit}
                  onChange={(values) => change(planned, values)}
                  onToggle={() => void toggle(planned)}
                />
              );
            })}
          </ol>
        </section>
      </main>

      {/* Thumb zone: moving between exercises and finishing. */}
      <nav
        aria-label={t("exerciseNav")}
        className="bg-background/95 fixed inset-x-0 bottom-0 z-20 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-3 md:px-6">
          {confirm ? (
            <>
              <p className="text-base font-medium md:text-sm" aria-live="polite">
                {confirm === "leave"
                  ? t("leavePrompt", { done: doneSets, total: totalSets })
                  : t("finishEarly", { done: doneSets, total: totalSets })}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-12"
                  onClick={() => setConfirm(null)}
                >
                  {t("keepGoing")}
                </Button>
                <Button type="button" className="h-12" onClick={() => void finish()}>
                  {t("finishAnyway")}
                </Button>
              </div>
              {confirm === "leave" && (
                <Button type="button" variant="ghost" className="h-12" onClick={() => void leave()}>
                  {t("leaveForNow")}
                </Button>
              )}
            </>
          ) : (
            <div className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] gap-2 md:grid-cols-[auto_minmax(0,1fr)_auto]">
              <Button
                type="button"
                variant="outline"
                className="h-12 md:px-4"
                disabled={focus === 0}
                aria-label={t("previousExercise")}
                onClick={() => void setFocus(session.id, focus - 1)}
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
                <span className="hidden md:inline">{t("previous")}</span>
              </Button>
              <Button
                type="button"
                variant={doneSets === totalSets ? "default" : "secondary"}
                className="h-12"
                onClick={() => (doneSets === totalSets ? void finish() : setConfirm("finish"))}
              >
                {t("finish")}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-12 md:px-4"
                disabled={focus === day.exercises.length - 1}
                aria-label={t("nextExercise")}
                onClick={() => void setFocus(session.id, focus + 1)}
              >
                <span className="hidden md:inline">{t("next")}</span>
                <ChevronRight className="size-5" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      </nav>
    </div>
  );
}

/** The exercise image, or its muscle map when there is no image or it can't load (offline). */
function ExerciseVisual({
  imageUrl,
  name,
  muscles,
}: {
  imageUrl: string | null;
  name: string;
  muscles: string[];
}) {
  const [broken, setBroken] = useState(false);
  if (imageUrl && !broken) {
    return (
      // A plain img: the bucket is public and Next's optimizer can't run offline.
      // oxlint-disable-next-line nextjs/no-img-element
      <img
        src={imageUrl}
        alt={name}
        className="bg-surface aspect-[4/3] w-full max-w-sm rounded-xl border object-contain md:max-w-none"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <MuscleDiagram
      tags={muscles}
      className={cn("bg-surface w-full max-w-sm rounded-xl border p-2 md:max-w-none")}
    />
  );
}
