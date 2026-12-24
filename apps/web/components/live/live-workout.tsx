"use client";

import {
  EMPTY_GYM_SETS,
  formatDuration,
  isMuscle,
  learnAvailable,
  markNotAvailable,
  statusAt,
  latestSetsByExercise,
  loadBasisOf,
  prefillSetForSession,
  toDisplayLoad,
  setNumbersOf,
  type SetValues,
  stepAfterSet,
  supersetRangeOf,
  supersetRounds,
  supersetSlotsOf,
  swapsIn,
  toLocalDateString,
  trackingModeOf,
  valuesForMode,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  LayoutList,
  MessageSquarePlus,
  Play,
  RotateCcw,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorNotice } from "@/components/error-notice";
import { AvailableAtLine, gymNames } from "@/components/available-at";
import { hasExerciseDemo, InlineDemo } from "@/components/exercise-demo";
import { CuesSheet } from "@/components/live/cues-sheet";
import { NoteSheet } from "@/components/live/note-sheet";
import { ReadinessPulse } from "@/components/live/readiness-pulse";
import { RestBar, restClock } from "@/components/live/rest-bar";
import { ExerciseJump } from "@/components/live/exercise-jump";
import { SessionOverview } from "@/components/live/session-overview";
import { SetRow } from "@/components/live/set-row";
import { SupersetCard, type SupersetCardCell } from "@/components/live/superset-card";
import { SwapSheet } from "@/components/live/swap-sheet";
import { TrainingAtPicker } from "@/components/live/training-at";
import { WorkoutSummary } from "@/components/live/workout-summary";
import { useMe } from "@/components/me-provider";
import { MuscleDiagram } from "@/components/muscle-indicator";
import { ErrorState, LoadingState } from "@/components/states";
import { SyncStatus, type SyncState, useOnline } from "@/components/sync-status";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatLoad } from "@/lib/format";
import { SPRING_SNAPPY } from "@/lib/motion";
import { saveExerciseGyms, useAvailability, useTrainingAt } from "@/lib/offline/availability";
import { db, type LocalLoggedSet, type LocalWorkoutSession } from "@/lib/offline/db";
import { discardEmpty, watchWorkout } from "@/lib/offline/pull";
import { flushSyncQuick } from "@/lib/offline/sync";
import {
  activeSession,
  clearRest,
  completeSet,
  discardSession,
  extendRest,
  finishSession,
  localPreviousSets,
  restartSession,
  setFocus,
  setReadiness,
  skipPulse,
  startRest,
  startSession,
  swapExercise,
  undoSet,
  updateSet,
} from "@/lib/offline/workout";
import { unlockAudio } from "@/lib/rest-alert";
import { type DayLoad, loadWorkoutDay, type WorkoutDay } from "@/lib/workout-day";
import { SECTION_DOT, SECTION_TEXT, workoutGroups } from "@/components/workout-sections";
import { cn } from "@/lib/utils";
import { MuscleZoom } from "@/components/muscle-zoom";

const TODAY_HREF = "/today";
/** How long opening a workout waits to hear of one in progress on another device. */
const PULL_WAIT_MS = 1_500;

type LiveView = "overview" | "sets";
const liveViewKey = (sessionId: string) => `formfuel:live-view:${sessionId}`;

function readLiveView(sessionId: string | null, doneSets: number): LiveView {
  if (!sessionId) return "overview";
  try {
    const saved = window.sessionStorage.getItem(liveViewKey(sessionId));
    if (saved === "overview" || saved === "sets") return saved;
  } catch {
    // Private browsing or blocked storage: fall back to default.
  }
  return doneSets > 0 ? "sets" : "overview";
}

function writeLiveView(sessionId: string, view: LiveView) {
  try {
    window.sessionStorage.setItem(liveViewKey(sessionId), view);
  } catch {
    // Private browsing or blocked storage: keep state in memory.
  }
}

function clearLiveView(sessionId: string) {
  try {
    window.sessionStorage.removeItem(liveViewKey(sessionId));
  } catch {
    // Ignore storage errors.
  }
}

/** Keeps the screen on while live mode is showing, where the browser allows (#6 spike). */
function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !("wakeLock" in navigator)) return;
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
  }, [enabled]);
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
  // The session just finished here, whose summary shows until Done. It's in the URL too, so a
  // reload (or the phone dropping the page) brings the summary back, not a fresh workout.
  const [finished, setFinished] = useState(useSearchParams().get("summary"));
  const showSummary = (sessionId: string) => {
    // Outside the router: no request, so it works offline.
    window.history.replaceState(null, "", `?summary=${sessionId}`);
    setFinished(sessionId);
  };

  // Without a workout here, one may be in progress on the phone: starting another would split it.
  const [pulled, setPulled] = useState(false);
  // The workout this screen showed, to tell when another device closes it.
  const [shownId, setShownId] = useState<string | null>(null);
  // Closed from here: the screen is on its way out.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    let active = true;
    const stop = watchWorkout(clientId, () => active && setPulled(true), PULL_WAIT_MS);
    return () => {
      active = false;
      stop();
      // A page left behind keeps its state, so start over when it shows again.
      setPulled(false);
      setShownId(null);
      setLeaving(false);
    };
  }, [clientId]);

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
  if (session && session.planDayId === dayId && session.id !== shownId) setShownId(session.id);
  const shown = useLiveQuery(
    async () => (shownId ? await db.workoutSessions.get(shownId) : undefined),
    [shownId],
  );
  // Finished, here or on another device.
  const doneId = !session && shown?.id === shownId && shown?.completedAt ? shown.id : null;
  useEffect(() => {
    if (doneId) window.history.replaceState(null, "", `?summary=${doneId}`);
  }, [doneId]);
  const summaryId = finished ?? doneId;
  useWakeLock(summaryId === null);

  if (summaryId && load?.kind === "ready") {
    return (
      <WorkoutSummary
        clientId={clientId}
        unit={unit}
        day={load.day}
        sessionId={summaryId}
        todayHref={TODAY_HREF}
      />
    );
  }
  if (load === null || session === undefined || (session === null && !pulled))
    return <LoadingState rows={3} />;
  if (load.kind === "notFound" && session) {
    return <OtherSessionInProgress session={session} gone={session.planDayId === dayId} />;
  }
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
  if (!session && shownId) {
    if (leaving || shown?.id !== shownId) return <LoadingState rows={3} />;
    return (
      <Frame>
        <EmptyState
          icon={Dumbbell}
          title={t("cancelledElsewhereTitle")}
          description={t("cancelledElsewhereBody")}
          action={<BackToToday />}
        />
      </Frame>
    );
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
  return (
    <Session
      clientId={clientId}
      unit={unit}
      day={load.day}
      session={session}
      onFinished={showSummary}
      onLeaving={setLeaving}
    />
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 p-4 pt-[calc(1rem+env(safe-area-inset-top))] outline-none md:px-6 lg:px-10"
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

/**
 * A session for another day is still open: resume, finish, or cancel it first. One whose day left
 * the plan (`gone`) can only be finished or cancelled.
 */
function OtherSessionInProgress({
  session,
  gone = false,
}: {
  session: LocalWorkoutSession;
  gone?: boolean;
}) {
  const t = useTranslations("Live");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const title = session.planDayTitle ?? t("untitled");
  return (
    <Frame>
      <EmptyState
        icon={Dumbbell}
        title={t(gone ? "goneTitle" : "otherTitle")}
        description={t(confirmCancel ? "cancelOtherConfirm" : gone ? "goneBody" : "otherBody", {
          title,
        })}
        action={
          confirmCancel ? (
            <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row">
              <Button
                type="button"
                variant="outline"
                className="h-12 w-full md:w-auto"
                disabled={busy}
                onClick={() => setConfirmCancel(false)}
              >
                {t("keepGoing")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="h-12 w-full md:w-auto"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void discardSession(session).catch(() => setBusy(false));
                }}
              >
                {t("cancelWorkout")}
              </Button>
            </div>
          ) : (
            <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row">
              {session.planDayId && !gone && (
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
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  // The live query then shows this day, ready to start.
                  void finishSession(session);
                }}
              >
                {t("finishOther")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive h-12 w-full md:w-auto"
                disabled={busy}
                onClick={() => setConfirmCancel(true)}
              >
                {t("cancelOther")}
              </Button>
            </div>
          )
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
  onFinished,
  onLeaving,
}: {
  clientId: string;
  unit: "kg" | "lb";
  day: WorkoutDay;
  session: LocalWorkoutSession | null;
  /** Shows the summary of the finished session. */
  onFinished: (sessionId: string) => void;
  /** It is being closed from here, not by another device. */
  onLeaving: (leaving: boolean) => void;
}) {
  const t = useTranslations("Live");
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
  const router = useRouter();
  const syncState = useSyncState(clientId);
  const tAvail = useTranslations("AvailableAt");
  const availability = useAvailability(clientId);
  const trainingAt = useTrainingAt(clientId, availability?.gyms ?? [], session?.id ?? null);
  // "Marked available at Home · Undo" under the exercise after a set taught it; cleared by the
  // next set or exercise.
  const [gymNote, setGymNote] = useState<{
    exerciseId: string;
    text: string;
    undo: () => void;
  } | null>(null);
  const undoneLearning = useRef(new Set<string>());
  const here = availability?.gyms.find((gym) => gym.id === trainingAt.gymId) ?? null;
  const [startFailed, setStartFailed] = useState(false);
  // The bottom bar asks before finishing early, leaving, restarting, or cancelling a workout.
  const [confirm, setConfirm] = useState<"finish" | "leave" | "restart" | "cancel" | null>(null);
  // Values changed on sets not done yet; done sets keep theirs in the store.
  const [drafts, setDrafts] = useState<Record<string, SetValues>>({});
  // A set the user tapped to expand/edit; null auto-spotlights the next incomplete set.
  const [selectedSetKey, setSelectedSetKey] = useState<string | null>(null);
  const [swapOpen, setSwapOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [cuesOpen, setCuesOpen] = useState(false);
  // Workout mode opens on the session overview page first; sessionStorage keeps view across reloads.
  const [viewState, setViewState] = useState<{ sessionId: string; view: LiveView } | null>(null);
  // Exercise open in the overview guide on phones (null shows the overview list).
  const [overviewSelected, setOverviewSelected] = useState<number | null>(null);
  // Counts rest alarms; each one closes the exercise jump list so the alarm is never covered.
  const [restAlarms, setRestAlarms] = useState(0);
  const tDemo = useTranslations("ExerciseDemo");
  const tSection = useTranslations("WorkoutSections");
  // The exercise whose demo is playing, so moving to another exercise closes it.
  const [demoFor, setDemoFor] = useState<string | null>(null);
  // After a superset set with no rest: the member to go straight into, shown until the next tap.
  const [straightInto, setStraightInto] = useState<{ focus: number; name: string } | null>(null);

  // Set while finishing/leaving/restarting/cancelling.
  const busy = useRef(false);
  // Set while startSession is in flight (until Dexie delivers the new session).
  const startBusy = useRef(false);
  const [starting, setStarting] = useState(false);
  const [prevSession, setPrevSession] = useState(session);
  if (session !== prevSession) {
    setPrevSession(session);
    if (session && starting) setStarting(false);
  }
  // Started from a calendar date (PRD §8.3): pressing Start workout moves it to today's date.
  const scheduledWorkoutId = useSearchParams().get("scheduled");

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
  // Notes and pain flags per exercise, for the count on the Note button.
  const noteCounts = useLiveQuery(async () => {
    const counts = new Map<number, { count: number; pain: boolean }>();
    if (!sessionId) return counts;
    for (const row of await db.notes.where({ subjectId: sessionId }).toArray()) {
      if (row.clientId !== clientId || row.deletedAt !== null || row.subjectPosition === null) {
        continue;
      }
      const prev = counts.get(row.subjectPosition) ?? { count: 0, pain: false };
      counts.set(row.subjectPosition, {
        count: prev.count + 1,
        pain: prev.pain || row.noteKind === "pain",
      });
    }
    return counts;
  }, [clientId, sessionId]);
  const doneRows = useMemo(() => logged?.filter((row) => row.deletedAt === null) ?? [], [logged]);
  const chosenSwaps = session?.swaps;
  const swaps = useMemo(
    () => swapsIn(day.exercises, doneRows, chosenSwaps),
    [day.exercises, doneRows, chosenSwaps],
  );
  // Last time's values for the planned exercises and any swapped in.
  const swapIds = Object.values(swaps)
    .map((swap) => swap.id)
    .join();
  const exerciseIds = useMemo(
    () => [...day.exercises.map((ex) => ex.exerciseId), ...(swapIds ? swapIds.split(",") : [])],
    [day, swapIds],
  );
  const localPrevious = useLiveQuery(
    () => localPreviousSets(clientId, exerciseIds),
    [clientId, exerciseIds],
  );

  const allPreviousSets = useMemo(
    () => [...day.previousSets, ...(localPrevious ?? [])],
    [day.previousSets, localPrevious],
  );

  const previous = useMemo(() => latestSetsByExercise(allPreviousSets), [allPreviousSets]);

  // When the exercise changes (auto-advance or Previous/Next), bring its name into view.
  const shownFocus = session ? session.focus : null;
  const firstFocus = useRef(true);
  const skipFocusScroll = useRef(false);
  // A jump from the exercise list moves keyboard/SR focus to the new exercise's name once it shows.
  const focusNameOnShow = useRef(false);
  const pendingViewFocus = useRef<LiveView | null>(null);
  useEffect(() => {
    if (shownFocus === null) return;
    if (firstFocus.current) {
      firstFocus.current = false;
      return;
    }
    if (focusNameOnShow.current) {
      focusNameOnShow.current = false;
      document.getElementById("exercise-name")?.focus({ preventScroll: true });
    }
    if (skipFocusScroll.current) {
      skipFocusScroll.current = false;
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document
      .getElementById("exercise-top")
      ?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [shownFocus]);

  // Clear the in-flight start lock once the new session arrives from Dexie.
  useEffect(() => {
    if (session && startBusy.current) startBusy.current = false;
  }, [session]);

  // Move keyboard/SR focus to the new view's heading when switching between Overview and Sets.
  useEffect(() => {
    const target = pendingViewFocus.current;
    if (!target) return;
    const id = target === "overview" ? "session-overview-heading" : "exercise-name";
    const el = document.getElementById(id);
    if (!el) return;
    pendingViewFocus.current = null;
    el.focus({ preventScroll: true });
  });

  if (startFailed) {
    return (
      <Frame>
        <ErrorNotice>{t("startFailed")}</ErrorNotice>
        <BackToToday />
      </Frame>
    );
  }
  if (session && !logged) return <LoadingState rows={3} />;

  const byKey = new Map<string, LocalLoggedSet>();
  for (const row of doneRows) byKey.set(setKey(row.exercisePosition, row.position), row);
  const doneRow = (exercisePosition: number, position: number) =>
    byKey.get(setKey(exercisePosition, position));

  const focusExercises = day.exercises.map((ex) => ({
    supersetGroup: ex.supersetGroup,
    setCount: ex.sets.length,
    doneCount: ex.sets.filter((set) => doneRow(ex.position, set.position)).length,
    restSeconds: ex.restSeconds,
    activeRest: ex.activeRest,
  }));
  const totalSets = focusExercises.reduce((sum, ex) => sum + ex.setCount, 0);
  const doneSets = focusExercises.reduce((sum, ex) => sum + ex.doneCount, 0);
  const focus = session ? Math.min(Math.max(0, session.focus), day.exercises.length - 1) : 0;
  const plannedExercise = day.exercises[focus]!;
  // A swap shows the exercise swapped in, with the plan's sets.
  const swap = swaps[plannedExercise.position] ?? null;
  const swapEquipment = swap
    ? (swap.equipment ?? plannedExercise.alternatives?.find((alt) => alt.id === swap.id)?.equipment)
    : undefined;
  const exercise = swap
    ? {
        ...plannedExercise,
        exerciseId: swap.id,
        name: swap.name,
        equipment: swapEquipment ?? "",
        imagePath: swap.imagePath,
        videoUrl: swap.videoUrl,
        // Swaps saved offline before animations existed have none.
        animationClip: swap.animationClip ?? null,
        primaryMuscles: swap.primaryMuscles,
        cues: swap.defaultCues,
      }
    : plannedExercise;
  const exerciseLoadBasis = loadBasisOf(swap ? swapEquipment : exercise.equipment);
  // Where the shown exercise can be done; flagged when it's known not to be at this gym.
  const currentSets = availability?.byExercise.get(exercise.exerciseId);
  const notHere = here !== null && statusAt(currentSets, here.id) === "no";
  const usualGyms = availability ? gymNames(availability.gyms, currentSets?.gymIds ?? []) : [];
  const equipmentOf = (exerciseId: string): string | undefined =>
    day.exercises.find((ex) => ex.exerciseId === exerciseId)?.equipment ??
    day.exercises.flatMap((ex) => ex.alternatives ?? []).find((alt) => alt.id === exerciseId)
      ?.equipment ??
    Object.values(swaps).find((alt) => alt.id === exerciseId)?.equipment;
  // Supersets: A1, A2... tags, and the run the shown exercise belongs to.
  const supersetSlots = supersetSlotsOf(day.exercises);
  const supersetRange = supersetRangeOf(day.exercises, focus);
  const inSuperset = supersetRange !== null;
  const supersetTag = supersetSlots[focus]?.tag ?? "";
  /** A set label with its superset tag in front ("A1 · Set 2"), for exercises in a superset. */
  const tagged = (label: string, index: number) => {
    const slot = supersetRangeOf(day.exercises, index) ? supersetSlots[index] : null;
    return slot ? t("taggedSet", { tag: slot.tag, set: label }) : label;
  };
  // Warm-up, main, cardio and cool-down, when the workout has more than one.
  const groups = workoutGroups(day.exercises);
  const sectioned = groups.length > 1;
  const groupOf = (index: number) =>
    groups.find((g) => index >= g.start && index < g.start + g.items.length) ?? groups[0]!;
  const group = groupOf(focus);
  // Starting a new section: say what it holds before its first set.
  const enteringSection =
    sectioned && group.start === focus && focus > 0 && focusExercises[focus]!.doneCount === 0;
  // One segment per exercise, and one wider segment per superset (its members go together).
  const segmentsOf = (start: number, length: number) => {
    const runs: { from: number; to: number }[] = [];
    let index = start;
    while (index < start + length) {
      const range = supersetRangeOf(day.exercises, index);
      const to = range ? Math.min(range.end, start + length - 1) : index;
      runs.push({ from: index, to });
      index = to + 1;
    }
    return runs;
  };
  const segmentAt = ({ from, to }: { from: number; to: number }) => {
    const run = focusExercises.slice(from, to + 1);
    const setCount = run.reduce((sum, ex) => sum + ex.setCount, 0);
    const doneCount = run.reduce((sum, ex) => sum + ex.doneCount, 0);
    const pct = setCount > 0 ? Math.round((doneCount / setCount) * 100) : 0;
    const isCurrent = session !== null && focus >= from && focus <= to;
    return (
      <div
        key={day.exercises[from]!.position}
        className={cn(
          "bg-surface-raised h-1.5 overflow-hidden rounded-full",
          isCurrent && "ring-primary/50 ring-1",
        )}
        style={{ flexGrow: to - from + 1, flexBasis: 0 }}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-200",
            pct === 100 ? "bg-success" : "bg-primary",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    );
  };
  // Every exercise for the jump list, by section, with its superset tag and sets done.
  const jumpGroups = groups.map((g) => ({
    section: g.section,
    items: g.items.map((_, offset) => {
      const index = g.start + offset;
      const planned = day.exercises[index]!;
      return {
        index,
        number: sectioned ? offset + 1 : index + 1,
        name: swaps[planned.position]?.name ?? planned.name,
        tag: supersetRangeOf(day.exercises, index) ? (supersetSlots[index]?.tag ?? null) : null,
        done: focusExercises[index]!.doneCount,
        total: focusExercises[index]!.setCount,
      };
    }),
  }));
  // The readiness pulse shows once the session starts, until answered/skipped or a set is done (PRD §16).
  const showPulse =
    session !== null &&
    !session.pulseSkipped &&
    doneSets === 0 &&
    ((session.readinessEnergy ?? null) === null || (session.readinessSoreness ?? null) === null);
  const exerciseNotes = noteCounts?.get(plannedExercise.position) ?? { count: 0, pain: false };

  // Completed sets for this exercise only (and same exerciseId, so swaps never carry old loads).
  const exerciseMode = trackingModeOf(
    exercise.sets,
    {
      category: exercise.category,
      name: exercise.name,
    },
    exercise.trackingMode,
  );

  const completedInExercise = new Map<number, SetValues>();
  for (const planned of exercise.sets) {
    const row = doneRow(exercise.position, planned.position);
    if (row && row.exerciseId === exercise.exerciseId) {
      completedInExercise.set(planned.position, {
        reps: row.reps,
        loadKg: row.loadKg,
        ...(row.durationSeconds != null ? { durationSeconds: row.durationSeconds } : {}),
      });
    }
  }

  const valuesFor = (planned: (typeof exercise.sets)[number]): SetValues => {
    const row = doneRow(exercise.position, planned.position);
    if (row) {
      return {
        reps: row.reps,
        loadKg: row.loadKg,
        ...(row.durationSeconds != null ? { durationSeconds: row.durationSeconds } : {}),
      };
    }
    // A swapped-in exercise with no history starts from the plan's target, like any other.
    const raw =
      drafts[setKey(exercise.position, planned.position)] ??
      prefillSetForSession(
        exercise.sets,
        planned.position,
        previous.get(exercise.exerciseId),
        completedInExercise,
        unit,
      );
    return valuesForMode(raw, exerciseMode, planned.targetDurationSeconds);
  };

  async function toggle(planned: (typeof exercise.sets)[number]) {
    // This tap lets the browser play the rest alert later.
    unlockAudio();
    setStraightInto(null);
    setGymNote(null);
    const row = doneRow(exercise.position, planned.position);
    if (row) return undoSet(row);
    const performed = {
      exerciseId: exercise.exerciseId,
      position: exercise.position,
      swappedFromExerciseId: swap ? plannedExercise.exerciseId : null,
    };
    if (!(await completeSet(session!, performed, planned, valuesFor(planned)))) return;
    setSelectedSetKey(null);
    learnHere(exercise);
    // Move on: the next superset member, or the next exercise once this one is done.
    const step = stepAfterSet(focusExercises, focus);
    const next = step.focus;
    // The exercise to do after the rest, kept with the timer so the alarm names it even if the
    // user looks at another exercise meanwhile.
    const nextExercise = day.exercises[next]!;
    const upcoming = nextExercise.sets.find(
      (set) =>
        !(next === focus && set.position === planned.position) &&
        !doneRow(nextExercise.position, set.position),
    );
    const upNext = upcoming ? { exercisePosition: nextExercise.position } : null;
    // Rest after the set, or after the round in a superset (using the superset's round rest),
    // advancing focus and starting the timer in one write.
    await startRest(
      session!.id,
      step.restSeconds,
      upNext,
      next !== focus ? next : undefined,
      step.activeRest,
    );
    // Within a superset round: say there's no rest, and name the exercise to go into.
    if (step.straightInto) {
      const into = swaps[nextExercise.position]?.name ?? nextExercise.name;
      setStraightInto({
        focus: next,
        name: t("taggedSet", { tag: supersetSlots[next]?.tag ?? "", set: into }),
      });
    }
    // Bring the next set to do into view, above the rest bar.
    if (next === focus) {
      if (upcoming) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document
          .getElementById(`set-${setKey(exercise.position, upcoming.position)}`)
          ?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      }
    }
  }

  /**
   * A set logged at a known gym: the exercise is available there. Learned quietly, with one line
   * under the exercise to undo it until the next set. An undone pair isn't learned again in this
   * workout. A failed write to the device's store (private mode, storage full) changes nothing
   * and says nothing: the workout itself matters more.
   */
  function learnHere(ex: { exerciseId: string; name: string; primaryMuscles: readonly string[] }) {
    if (!here || !availability) return;
    const pair = `${ex.exerciseId}:${here.id}`;
    if (undoneLearning.current.has(pair)) return;
    const before = availability.byExercise.get(ex.exerciseId) ?? EMPTY_GYM_SETS;
    const next = learnAvailable(before, here.id);
    if (!next) return;
    const target = { id: ex.exerciseId, name: ex.name, primaryMuscles: ex.primaryMuscles };
    const gymName = here.name;
    void saveExerciseGyms(clientId, target, next)
      .then(() =>
        setGymNote({
          exerciseId: ex.exerciseId,
          text: tAvail("learnedShort", { gym: gymName }),
          undo: () => {
            undoneLearning.current.add(pair);
            setGymNote(null);
            void saveExerciseGyms(clientId, target, before).catch(() => {});
          },
        }),
      )
      .catch(() => {});
  }

  function pickSwap(option: Parameters<typeof swapExercise>[2], rememberNotHere = false) {
    // Saved quietly: the exercise is gone from view, and its chips can change it back.
    if (rememberNotHere && here) {
      void saveExerciseGyms(
        clientId,
        { id: exercise.exerciseId, name: exercise.name, primaryMuscles: exercise.primaryMuscles },
        markNotAvailable(availability?.byExercise.get(exercise.exerciseId), here.id),
      ).catch(() => {});
    }
    setGymNote(null);
    setSwapOpen(false);
    setSelectedSetKey(null);
    // Values typed for the old exercise don't carry over to the new one.
    setDrafts((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([key]) => !key.startsWith(`${plannedExercise.position}:`)),
      ),
    );
    void swapExercise(session!.id, plannedExercise.position, option);
  }

  // Names of every exercise a set here might have been logged as (planned or swapped in).
  const exerciseName = (id: string) =>
    day.exercises.find((ex) => ex.exerciseId === id)?.name ??
    day.exercises.flatMap((ex) => ex.alternatives ?? []).find((alt) => alt.id === id)?.name ??
    Object.values(swaps).find((alt) => alt.id === id)?.name;

  function change(planned: (typeof exercise.sets)[number], values: SetValues) {
    const row = doneRow(exercise.position, planned.position);
    if (row) void updateSet(row, values);
    else setDrafts((prev) => ({ ...prev, [setKey(exercise.position, planned.position)]: values }));
  }

  function switchExercise(nextIndex: number): Promise<void> {
    setSelectedSetKey(null);
    setGymNote(null);
    setStraightInto(null);
    return setFocus(session!.id, nextIndex);
  }

  async function finish() {
    if (doneRows.length === 0) return leave();
    if (busy.current) return;
    busy.current = true;
    // Nothing logged: dropped, so there is nothing to sum up.
    if (await finishSession(session!, day.recordSets, day.exercises)) {
      clearLiveView(session!.id);
      onFinished(session!.id);
    } else {
      clearLiveView(session!.id);
      if (session!.scheduledWorkoutId) await flushSyncQuick();
      router.replace(TODAY_HREF);
    }
  }

  async function leave() {
    if (busy.current) return;
    busy.current = true;
    onLeaving(true);
    // Opened by mistake: nothing logged, so drop the empty session.
    if (doneRows.length === 0) {
      clearLiveView(session!.id);
      await discardEmpty(session!).catch(() => {});
      if (session!.scheduledWorkoutId) await flushSyncQuick();
    }
    router.push(TODAY_HREF);
  }

  async function restart() {
    if (busy.current) return;
    busy.current = true;
    try {
      const oldId = session!.id;
      await restartSession(session!, toLocalDateString());
      clearLiveView(oldId);
      setDrafts({});
      setSelectedSetKey(null);
      setOverviewSelected(null);
      setViewState(null);
      setConfirm(null);
      window.scrollTo({ top: 0 });
    } finally {
      busy.current = false;
    }
  }

  async function cancel() {
    if (busy.current) return;
    busy.current = true;
    onLeaving(true);
    try {
      clearLiveView(session!.id);
      await discardSession(session!);
      if (session!.scheduledWorkoutId) await flushSyncQuick();
    } catch {
      busy.current = false;
      onLeaving(false);
      return;
    }
    router.replace(TODAY_HREF);
  }

  // Leaving before starting just goes back without creating or touching a session; with sets
  // logged, ask whether to finish, leave open, restart, or cancel.
  const close = () => {
    if (busy.current || startBusy.current) return;
    if (!session) router.push(TODAY_HREF);
    else if (doneRows.length === 0) void leave();
    else setConfirm("leave");
  };

  // Working and drop sets are numbered; warm-ups aren't.
  const setNumbers = setNumbersOf(exercise.sets);
  const setLabel = (planned: (typeof exercise.sets)[number], index: number) =>
    planned.setType === "warmup"
      ? t("warmup")
      : planned.setType === "drop"
        ? t("dropSet", { number: setNumbers[index] ?? 0 })
        : t("setNumber", { number: setNumbers[index] ?? 0 });

  // Spotlighted set: explicit user selection in this exercise, else the first incomplete set.
  const firstIncompleteIndex = exercise.sets.findIndex(
    (set) => !doneRow(exercise.position, set.position),
  );
  const selectedIndex = selectedSetKey
    ? exercise.sets.findIndex((set) => setKey(exercise.position, set.position) === selectedSetKey)
    : -1;
  const activeIndex =
    selectedIndex >= 0
      ? selectedIndex
      : firstIncompleteIndex >= 0
        ? firstIncompleteIndex
        : exercise.sets.length - 1;
  const activePlanned = exercise.sets[activeIndex];
  const activeDone = activePlanned
    ? Boolean(doneRow(exercise.position, activePlanned.position))
    : false;

  // Target for the bottom Hero CTA.
  const ctaIndex = activePlanned && !activeDone ? activeIndex : firstIncompleteIndex;
  const ctaPlanned = ctaIndex >= 0 ? exercise.sets[ctaIndex] : undefined;
  const ctaValues = ctaPlanned ? valuesFor(ctaPlanned) : null;
  const firstIncompleteExerciseIndex = focusExercises.findIndex((ex) => ex.doneCount < ex.setCount);
  // Where "Next exercise" goes: the first exercise with sets left, else the one after this.
  const nextTarget =
    firstIncompleteExerciseIndex >= 0
      ? firstIncompleteExerciseIndex
      : Math.min(day.exercises.length - 1, focus + 1);
  // What the rest bar and its alarm name as up next: the exercise picked when the rest started
  // (while it has sets left), so looking at another exercise mid-rest doesn't change it. In that
  // exercise, a set the user picks wins, as on the Log button. Without one: the current
  // exercise's set, else the exercise "Next exercise" goes to.
  const restNextSet = (() => {
    if (!session) return null;
    const pinned = session.rest?.upNext ?? null;
    const pinnedPlanned = pinned
      ? day.exercises.find((ex) => ex.position === pinned.exercisePosition)
      : undefined;
    const pinnedLeft =
      pinnedPlanned !== undefined &&
      pinnedPlanned.sets.some((set) => !doneRow(pinnedPlanned.position, set.position));
    const targetPlanned = pinnedLeft
      ? pinnedPlanned
      : ctaIndex >= 0
        ? plannedExercise
        : firstIncompleteExerciseIndex >= 0
          ? day.exercises[firstIncompleteExerciseIndex]!
          : null;
    if (!targetPlanned) return null;
    const isCurrent = targetPlanned.position === plannedExercise.position;
    const targetSwap = swaps[targetPlanned.position] ?? null;
    const targetExerciseId = targetSwap?.id ?? targetPlanned.exerciseId;
    const targetName = targetSwap?.name ?? targetPlanned.name;
    const nextIdx = isCurrent
      ? ctaIndex
      : targetPlanned.sets.findIndex((set) => !doneRow(targetPlanned.position, set.position));
    if (nextIdx < 0) return null;
    const nextSet = targetPlanned.sets[nextIdx]!;
    let vals: SetValues;
    let label: string;
    if (isCurrent) {
      vals = valuesFor(nextSet);
      label = setLabel(nextSet, nextIdx);
    } else {
      const completedInTarget = new Map<number, SetValues>();
      for (const s of targetPlanned.sets) {
        const row = doneRow(targetPlanned.position, s.position);
        if (row && row.exerciseId === targetExerciseId) {
          completedInTarget.set(s.position, {
            reps: row.reps,
            loadKg: row.loadKg,
            ...(row.durationSeconds != null ? { durationSeconds: row.durationSeconds } : {}),
          });
        }
      }
      vals =
        drafts[setKey(targetPlanned.position, nextSet.position)] ??
        prefillSetForSession(
          targetPlanned.sets,
          nextSet.position,
          previous.get(targetExerciseId),
          completedInTarget,
          unit,
        );
      const num = targetPlanned.sets
        .slice(0, nextIdx + 1)
        .filter((s) => s.setType !== "warmup").length;
      label =
        nextSet.setType === "warmup"
          ? t("warmup")
          : nextSet.setType === "drop"
            ? t("dropSet", { number: num })
            : t("setNumber", { number: num });
    }
    // Worded like the Log button: a time, reps only, or load x reps, by how the exercise is tracked.
    const targetMode = isCurrent
      ? exerciseMode
      : trackingModeOf(
          targetPlanned.sets,
          { category: targetPlanned.category, name: targetName },
          targetPlanned.trackingMode,
        );
    const prescription =
      targetMode === "duration"
        ? formatDuration(vals.durationSeconds ?? nextSet.targetDurationSeconds ?? 30)
        : targetMode === "reps" || vals.loadKg <= 0
          ? t("prRepsValue", { reps: vals.reps })
          : t("prSet", { load: formatLoad(format, vals.loadKg, unit), reps: vals.reps });
    label = tagged(label, day.exercises.indexOf(targetPlanned));
    return {
      exerciseName: targetName,
      setLabel: label,
      prescription,
      rir: nextSet.targetRir !== null ? t("targetRir", { rir: nextSet.targetRir }) : null,
      summary: t("setSummary", {
        name: label,
        prescription,
      }),
    };
  })();

  // The superset the shown exercise is in: its members, the round in progress and every round's
  // sets, so its exercises read as one block done back to back (PRD §9.1).
  const superset = (() => {
    if (!supersetRange) return null;
    const indexes = Array.from(
      { length: supersetRange.end - supersetRange.start + 1 },
      (_, k) => supersetRange.start + k,
    );
    const members = indexes.map((index) => {
      const planned = day.exercises[index]!;
      const name = swaps[planned.position]?.name ?? planned.name;
      return {
        index,
        planned,
        name,
        mode: trackingModeOf(
          planned.sets,
          { category: planned.category, name },
          planned.trackingMode,
        ),
        done: planned.sets.map((set) => Boolean(doneRow(planned.position, set.position))),
      };
    });
    const rounds = supersetRounds(members.map((member) => member.done));
    const current = rounds.current;
    const openNow = (k: number) =>
      current !== null && current < members[k]!.done.length && !members[k]!.done[current];
    // Up now: the shown member's set this round, else the first member with this round's set left.
    const shown = focus - supersetRange.start;
    const upNow = openNow(shown) ? shown : members.findIndex((_, k) => openNow(k));
    const last = members[members.length - 1]!.planned;
    return {
      letter: supersetSlots[supersetRange.start]?.letter ?? "",
      rest: last.restSeconds > 0 ? restClock(last.restSeconds) : null,
      round: current,
      roundCount: rounds.count,
      members: members.map((member, k) => ({
        index: member.index,
        tag: supersetSlots[member.index]?.tag ?? "",
        name: member.name,
        shown: member.index === focus,
        doneThisRound: current !== null && member.done[current] === true,
        upNow: k === upNow,
      })),
      rounds: rounds.complete.map((complete, round) => ({
        complete,
        cells: members.map((member, k): SupersetCardCell => {
          const set = member.planned.sets[round];
          const key = set ? setKey(member.planned.position, set.position) : `${member.index}:none`;
          if (!set) return { key, state: "none", value: null, label: "", onSelect: () => {} };
          const row = doneRow(member.planned.position, set.position);
          const value = !row
            ? null
            : member.mode === "duration"
              ? formatDuration(row.durationSeconds ?? 0)
              : member.mode === "reps" || row.loadKg <= 0
                ? t("prRepsValue", { reps: row.reps })
                : // The unit is known from the rest of the screen; the cell stays short.
                  t("supersetCellValue", {
                    load: format.number(toDisplayLoad(row.loadKg, unit), {
                      maximumFractionDigits: 1,
                    }),
                    reps: row.reps,
                  });
          const state = row ? "done" : round === current && k === upNow ? "next" : "todo";
          return {
            key,
            state,
            value,
            label: t("supersetCellLabel", {
              round: round + 1,
              tag: supersetSlots[member.index]?.tag ?? "",
              name: member.name,
              status:
                state === "done"
                  ? (value ?? "")
                  : state === "next"
                    ? t("supersetUpNow")
                    : t("supersetNotYetLabel"),
            }),
            // Shows this set below, ready to log or change, and brings it into view.
            onSelect: () => {
              if (member.index !== focus) {
                skipFocusScroll.current = true;
                void switchExercise(member.index);
              }
              setSelectedSetKey(key);
              requestAnimationFrame(() => {
                const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                document
                  .getElementById(`set-${key}`)
                  ?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
              });
            },
          };
        }),
      })),
    };
  })();

  const muscleLabels = exercise.primaryMuscles.map((muscle) =>
    isMuscle(muscle) ? tMuscle(muscle) : muscle,
  );
  const hasDemo = hasExerciseDemo(exercise.videoUrl, exercise.animationClip);
  const demoKey = `${exercise.position}:${exercise.exerciseId}`;
  const demoOpen = hasDemo && demoFor === demoKey;
  // Moving to another exercise closes its demo, so coming back never replays it untapped.
  if (demoFor !== null && demoFor !== demoKey) setDemoFor(null);
  const openDemo = () => setDemoFor(demoKey);
  /** Closes the demo; focus stays on `from` when it's still shown, else the visible Play demo. */
  const closeDemo = (from?: HTMLElement) => {
    setDemoFor(null);
    if (from) return;
    // The close button goes away with the player; return focus to the visible Play demo button.
    requestAnimationFrame(() => {
      // The last one shown is the labelled button (phone) or the photo's button (tablet, desktop).
      const target = [...document.querySelectorAll<HTMLElement>("[data-play-demo]")].findLast(
        (el) => el.offsetParent !== null,
      );
      target?.focus({ preventScroll: true });
    });
  };

  const view: LiveView = !session
    ? "overview"
    : viewState && viewState.sessionId === session.id
      ? viewState.view
      : readLiveView(session.id, doneSets);

  const showStraightInto =
    straightInto !== null &&
    straightInto.focus === focus &&
    view === "sets" &&
    !session?.rest &&
    !confirm;

  const setView = (next: LiveView) => {
    if (!session) return;
    pendingViewFocus.current = next;
    setViewState({ sessionId: session.id, view: next });
    writeLiveView(session.id, next);
  };

  const openOverview = () => {
    setDemoFor(null);
    setOverviewSelected(null);
    setView("overview");
    window.scrollTo({ top: 0 });
  };

  const goToExercise = async (index: number) => {
    if (!session) {
      if (startBusy.current) return;
      startBusy.current = true;
      setStarting(true);
      try {
        const id = await startSession(
          clientId,
          {
            assignmentId: day.assignmentId,
            dayId: day.dayId,
            title: day.title,
            scheduledWorkoutId,
          },
          toLocalDateString(),
          index,
        );
        pendingViewFocus.current = "sets";
        setOverviewSelected(null);
        setViewState({ sessionId: id, view: "sets" });
        writeLiveView(id, "sets");
        window.scrollTo({ top: 0 });
      } catch {
        startBusy.current = false;
        setStarting(false);
        setStartFailed(true);
      }
      return;
    }
    setOverviewSelected(null);
    setView("sets");
    if (index !== focus) {
      skipFocusScroll.current = true;
      void switchExercise(index);
    }
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="relative flex min-h-dvh flex-col">
      {/* Subtle athletic top aura using brand tokens only. */}
      <div
        aria-hidden="true"
        className="from-primary/10 via-set-working/5 pointer-events-none fixed inset-x-0 top-0 h-56 bg-gradient-to-b to-transparent"
      />

      <header className="bg-background/90 sticky top-0 z-20 border-b pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-2 px-3 py-2 md:px-6">
          {/* Side columns share the space, so the title stays centered whichever buttons show; on
              a very narrow screen they keep their buttons and the title truncates instead. */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
            <div className="flex items-center gap-1 justify-self-start">
              <Button
                type="button"
                variant="ghost"
                className="size-12 shrink-0 rounded-full"
                aria-label={t("close")}
                onClick={close}
              >
                <X className="size-6" aria-hidden="true" />
              </Button>
              {view === "sets" && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-12 min-w-12 shrink-0 gap-1.5 rounded-full px-3 font-semibold sm:px-3.5"
                  aria-label={t("overviewOpen")}
                  onClick={openOverview}
                >
                  <LayoutList className="size-5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t("overview")}</span>
                </Button>
              )}
            </div>
            <div className="flex max-w-md min-w-0 flex-col items-center text-center">
              <h1 className="text-primary max-w-full truncate text-sm font-semibold tracking-wide uppercase">
                {day.title}
              </h1>
              <SyncStatus state={syncState} className="text-sm" />
            </div>
            {session && (
              <Button
                type="button"
                variant={doneSets === totalSets ? "default" : "outline"}
                className="h-12 shrink-0 justify-self-end rounded-full px-4 font-semibold"
                onClick={() => (doneSets === totalSets ? void finish() : setConfirm("finish"))}
              >
                {t("finishShort")}
              </Button>
            )}
          </div>

          {/* Segmented exercise momentum strip */}
          <progress
            className="sr-only"
            value={doneSets}
            max={Math.max(1, totalSets)}
            aria-label={t("progress", { done: doneSets, total: totalSets })}
          />
          <div aria-hidden="true" className={cn("flex", sectioned ? "gap-3" : "gap-1.5")}>
            {groups.map((g) => (
              <div
                key={g.start}
                className="flex min-w-0 flex-col gap-1"
                style={{ flexGrow: Math.max(g.items.length, 2), flexBasis: 0 }}
              >
                <div className="flex gap-1.5">
                  {segmentsOf(g.start, g.items.length).map(segmentAt)}
                </div>
                {sectioned && (
                  <span
                    className={cn(
                      "truncate text-xs",
                      session !== null && g === group
                        ? "text-foreground font-semibold"
                        : "text-muted-foreground",
                    )}
                  >
                    {tSection(g.section)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "relative z-10 mx-auto w-full max-w-[1200px] flex-1 px-4 pt-4 outline-none md:px-6",
          session?.rest
            ? "pb-[calc(17rem+env(safe-area-inset-bottom))] sm:pb-[calc(13.5rem+env(safe-area-inset-bottom))]"
            : showStraightInto
              ? "pb-[calc(12rem+env(safe-area-inset-bottom))]"
              : "pb-[calc(7rem+env(safe-area-inset-bottom))]",
        )}
      >
        {/* Announces the exercise when it changes on the sets page. */}
        <p className="sr-only" aria-live="polite">
          {view === "sets"
            ? t("nowShowing", {
                number: focus + 1,
                count: day.exercises.length,
                name: exercise.name,
              })
            : ""}
        </p>
        {showPulse && session && (
          <div className="mb-4">
            <ReadinessPulse
              energy={session.readinessEnergy ?? null}
              soreness={session.readinessSoreness ?? null}
              onPick={(field, value) => void setReadiness(session, field, value)}
              onSkip={() => void skipPulse(session.id)}
            />
          </div>
        )}

        {view === "overview" ? (
          <m.div
            key="overview"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING_SNAPPY}
          >
            <SessionOverview
              day={day}
              unit={unit}
              focus={focus}
              swaps={swaps}
              doneCounts={focusExercises.map((ex) => ex.doneCount)}
              previousSets={allPreviousSets}
              totalSets={totalSets}
              doneSets={doneSets}
              selected={overviewSelected}
              onSelect={setOverviewSelected}
              onGoToExercise={(index) => void goToExercise(index)}
              started={session !== null}
              starting={starting}
              clientId={clientId}
              availability={availability}
            />
          </m.div>
        ) : (
          <>
            {enteringSection && (
              <div className="bg-surface-raised mb-4 flex items-center gap-3 rounded-2xl p-3.5">
                <span
                  aria-hidden="true"
                  className={cn("size-3 shrink-0 rounded-full", SECTION_DOT[group.section])}
                />
                <p className="flex min-w-0 flex-col">
                  <span className="text-base font-bold">
                    {tSection("now", { section: group.section })}
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {tSection("nextSection", { count: group.items.length, minutes: group.minutes })}
                  </span>
                </p>
              </div>
            )}

            {superset && (
              <div id="exercise-top" className="mb-4 scroll-mt-24">
                <SupersetCard
                  letter={superset.letter}
                  rest={superset.rest}
                  round={superset.round}
                  roundCount={superset.roundCount}
                  members={superset.members}
                  rounds={superset.rounds}
                  onSelectMember={(index) => {
                    if (index !== focus) void switchExercise(index);
                  }}
                />
              </div>
            )}

            <m.section
              key={`exercise-${focus}`}
              id={superset ? undefined : "exercise-top"}
              aria-labelledby="exercise-name"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING_SNAPPY}
              className="grid scroll-mt-24 gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-6"
            >
              {/* Exercise header + visual: compact card on phone, full left column on tablet/desktop */}
              <div className="bg-surface flex min-w-0 flex-col gap-3 rounded-2xl border p-3.5 md:rounded-none md:border-0 md:bg-transparent md:p-0">
                {/* The position label opens a list of every exercise: one tap to jump. */}
                <ExerciseJump
                  label={
                    sectioned
                      ? tSection(inSuperset ? "positionSuperset" : "position", {
                          section: tSection(group.section),
                          tag: supersetTag,
                          number: focus - group.start + 1,
                          count: group.items.length,
                        })
                      : t(inSuperset ? "exerciseOfSuperset" : "exerciseOf", {
                          tag: supersetTag,
                          number: focus + 1,
                          count: day.exercises.length,
                        })
                  }
                  labelClassName={
                    sectioned ? cn("font-semibold", SECTION_TEXT[group.section]) : undefined
                  }
                  groups={jumpGroups}
                  focus={focus}
                  closeSignal={restAlarms}
                  onJump={(index) => {
                    focusNameOnShow.current = true;
                    // A failed write shows no new exercise: don't move focus on a later one.
                    switchExercise(index).catch(() => {
                      focusNameOnShow.current = false;
                    });
                  }}
                />
                <div className="flex items-center gap-3 md:flex-col md:items-stretch">
                  <div className="md:hidden">
                    {hasDemo ? (
                      <Button
                        type="button"
                        variant="ghost"
                        data-play-demo=""
                        className="relative h-auto rounded-xl p-0 hover:bg-transparent dark:hover:bg-transparent"
                        aria-label={tDemo(demoOpen ? "hideFor" : "playFor", {
                          name: exercise.name,
                        })}
                        onClick={(event) =>
                          demoOpen ? closeDemo(event.currentTarget) : openDemo()
                        }
                      >
                        <ExerciseThumb
                          key={exercise.exerciseId}
                          muscles={exercise.primaryMuscles}
                        />
                        <span className="bg-primary text-primary-foreground ring-surface absolute -right-1.5 -bottom-1.5 grid size-7 place-items-center rounded-full ring-3">
                          <Play className="size-3.5 fill-current" aria-hidden="true" />
                        </span>
                      </Button>
                    ) : (
                      <MuscleZoom
                        key={exercise.exerciseId}
                        name={exercise.name}
                        primary={exercise.primaryMuscles}
                        secondary={exercise.secondaryMuscles}
                        badge="sm"
                      >
                        <ExerciseThumb muscles={exercise.primaryMuscles} />
                      </MuscleZoom>
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <h2
                      id="exercise-name"
                      tabIndex={-1}
                      className="text-xl leading-tight font-bold tracking-tight outline-none md:text-2xl"
                    >
                      {exercise.name}
                    </h2>
                    {swap && (
                      <p className="text-muted-foreground text-sm">
                        {t("swappedFrom", { name: plannedExercise.name })}
                      </p>
                    )}
                    {/* Target muscles under the name, so the position label has its own line. */}
                    {muscleLabels.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5" aria-label={t("targetMuscles")}>
                        {muscleLabels.slice(0, 2).map((muscle) => (
                          <li
                            key={muscle}
                            className="bg-primary/10 text-primary rounded-full px-2.5 py-0.5 text-sm font-semibold"
                          >
                            {muscle}
                          </li>
                        ))}
                      </ul>
                    )}
                    {/* Where the client trains now, and which of their gyms have this exercise. */}
                    {availability && (
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                        {availability.gyms.length > 0 && (
                          <TrainingAtPicker
                            clientId={clientId}
                            sessionId={session?.id ?? null}
                            gyms={availability.gyms}
                            gymId={trainingAt.gymId}
                            needsPick={trainingAt.needsPick}
                          />
                        )}
                        <AvailableAtLine
                          key={exercise.exerciseId}
                          clientId={clientId}
                          exercise={{
                            id: exercise.exerciseId,
                            name: exercise.name,
                            primaryMuscles: exercise.primaryMuscles,
                          }}
                          gyms={availability.gyms}
                          sets={currentSets}
                          live
                        />
                      </div>
                    )}
                  </div>
                </div>

                {gymNote?.exerciseId === exercise.exerciseId && (
                  <div className="text-muted-foreground -my-1 flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Check className="text-primary size-4 shrink-0" aria-hidden="true" />
                      <output className="min-w-0">{gymNote.text}</output>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-12 shrink-0 rounded-full px-4 font-semibold"
                      onClick={gymNote.undo}
                    >
                      {tAvail("undo")}
                    </Button>
                  </div>
                )}

                {/* Known not to be at this gym: say so before they walk over to it. */}
                {notHere && here && (
                  <div className="border-warning/40 bg-warning/10 flex items-center gap-3 rounded-xl border py-2 pr-2 pl-3.5">
                    <p className="flex min-w-0 flex-1 flex-col">
                      <span className="text-warning font-semibold">
                        {tAvail("notHere", { gym: here.name })}
                      </span>
                      {usualGyms.length > 0 && (
                        <span className="text-muted-foreground text-sm">
                          {tAvail("usuallyAt", { gyms: format.list(usualGyms, { type: "unit" }) })}
                        </span>
                      )}
                    </p>
                    <Button
                      type="button"
                      className="bg-warning text-background hover:bg-warning/90 h-12 shrink-0 rounded-full px-6 font-semibold"
                      onClick={() => setSwapOpen(true)}
                    >
                      {tAvail("swap")}
                    </Button>
                  </div>
                )}

                {/* One tap plays the demo right here, on every layout (PRD §7). */}
                {demoOpen && (
                  <InlineDemo
                    key={demoKey}
                    name={exercise.name}
                    videoUrl={exercise.videoUrl}
                    animationClip={exercise.animationClip}
                    onClose={() => closeDemo()}
                  />
                )}

                {((hasDemo && !demoOpen) || exercise.cues.length > 0) && (
                  <div className="flex gap-2 md:hidden">
                    {hasDemo && !demoOpen && (
                      <Button
                        type="button"
                        data-play-demo=""
                        className="h-12 shrink-0 gap-2 rounded-xl px-3.5 text-base font-semibold"
                        onClick={openDemo}
                      >
                        <Play className="size-4 fill-current" aria-hidden="true" />
                        {tDemo("play")}
                        <span className="sr-only">
                          {tDemo("forExercise", { name: exercise.name })}
                        </span>
                      </Button>
                    )}
                    {exercise.cues.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="bg-surface-raised/70 h-12 min-w-0 flex-1 shrink justify-between gap-2 rounded-xl px-3 text-left font-normal"
                        onClick={() => setCuesOpen(true)}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="text-primary shrink-0 text-sm font-semibold">
                            {t("cuePreview")}
                          </span>
                          <span className="text-muted-foreground truncate text-sm">
                            {exercise.cues[0]}
                          </span>
                        </span>
                        <ChevronRight
                          className="text-muted-foreground size-5 shrink-0"
                          aria-hidden="true"
                        />
                      </Button>
                    )}
                  </div>
                )}

                {/* Tablet & desktop full media, cues, and on-tap demo */}
                <div className="hidden flex-col gap-3 md:flex">
                  {!demoOpen && (
                    <div className="relative">
                      <MuscleZoom
                        key={exercise.exerciseId}
                        name={exercise.name}
                        primary={exercise.primaryMuscles}
                        secondary={exercise.secondaryMuscles}
                        className="w-full max-w-sm md:max-w-none"
                      >
                        <ExerciseVisual muscles={exercise.primaryMuscles} />
                      </MuscleZoom>
                      {hasDemo && (
                        <Button
                          type="button"
                          data-play-demo=""
                          className="absolute right-3 bottom-3 h-12 gap-2 rounded-full px-4 text-base font-semibold shadow-lg lg:h-12"
                          onClick={openDemo}
                        >
                          <Play className="size-4 fill-current" aria-hidden="true" />
                          {tDemo("play")}
                          <span className="sr-only">
                            {tDemo("forExercise", { name: exercise.name })}
                          </span>
                        </Button>
                      )}
                    </div>
                  )}
                  {exercise.cues.length > 0 && (
                    <ol
                      aria-label={t("cues")}
                      className="bg-surface flex flex-col gap-2 rounded-2xl border p-3.5 text-sm"
                    >
                      {exercise.cues.map((cue, index) => (
                        <li key={`${index}:${cue}`} className="text-muted-foreground flex gap-2">
                          <span className="text-primary font-semibold tabular-nums">
                            {index + 1}
                          </span>
                          <span>{cue}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>

              {/* Spotlight Set Stack + Swap / Note actions */}
              <div className="flex flex-col gap-3">
                <ol
                  aria-label={t("sets", { name: exercise.name })}
                  className="flex flex-col gap-2.5"
                >
                  {exercise.sets.map((planned, index) => {
                    const key = setKey(exercise.position, planned.position);
                    const row = doneRow(exercise.position, planned.position);
                    const prevSet =
                      previous
                        .get(row ? row.exerciseId : exercise.exerciseId)
                        ?.get(planned.position) ?? null;
                    // A set logged before a swap (or after one was undone) names what was done.
                    const doneAs =
                      row && row.exerciseId !== exercise.exerciseId
                        ? t("doneAs", { name: exerciseName(row.exerciseId) ?? t("untitled") })
                        : null;
                    const rowLoadBasis =
                      row && row.exerciseId !== exercise.exerciseId
                        ? loadBasisOf(equipmentOf(row.exerciseId))
                        : exerciseLoadBasis;
                    return (
                      <SetRow
                        key={key}
                        id={`set-${key}`}
                        exerciseName={exercise.name}
                        number={setNumbers[index] ?? null}
                        planned={planned}
                        mode={exerciseMode}
                        values={valuesFor(planned)}
                        previous={prevSet}
                        done={Boolean(row)}
                        active={index === activeIndex}
                        note={doneAs}
                        unit={unit}
                        loadBasis={rowLoadBasis}
                        onSelect={() => setSelectedSetKey(key)}
                        onChange={(values) => change(planned, values)}
                        onToggle={() => void toggle(planned)}
                      />
                    );
                  })}
                </ol>

                {/* Swap and notes sit right below the sets, in thumb reach. */}
                <div className="grid grid-cols-2 gap-2 md:flex">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 gap-2 rounded-xl md:px-4"
                    aria-label={t("swapButtonLabel", { name: exercise.name })}
                    onClick={() => setSwapOpen(true)}
                  >
                    <ArrowLeftRight className="size-5" aria-hidden="true" />
                    {swap ? t("swapAgain") : t("swap")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 gap-2 rounded-xl md:px-4"
                    aria-label={t("noteButtonLabel", {
                      name: exercise.name,
                      count: exerciseNotes.count,
                    })}
                    onClick={() => setNoteOpen(true)}
                  >
                    {/* A pain flag on this exercise shows on the button too. */}
                    {exerciseNotes.pain ? (
                      <TriangleAlert className="text-danger size-5" aria-hidden="true" />
                    ) : (
                      <MessageSquarePlus className="size-5" aria-hidden="true" />
                    )}
                    {t("noteButton", { count: exerciseNotes.count })}
                  </Button>
                </div>
              </div>
            </m.section>
          </>
        )}
      </main>

      {/* One-thumb Action Dock: radial rest timer (when active) + Hero Complete CTA & exercise nav. */}
      <div className="bg-background/90 fixed inset-x-0 bottom-0 z-20 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-2 px-4 py-3 md:px-6">
          {/* Read out when rest starts or is extended; the bar itself announces the end. */}
          <p className="sr-only" aria-live="polite">
            {session?.rest
              ? t(session.rest.active ? "restStartedActive" : "restStarted", {
                  time: restClock(session.rest.seconds),
                })
              : showStraightInto
                ? `${t("supersetStraightInto", { name: straightInto?.name ?? "" })}. ${t("supersetStraightIntoHint")}`
                : ""}
          </p>
          {session?.rest && !confirm && (
            <RestBar
              sessionId={session.id}
              rest={session.rest}
              nextSet={restNextSet}
              allDone={doneSets === totalSets}
              onExtend={() => void extendRest(session.id, session.rest!)}
              onOver={() => setRestAlarms((count) => count + 1)}
              onDone={() => {
                void clearRest(session.id);
                // The bar or overlay goes away; keep keyboard focus in the workout.
                document.getElementById("main")?.focus();
              }}
            />
          )}
          {showStraightInto && (
            <m.div
              aria-hidden="true"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={SPRING_SNAPPY}
              className="bg-primary/10 border-primary/50 flex items-center gap-3 rounded-2xl border p-3"
            >
              <span className="bg-primary text-primary-foreground grid size-10 shrink-0 place-items-center rounded-full">
                <ArrowRight className="size-5" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="line-clamp-2 text-base leading-tight font-bold">
                  {t("supersetStraightInto", { name: straightInto?.name ?? "" })}
                </span>
                <span className="text-muted-foreground text-sm">
                  {t("supersetStraightIntoHint")}
                </span>
              </span>
            </m.div>
          )}
          {confirm ? (
            confirm === "restart" ? (
              <>
                <p className="text-base font-medium md:text-sm" aria-live="polite">
                  {t("restartPrompt", { done: doneSets })}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 rounded-xl"
                    onClick={() => setConfirm(null)}
                  >
                    {t("keepGoing")}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-12 rounded-xl"
                    onClick={() => void restart()}
                  >
                    {t("restartWorkout")}
                  </Button>
                </div>
              </>
            ) : confirm === "cancel" ? (
              <>
                <p className="text-base font-medium md:text-sm" aria-live="polite">
                  {t("cancelPrompt", { done: doneSets })}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 rounded-xl"
                    onClick={() => setConfirm(null)}
                  >
                    {t("keepGoing")}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-12 rounded-xl"
                    onClick={() => void cancel()}
                  >
                    {t("cancelWorkout")}
                  </Button>
                </div>
              </>
            ) : (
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
                    className="h-12 rounded-xl"
                    onClick={() => setConfirm(null)}
                  >
                    {t("keepGoing")}
                  </Button>
                  <Button type="button" className="h-12 rounded-xl" onClick={() => void finish()}>
                    {t("finishAnyway")}
                  </Button>
                </div>
                {confirm === "leave" && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-12 rounded-xl"
                      onClick={() => void leave()}
                    >
                      {t("leaveForNow")}
                    </Button>
                    <div className="grid grid-cols-2 gap-2 border-t pt-2">
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-12 gap-1.5 rounded-xl"
                        onClick={() => setConfirm("restart")}
                      >
                        <RotateCcw className="size-4" aria-hidden="true" />
                        {t("restart")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-destructive hover:text-destructive h-12 gap-1.5 rounded-xl"
                        onClick={() => setConfirm("cancel")}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        {t("cancelWorkout")}
                      </Button>
                    </div>
                  </>
                )}
              </>
            )
          ) : view === "overview" ? (
            <div className="flex items-center gap-2">
              {session !== null && doneSets === totalSets ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-14 shrink-0 rounded-2xl px-4 text-base font-semibold"
                    onClick={() => void goToExercise(overviewSelected ?? focus)}
                  >
                    {overviewSelected !== null && overviewSelected !== focus
                      ? t("overviewGoToExercise")
                      : t("overviewBackToSets")}
                  </Button>
                  <Button
                    type="button"
                    className="h-14 flex-1 gap-2 rounded-2xl text-base font-bold"
                    onClick={() => void finish()}
                  >
                    <Check className="size-5" strokeWidth={2.75} aria-hidden="true" />
                    {t("finish")}
                  </Button>
                </>
              ) : (
                <>
                  {overviewSelected !== null && (
                    <Button
                      type="button"
                      disabled={starting}
                      className="h-14 flex-1 gap-2 rounded-2xl text-base font-bold md:hidden"
                      onClick={() => void goToExercise(overviewSelected)}
                    >
                      {session !== null && overviewSelected === focus && doneSets > 0 ? (
                        t("overviewBackToSets")
                      ) : (
                        <>
                          {t("overviewGoToExercise")}
                          <ArrowRight className="size-5" aria-hidden="true" />
                        </>
                      )}
                    </Button>
                  )}
                  <Button
                    type="button"
                    disabled={starting}
                    className={cn(
                      "h-14 flex-1 gap-2 rounded-2xl text-base font-bold",
                      overviewSelected !== null && "hidden md:inline-flex",
                    )}
                    onClick={() => void goToExercise(focus)}
                  >
                    <Play className="size-5 fill-current" aria-hidden="true" />
                    {session !== null && doneSets > 0 ? t("overviewContinue") : t("overviewStart")}
                  </Button>
                </>
              )}
            </div>
          ) : (
            <nav aria-label={t("exerciseNav")} className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="size-14 shrink-0 rounded-2xl md:w-auto md:px-4"
                disabled={focus === 0}
                aria-label={t("previousExercise")}
                onClick={() => void switchExercise(focus - 1)}
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
                <span className="hidden md:inline">{t("previous")}</span>
              </Button>

              {doneSets === totalSets ? (
                <Button
                  type="button"
                  className="h-14 flex-1 gap-2 rounded-2xl text-base font-bold"
                  onClick={() => void finish()}
                >
                  <Check className="size-5" strokeWidth={2.75} aria-hidden="true" />
                  {t("finish")}
                </Button>
              ) : ctaPlanned && ctaValues ? (
                <Button
                  type="button"
                  className="h-14 min-w-0 flex-1 gap-1.5 rounded-2xl px-3 text-sm font-bold sm:gap-2 sm:px-4 sm:text-base"
                  onClick={() => void toggle(ctaPlanned)}
                >
                  <Check className="size-5 shrink-0" strokeWidth={2.75} aria-hidden="true" />
                  <span className="line-clamp-2 text-left leading-tight whitespace-normal">
                    {exerciseMode === "duration"
                      ? t("completeSetCtaDuration", {
                          name: tagged(setLabel(ctaPlanned, ctaIndex), focus),
                          duration: formatDuration(
                            ctaValues.durationSeconds ?? ctaPlanned.targetDurationSeconds ?? 30,
                          ),
                        })
                      : exerciseMode === "reps"
                        ? t("completeSetCtaReps", {
                            name: tagged(setLabel(ctaPlanned, ctaIndex), focus),
                            reps: ctaValues.reps,
                          })
                        : t("completeSetCta", {
                            name: tagged(setLabel(ctaPlanned, ctaIndex), focus),
                            load: formatLoad(format, ctaValues.loadKg, unit),
                            reps: ctaValues.reps,
                          })}
                  </span>
                </Button>
              ) : (
                <Button
                  type="button"
                  className="h-14 flex-1 gap-2 rounded-2xl text-base font-bold"
                  onClick={() => void switchExercise(nextTarget)}
                >
                  {sectioned && groupOf(nextTarget) !== group
                    ? tSection("startSection", { section: groupOf(nextTarget).section })
                    : t("nextExercise")}
                  <ChevronRight className="size-5" aria-hidden="true" />
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                className="size-14 shrink-0 rounded-2xl md:w-auto md:px-4"
                disabled={focus === day.exercises.length - 1}
                aria-label={t("nextExercise")}
                onClick={() => void switchExercise(focus + 1)}
              >
                <span className="hidden md:inline">{t("next")}</span>
                <ChevronRight className="size-5" aria-hidden="true" />
              </Button>
            </nav>
          )}
        </div>
      </div>

      <CuesSheet
        key={exercise.exerciseId}
        open={cuesOpen}
        onOpenChange={setCuesOpen}
        name={exercise.name}
        muscles={exercise.primaryMuscles}
        secondaryMuscles={exercise.secondaryMuscles}
        cues={exercise.cues}
        onPlayDemo={
          hasDemo
            ? () => {
                setCuesOpen(false);
                openDemo();
              }
            : undefined
        }
      />
      {session && (
        <>
          <NoteSheet
            key={session.id}
            open={noteOpen}
            onOpenChange={setNoteOpen}
            clientId={clientId}
            sessionId={session.id}
            exercisePosition={plannedExercise.position}
            title={exercise.name}
          />
          <SwapSheet
            open={swapOpen}
            onOpenChange={setSwapOpen}
            planned={plannedExercise}
            current={swap}
            options={plannedExercise.alternatives ?? []}
            availability={availability}
            gym={here}
            askNotHere={
              here && statusAt(currentSets, here.id) === "unknown"
                ? { name: exercise.name, gymName: here.name }
                : null
            }
            onPick={pickSwap}
          />
        </>
      )}
    </div>
  );
}

/** Compact 4:3 muscle-map thumbnail for the phone exercise hero card. */
function ExerciseThumb({ muscles }: { muscles: string[] }) {
  return (
    <span className="bg-background flex aspect-[4/3] h-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border p-1">
      {/* size-12 w-16 (not h-12): a Button wrapper shrinks an svg whose classes lack "size-". */}
      <MuscleDiagram tags={muscles} className="size-12 w-16" />
    </span>
  );
}

/** The exercise's muscle map, drawn in code from its muscles. */
function ExerciseVisual({ muscles }: { muscles: string[] }) {
  return (
    <MuscleDiagram tags={muscles} texture className="bg-surface size-full rounded-xl border p-2" />
  );
}
