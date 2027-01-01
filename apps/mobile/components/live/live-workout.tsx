import {
  addGymFinding,
  asksGym,
  formatDuration,
  gymOf,
  groupWorkoutSections,
  loadBasisOf,
  isMuscle,
  latestSetsByExercise,
  type LoadUnit,
  moveGymFinding,
  type SetValues,
  statusAt,
  supersetRangeOf,
  stepAfterSet,
  swapsIn,
  type SwapOption,
  toLocalDateString,
  type WorkoutDayRecord,
  withStatusAt,
} from "@formfuel/shared";
import { useKeepAwake } from "expo-keep-awake";
import ArrowLeftRight from "lucide-react-native/icons/arrow-left-right";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Check from "lucide-react-native/icons/check";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import LayoutList from "lucide-react-native/icons/layout-list";
import MessageSquarePlus from "lucide-react-native/icons/message-square-plus";
import Play from "lucide-react-native/icons/play";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import Trash2 from "lucide-react-native/icons/trash-2";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import X from "lucide-react-native/icons/x";
import {
  type ComponentRef,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AccessibilityInfo, BackHandler, ScrollView, View } from "react-native";
import { Text } from "../text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { Enter, Fill } from "../motion";
import { Press } from "../press";
import { ScrollShadow, useScrollShadow } from "../scroll-shadow";
import { type Availability, saveGymSets, useAvailability } from "../../lib/availability";
import { workouts } from "../../lib/db";
import {
  clearRest,
  completeSet,
  discardEmpty,
  discardWorkout,
  extendRest,
  finishWorkout,
  restartWorkout,
  setPlace,
  setReadiness,
  startWorkout,
  swapExercise,
  undoSet,
  updateSet,
} from "../../lib/live";
import {
  type LiveExercise,
  liveExercises,
  type LiveSet,
  nextSetOf,
  upNextOf,
} from "../../lib/live-model";
import { hasNativeLiveTimer, syncWorkoutLiveView } from "../../lib/live-view";
import { allowAlerts, cancelRestAlert, setRestAlert } from "../../lib/rest-alert";
import { useAlertState } from "../../lib/use-alert-state";
import { useScrollbar } from "../../lib/use-scrollbar";
import type { BeforeStart as BeforeStartAnswers, Workout } from "../../lib/workouts";
import { useGymWords } from "../available-at";
import { useBeside } from "../breakpoints";
import { Button, IconButton } from "../button";
import { SyncLine } from "../nutrition/sync-line";
import { useColors } from "../colors";
import { SUMMARY_CARD } from "../summary";
import { hasDemo, InlineDemo, PlayDemo } from "../exercise-demo";
import { MuscleFigure } from "../muscle-figure";
import { MuscleZoom } from "../muscle-zoom";
import { Dock } from "../screen";
import { BeforeStart } from "./before-start";
import { CuesSheet } from "./cues-sheet";
import { ExerciseJump } from "./exercise-jump";
import { GymQuestion } from "./gym-question";
import { EMPTY_NOTE, type NoteDraft, NoteSheet } from "./note-sheet";
import { RestBar } from "./rest-bar";
import { EnteringSection, minutesOf } from "./section-info";
import { SessionOverview } from "./session-overview";
import { SetPanel, SetStrip } from "./set-panel";
import { SupersetCard } from "./superset-card";
import { SwapSheet } from "./swap-sheet";
import { useWords } from "./words";
import { SpokenText } from "../spoken-text";

/** A second tap this soon was meant for the same set, not for the next one now under it. */
const DOUBLE_TAP_MS = 500;

const NO_ANSWERS: BeforeStartAnswers = { readinessEnergy: null, readinessSoreness: null };

type Ask = "finish" | "leave" | "restart" | "cancel";

/** Live workout mode for one plan day (PRD §9.1): one tap logs a set, and nothing waits. */
export function LiveWorkout({
  clientId,
  unit,
  day,
  scheduledId,
  workout,
  onLeave,
}: {
  clientId: string;
  unit: LoadUnit;
  day: WorkoutDayRecord;
  scheduledId: string | null;
  /** The workout in progress, or null before it starts. */
  workout: Workout | null;
  onLeave: () => void;
}) {
  useKeepAwake();
  const t = useTranslations("Live");
  const tSection = useTranslations("WorkoutSections");
  const words = useWords(unit);
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const bar = useScrollbar();
  const shadow = useScrollShadow();
  const beside = useBeside();
  const alerts = useAlertState();
  // Also after a start with nothing logged yet, so the questions before the start are at hand.
  const [listOpen, setListOpen] = useState(!workout?.sets.length);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [swapOpen, setSwapOpen] = useState(false);
  /** What the notes are open for: they close when the workout or the exercise changes. */
  const [noteOpen, setNoteOpen] = useState<string | null>(null);
  /**
   * What is typed but not saved, by workout and exercise, so closing the sheet by accident loses
   * nothing, and it never lands on another one after a swap or a restart on another device.
   */
  const [noteDrafts, setNoteDrafts] = useState<Record<string, NoteDraft>>({});
  // Values changed on sets not done yet; done sets keep theirs in the store.
  const [drafts, setDrafts] = useState<Record<string, SetValues>>({});
  /** The set opened by hand; otherwise the next one to do is open. */
  const [picked, setPicked] = useState<string | null>(null);
  /** The superset member to go into without rest, until the next tap. */
  const [straightInto, setStraightInto] = useState<number | null>(null);
  const lastLogged = useRef(0);
  /** Rests that ran out here: each closes the exercise list, which would cover the rest screen. */
  const [restsOver, setRestsOver] = useState(0);
  /** The exercise open in the overview's guide. */
  const [selected, setSelected] = useState<number | null>(null);
  const availability = useAvailability();
  /** Answered on the overview before the start; from then on it is kept with the workout. */
  const [answers, setAnswers] = useState(NO_ANSWERS);
  const { gym, needsPick } = gymOf(availability?.gyms ?? [], (workout?.place ?? answers).gymId);

  const swaps = swapsIn(day.exercises, workout?.sets ?? [], workout?.place.swaps);
  const swappedIn = Object.values(swaps)
    .map((option) => option.id)
    .join();
  const previousSets = useMemo(() => {
    const ids = [...day.exercises.map((exercise) => exercise.exerciseId), ...swappedIn.split(",")];
    return [...day.previousSets, ...workouts.previousSets(clientId, ids)];
  }, [clientId, day, swappedIn]);
  const previous = useMemo(() => latestSetsByExercise(previousSets), [previousSets]);
  const exercises = liveExercises({ day, workout, previous, drafts, unit });
  const total = exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
  const done = exercises.reduce((sum, exercise) => sum + exercise.doneCount, 0);
  const allDone = done === total;
  // Also counts sets the plan has lost since they were logged, so they are never thrown away.
  const logged = workout?.sets.length ?? 0;
  const sessionId = workout?.session.id ?? null;
  const focus = Math.max(0, Math.min(workout?.place.focus ?? 0, exercises.length - 1));
  const exercise = exercises[focus]!;
  const nextSet = nextSetOf(exercise);
  const sections = groupWorkoutSections(exercises.map((one) => one.planned));
  const sectionStart = sections.find(({ start }) => start === focus);
  /** The first exercise with a set left, and the section it is in. */
  const nextOpen = Math.max(
    0,
    exercises.findIndex((one) => nextSetOf(one)),
  );
  const nextGroup = sections.filter(({ start }) => start <= nextOpen).at(-1)!;
  const activeSet =
    exercise.sets.find((set) => set.key === picked) ?? nextSet ?? exercise.sets.at(-1);
  const ctaSet = activeSet?.done === null ? activeSet : nextSet;
  const rest = workout?.place.rest ?? null;
  const { position } = exercise.planned;
  const noteKey = [sessionId, position, exercise.id].join(":");
  const notes = (workout?.notes ?? []).filter((note) => note.subjectPosition === position);
  const pain = notes.some((note) => note.noteKind === "pain");
  const { readinessEnergy = null, readinessSoreness = null } = workout?.session ?? answers;
  /** Exercises known not to be at this gym, as swapped. */
  const missing = exercises.filter(
    ({ id }) => statusAt(availability?.of(id), gym?.id ?? null) === "no",
  ).length;

  const next = rest && upNextOf(exercises, rest.next, focus, picked);
  const upNext = next && {
    exercise: next.exercise.name,
    set: words.taggedSet(next.exercise, next.set),
    reading: words.reading(next.exercise.mode, next.set.values),
    rir:
      next.set.planned.targetRir === null
        ? null
        : t("targetRir", { rir: next.set.planned.targetRir }),
  };
  const endsAt = rest?.endsAt ?? 0;
  const alertTitle = t(rest?.active ? "restOverKickerActive" : "restOverKicker");
  const alertBody = upNext
    ? `${upNext.exercise}: ${t("setSummary", { name: upNext.set, prescription: upNext.reading })}`
    : t("allSetsDone");
  useEffect(() => {
    // Set again once the phone allows alerts, or exact ones, in the middle of a rest.
    if (endsAt && alerts) setRestAlert({ endsAt, title: alertTitle, body: alertBody });
  }, [endsAt, alertTitle, alertBody, alerts]);

  const liveExercise = next?.exercise ?? exercise;
  const liveSet = next?.set ?? ctaSet ?? null;
  const liveExerciseName = liveExercise.name;
  const liveWorkingSetCount = liveExercise.sets.filter(
    (s) => s.planned.setType !== "warmup",
  ).length;
  const liveSetBase = liveSet ? words.taggedSet(liveExercise, liveSet) : null;
  const liveSetLabel =
    liveSet && liveSetBase
      ? liveSet.planned.setType !== "warmup" && liveWorkingSetCount > 0
        ? t("liveViewSetOf", { set: liveSetBase, total: liveWorkingSetCount })
        : liveSetBase
      : t("allSetsDone");
  const exercisesTotal = exercises.length;
  const exercisesDone = exercises.filter(
    (one) => one.sets.length > 0 && one.doneCount >= one.sets.length,
  ).length;
  const restSeconds = rest?.seconds ?? 0;
  const restActive = rest?.active ?? false;
  useEffect(() => {
    if (!sessionId) return;
    const progress = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
    const deepLinkUrl = `formfuel://workout/${day.dayId}`;
    const channelName = t("liveViewChannel");
    const idleStatusLabel = t("liveViewInProgress");
    const progressLabel = t("liveViewProgress", { done: exercisesDone, total: exercisesTotal });
    const compactProgress = t("liveViewCompactProgress", {
      done: exercisesDone,
      total: exercisesTotal,
    });

    const push = () => {
      const remainingMs = endsAt > 0 ? Math.max(0, endsAt - Date.now()) : 0;
      const resting = remainingMs > 0;
      const restLabel = resting ? formatDuration(Math.ceil(remainingMs / 1000)) : "";
      const statusLabel = resting
        ? t(restActive ? "liveViewActiveRest" : "liveViewResting")
        : idleStatusLabel;
      const fallbackTitle = resting ? `${statusLabel} · ${restLabel}` : day.title;
      const fallbackText = `${liveExerciseName} · ${liveSetLabel} (${progressLabel})`;

      syncWorkoutLiveView({
        channelName,
        idleStatusLabel,
        deepLinkUrl,
        fallbackTitle,
        fallbackText,
        props: {
          workoutTitle: day.title,
          exerciseName: liveExerciseName,
          setLabel: liveSetLabel,
          progressLabel,
          compactProgress,
          progress,
          statusLabel,
          restLabel,
          restStartedAtMs: resting && restSeconds > 0 ? endsAt - restSeconds * 1000 : null,
          restEndsAtMs: resting ? endsAt : null,
        },
      });
    };

    push();
    if (endsAt <= Date.now()) return;

    // On iOS (SwiftUI timerInterval) and Android (native Chronometer), the OS ticks the countdown
    // on the Lock Screen without JS wakeups; only refresh once when rest ends.
    if (hasNativeLiveTimer()) {
      const wait = setTimeout(push, Math.max(0, endsAt - Date.now()) + 250);
      return () => clearTimeout(wait);
    }

    // Fallback for older Android binaries without the native Chronometer module.
    const tick = setInterval(() => {
      push();
      if (Date.now() >= endsAt) clearInterval(tick);
    }, 1000);
    return () => clearInterval(tick);
  }, [
    sessionId,
    day.dayId,
    day.title,
    done,
    total,
    exercisesDone,
    exercisesTotal,
    liveExerciseName,
    liveSetLabel,
    endsAt,
    restSeconds,
    restActive,
    t,
  ]);

  // The side the next exercise comes in from.
  const [came, setCame] = useState({ focus, turn: 0 });
  if (came.focus !== focus) setCame({ focus, turn: focus > came.focus ? 1 : -1 });
  const { turn } = came;

  const [scroller, showPanel, arriveAt] = useScrollTo(focus, listOpen);

  const openExercise = (index: number) => {
    setPicked(null);
    setStraightInto(null);
    setListOpen(false);
    setSelected(null);
    if (sessionId) {
      setPlace(sessionId, { focus: index });
      return;
    }
    startWorkout(clientId, day, {
      localDate: toLocalDateString(),
      scheduledId,
      focus: index,
      before: answers,
    });
    setAnswers(NO_ANSWERS);
    void allowAlerts(t("alertChannel")).catch(() => undefined);
  };

  const complete = (set: LiveSet) => {
    if (!sessionId || Date.now() - lastLogged.current < DOUBLE_TAP_MS) return;
    const step = stepAfterSet(
      exercises.map(({ planned, sets, doneCount }) => ({
        ...planned,
        setCount: sets.length,
        doneCount,
      })),
      focus,
    );
    const performed = {
      exerciseId: exercise.id,
      position: exercise.planned.position,
      swappedFromExerciseId: exercise.swap ? exercise.planned.exerciseId : null,
    };
    if (!completeSet(clientId, sessionId, performed, set.planned, set.values)) return;
    lastLogged.current = Date.now();
    const range = supersetRangeOf(
      exercises.map(({ planned }) => planned),
      focus,
    );
    const inSuperset = range && step.focus >= range.start && step.focus <= range.end;
    if (step.focus !== focus && inSuperset) arriveAt("panel");
    noteGym("yes");
    setPicked(null);
    setStraightInto(step.straightInto ? step.focus : null);
    setPlace(sessionId, {
      focus: step.focus,
      rest:
        step.restSeconds > 0
          ? {
              endsAt: Date.now() + step.restSeconds * 1000,
              seconds: step.restSeconds,
              next: step.focus,
              active: step.activeRest,
            }
          : null,
    });
    // The rest bar takes room from the values.
    if (step.focus === focus) showPanel();
    if (step.restSeconds === 0) cancelRestAlert();
    AccessibilityInfo.announceForAccessibility(
      [
        t("setLogged", { name: words.taggedSet(exercise, set) }),
        ...(step.restSeconds > 0 ? [t("restStarted", { seconds: step.restSeconds })] : []),
      ].join(". "),
    );
  };

  /**
   * The workout found out whether the exercise is at this gym: a logged set or "It's here" says
   * yes, "Not here" says no. Saved quietly.
   */
  const noteGym = (said: "yes" | "no") => {
    if (!sessionId || !availability || availability.gyms.length === 0) return;
    const known = availability.of(exercise.id);
    const gymId = gym?.id ?? null;
    const was = statusAt(known, gymId);
    setPlace(sessionId, {
      gymFindings: addGymFinding(workout?.place.gymFindings ?? [], {
        exerciseId: exercise.id,
        gymId,
        said,
        was,
      }),
    });
    if (gymId === null || was === said) return;
    saveGymSets(clientId, exercise.id, withStatusAt(known, gymId, said), known);
  };

  /** Picks the gym, and corrects what this workout found out if it was said of another one. */
  const pickGym = (gymId: string | null) => {
    if (!sessionId) {
      setAnswers((all) => ({ ...all, gymId }));
      return;
    }
    const gymFindings = (workout?.place.gymFindings ?? []).map((found) => {
      const known = availability?.of(found.exerciseId);
      const { sets, finding } = moveGymFinding(known, found, gymId);
      if (sets) saveGymSets(clientId, found.exerciseId, sets, known);
      return finding;
    });
    setPlace(sessionId, { gymId, gymFindings });
  };

  const change = (set: LiveSet, values: SetValues) => {
    if (set.done) updateSet(clientId, set.done, values);
    else setDrafts((all) => ({ ...all, [set.key]: values }));
  };

  const swap = (option: SwapOption | null) => {
    setSwapOpen(false);
    setPicked(null);
    // Values set for the old exercise don't carry over to the new one.
    const old = new Set(exercise.sets.map((set) => set.key));
    setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !old.has(key))));
    if (sessionId) swapExercise(sessionId, exercise.planned.position, option);
  };

  const finish = () => {
    // Its summary shows once it is finished.
    if (sessionId && logged > 0) finishWorkout(clientId, sessionId, day);
    else leave();
  };

  /** Opened by mistake, with nothing logged: the workout is removed, so it never counts. */
  const leave = () => {
    onLeave();
    if (sessionId && logged === 0) void discardEmpty(clientId, sessionId);
  };

  const close = () => (logged > 0 && !ask ? setAsk("leave") : ask ? setAsk(null) : leave());
  /** The phone's Back: from the guide to the list first. */
  const goBack = () =>
    listOpen && selected !== null && !beside && !ask ? setSelected(null) : close();
  const latestBack = useRef(goBack);
  useEffect(() => {
    latestBack.current = goBack;
  });
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      latestBack.current();
      return true;
    });
    return () => back.remove();
  }, []);

  /** What the Log button saves: a time, reps only, or load × reps. */
  const logAction = ({ values }: LiveSet) =>
    exercise.mode === "duration"
      ? t("logSetDuration", { duration: formatDuration(values.durationSeconds ?? 0) })
      : exercise.mode === "reps" || values.loadKg <= 0
        ? t("logSetReps", { reps: values.reps })
        : t("logSet", {
            // Never split between a load and its unit.
            load: words.load(values.loadKg).replaceAll(" ", "\u00a0"),
            reps: values.reps,
          });

  /** The guide shows another exercise than the one being done. */
  const elsewhere = selected !== null && selected !== focus;
  /** The exercise a set was done as before a swap, when it isn't this one. */
  const noteOf = ({ done: row }: LiveSet) =>
    row && row.exerciseId !== exercise.id
      ? t("doneAs", { name: optionOf(day, swaps, row.exerciseId)?.name ?? t("untitled") })
      : null;
  /** What its load counts, by the equipment it was done with. */
  const basisOf = ({ done: row }: LiveSet) => {
    const as = row && row.exerciseId !== exercise.id && optionOf(day, swaps, row.exerciseId);
    return as ? loadBasisOf(as.equipment) : exercise.loadBasis;
  };

  return (
    <View
      className="flex-1 bg-background"
      style={{ paddingLeft: insets.left, paddingRight: insets.right }}
    >
      <Header
        clientId={clientId}
        exercises={exercises}
        focus={workout ? focus : null}
        done={done}
        total={total}
        refused={workout?.refused ?? false}
        onClose={close}
        onFinish={workout ? () => (allDone ? finish() : setAsk("finish")) : null}
      />

      <View ref={scroller.frame} collapsable={false} className="flex-1">
        <ScrollShadow shadow={shadow} size={32} className="flex-1">
          <ScrollView
            {...bar}
            ref={scroller.view}
            {...shadow.merge({ onScroll: scroller.onScroll })}
            contentContainerClassName="w-full max-w-[1200px] gap-4 self-center px-4 pt-2 pb-6 md:px-6"
          >
            {listOpen ? (
              <SessionOverview
                title={day.title}
                description={day.description}
                exercises={exercises}
                previousSets={previousSets}
                started={workout !== null}
                focus={focus}
                selected={selected}
                availability={availability}
                gym={gym}
                beforeStart={
                  <BeforeStart
                    gyms={availability?.gyms ?? []}
                    gym={gym}
                    needsPick={needsPick}
                    missing={missing}
                    onGym={pickGym}
                    asksReadiness={logged === 0}
                    energy={readinessEnergy}
                    soreness={readinessSoreness}
                    onReadiness={(field, value) =>
                      sessionId
                        ? setReadiness(clientId, sessionId, field, value)
                        : setAnswers((all) => ({ ...all, [field]: value }))
                    }
                  />
                }
                onSelect={setSelected}
                onTop={scroller.toTop}
                onGo={openExercise}
              />
            ) : (
              <>
                {/* Where we are: a tap lists every exercise; next to it, the whole workout. */}
                <View className="-mb-3 flex-row items-center justify-between gap-2">
                  <View className="shrink">
                    <ExerciseJump
                      key={restsOver}
                      exercises={exercises}
                      focus={focus}
                      onJump={openExercise}
                    />
                  </View>
                  <View className="-mr-3">
                    {beside ? (
                      <Button
                        fit
                        variant="muted"
                        icon={LayoutList}
                        label={t("overview")}
                        accessibilityLabel={t("overviewOpen")}
                        onPress={() => setListOpen(true)}
                      />
                    ) : (
                      <IconButton
                        variant="muted"
                        icon={LayoutList}
                        label={t("overviewOpen")}
                        onPress={() => setListOpen(true)}
                      />
                    )}
                  </View>
                </View>
                {sectionStart && exercise.doneCount === 0 && focus > 0 && (
                  <EnteringSection
                    section={sectionStart.section}
                    count={sectionStart.items.length}
                    minutes={minutesOf(sectionStart.items)}
                  />
                )}
                <SupersetCard
                  exercises={exercises}
                  focus={focus}
                  unit={unit}
                  onOpen={(index) => {
                    if (index === focus) return;
                    arriveAt("stay");
                    openExercise(index);
                  }}
                />
                <Enter key={focus} x={turn * 24} y={0}>
                  <View className="gap-4 md:flex-row md:gap-6">
                    <View className="gap-3 pt-1 md:w-2/5 md:shrink">
                      <ExerciseCard exercise={exercise}>
                        {/* Known to be here, or no gym picked: nothing to say. */}
                        {gym &&
                          asksGym(availability?.of(exercise.id), gym.id, exercise.equipment) && (
                            <GymQuestion
                              key={exercise.id}
                              name={exercise.name}
                              gym={gym.name}
                              onAnswer={(here) => noteGym(here ? "yes" : "no")}
                            />
                          )}
                        {gym && availability && (
                          <NotHere
                            availability={availability}
                            exerciseId={exercise.id}
                            gym={gym}
                            onSwap={() => setSwapOpen(true)}
                          />
                        )}
                      </ExerciseCard>
                    </View>
                    {/* The sets, the shown one's values, then swap and notes in thumb reach. */}
                    <View className="gap-6 md:w-3/5 md:shrink md:pt-1">
                      <SetStrip
                        key={exercise.id}
                        exercise={exercise}
                        unit={unit}
                        activeKey={activeSet?.key}
                        noteOf={noteOf}
                        onSelect={(set) => {
                          setPicked(set.key);
                          showPanel();
                        }}
                      />
                      {activeSet && (
                        <View ref={scroller.panel} collapsable={false}>
                          <SetPanel
                            // Another set starts its own timer.
                            key={activeSet.key}
                            exercise={exercise}
                            set={activeSet}
                            loadBasis={basisOf(activeSet)}
                            unit={unit}
                            note={noteOf(activeSet)}
                            onChange={(values) => change(activeSet, values)}
                            onUndo={() => activeSet.done && undoSet(clientId, activeSet.done)}
                            onTimerStart={() => rest && sessionId && clearRest(sessionId)}
                            onLog={() => complete(activeSet)}
                          />
                        </View>
                      )}
                      <View className="flex-row flex-wrap justify-center gap-2">
                        <Button
                          fit
                          variant="muted"
                          icon={ArrowLeftRight}
                          label={t(exercise.swap ? "swapAgain" : "swap")}
                          accessibilityLabel={t("swapButtonLabel", { name: exercise.name })}
                          onPress={() => setSwapOpen(true)}
                        />
                        <Button
                          fit
                          variant="muted"
                          icon={pain ? TriangleAlert : MessageSquarePlus}
                          iconColor={pain ? "danger" : undefined}
                          label={t("noteButton", { count: notes.length })}
                          accessibilityLabel={[
                            t("noteButtonLabel", { name: exercise.name, count: notes.length }),
                            ...(pain ? [t("painFlag")] : []),
                          ].join(", ")}
                          onPress={() => setNoteOpen(noteKey)}
                        />
                      </View>
                    </View>
                  </View>
                </Enter>
              </>
            )}
          </ScrollView>
        </ScrollShadow>
      </View>

      <Dock narrow bottom={insets.bottom}>
        {rest && sessionId && !ask && (
          <RestBar
            rest={rest}
            upNext={upNext}
            alerts={alerts}
            onExtend={() => extendRest(sessionId)}
            onOver={() => setRestsOver((count) => count + 1)}
            onDone={() => clearRest(sessionId)}
          />
        )}
        {straightInto === focus && !rest && !ask && !listOpen && (
          <View
            accessible
            accessibilityLiveRegion="polite"
            className="flex-row items-center gap-3 rounded-3xl bg-primary/15 p-3"
          >
            <View className="size-10 shrink-0 items-center justify-center rounded-full bg-primary">
              <ArrowRight size={20} color={colors["primary-foreground"]} />
            </View>
            <View className="flex-1">
              <Text className="text-base leading-tight font-bold text-foreground">
                {t("supersetStraightInto", { name: exercise.name })}
              </Text>
              <Text className="text-sm text-muted-foreground">{t("supersetStraightIntoHint")}</Text>
            </View>
          </View>
        )}
        {ask ? (
          <Question
            ask={ask}
            done={done}
            total={total}
            onAsk={setAsk}
            onFinish={finish}
            onLeave={leave}
            onRestart={() => {
              if (sessionId) restartWorkout(clientId, sessionId);
              setDrafts({});
              setPicked(null);
              setStraightInto(null);
              setSelected(null);
              setListOpen(true);
              setAsk(null);
            }}
            onCancel={() => {
              onLeave();
              if (sessionId) discardWorkout(clientId, sessionId);
            }}
          />
        ) : listOpen ? (
          <View className="flex-row gap-2">
            {allDone && workout ? (
              <>
                <Button
                  large
                  fit
                  variant="secondary"
                  label={t(elsewhere ? "overviewGoToExercise" : "overviewBackToSets")}
                  onPress={() => openExercise(selected ?? focus)}
                />
                <Button large icon={Check} label={t("finish")} onPress={finish} />
              </>
            ) : selected !== null && !beside ? (
              <Button
                large
                iconAfter={elsewhere || done === 0 ? ArrowRight : undefined}
                label={t(elsewhere || done === 0 ? "overviewGoToExercise" : "overviewBackToSets")}
                onPress={() => openExercise(selected)}
              />
            ) : (
              <Button
                large
                solid
                icon={Play}
                label={t(done > 0 ? "overviewContinue" : "overviewStart")}
                onPress={() => openExercise(focus)}
              />
            )}
          </View>
        ) : (
          <View className="flex-row items-center gap-2">
            <IconButton
              large
              variant="secondary"
              icon={ChevronLeft}
              label={t("previousExercise")}
              disabled={focus === 0}
              onPress={() => openExercise(focus - 1)}
            />
            {allDone ? (
              <Button huge icon={Check} label={t("finish")} onPress={finish} />
            ) : ctaSet ? (
              <Button
                huge
                // Quieter while resting, when the timer is what matters.
                variant={rest ? "secondary" : "primary"}
                icon={Check}
                // Names the set only when another one is shown.
                label={(ctaSet === activeSet
                  ? logAction(ctaSet)
                  : t("logSetNamed", { action: logAction(ctaSet), name: words.setName(ctaSet) })
                ).replaceAll("-", "\u2011")}
                accessibilityLabel={t("logSetNamed", {
                  action: logAction(ctaSet),
                  name: words.taggedSet(exercise, ctaSet),
                })}
                onPress={() => complete(ctaSet)}
              />
            ) : (
              <Button
                huge
                iconAfter={ChevronRight}
                label={
                  nextGroup.start > focus
                    ? tSection("startSection", { section: nextGroup.section })
                    : t("nextExercise")
                }
                onPress={() => openExercise(nextOpen)}
              />
            )}
            <IconButton
              large
              variant="secondary"
              icon={ChevronRight}
              label={t("nextExercise")}
              disabled={focus === exercises.length - 1}
              onPress={() => openExercise(focus + 1)}
            />
          </View>
        )}
      </Dock>
      {swapOpen && (
        <SwapSheet
          exercise={exercise}
          availability={availability}
          gym={gym}
          onPick={swap}
          onClose={() => setSwapOpen(false)}
        />
      )}
      {noteOpen === noteKey && sessionId && (
        <NoteSheet
          clientId={clientId}
          sessionId={sessionId}
          position={position}
          name={exercise.name}
          notes={notes}
          draft={noteDrafts[noteKey] ?? EMPTY_NOTE}
          onDraft={(draft) => setNoteDrafts((all) => ({ ...all, [noteKey]: draft }))}
          onClose={() => setNoteOpen(null)}
        />
      )}
    </View>
  );
}

/** An exercise a set may have been logged as: planned, or swapped in. */
const optionOf = (
  day: WorkoutDayRecord,
  swaps: Readonly<Record<number, SwapOption>>,
  id: string,
): { name: string; equipment?: string } | undefined =>
  day.exercises.find((exercise) => exercise.exerciseId === id) ??
  [...Object.values(swaps), ...day.exercises.flatMap((ex) => ex.alternatives)].find(
    (option) => option.id === id,
  );

/** What comes into view when another exercise opens. */
type Arrival = "top" | "panel" | "stay";

/** Brings the shown set into view, and starts each exercise at the top unless told otherwise. */
function useScrollTo(focus: number, listOpen: boolean) {
  const view = useRef<ComponentRef<typeof ScrollView>>(null);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const panel = useRef<ComponentRef<typeof View>>(null);
  const offset = useRef(0);
  /** For the next exercise to open only. */
  const nextShow = useRef<Arrival>("top");
  const [refs] = useState(() => ({
    view,
    frame,
    panel,
    toTop: () => view.current?.scrollTo({ y: 0, animated: false }),
    onScroll: (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
  }));
  const show = useCallback(() => {
    // After it shows the picked set, so its full height counts.
    requestAnimationFrame(() =>
      frame.current?.measureInWindow((_x, top, _w, height) =>
        panel.current?.measureInWindow((_px, y, _pw, tall) => {
          const below = y + tall - (top + height);
          const above = y - top;
          const by = above < 0 ? above : Math.min(above, Math.max(0, below));
          if (by === 0) return;
          void AccessibilityInfo.isReduceMotionEnabled().then((still) =>
            view.current?.scrollTo({ y: offset.current + by, animated: !still }),
          );
        }),
      ),
    );
  }, []);
  const arriveAt = useCallback((arrival: Arrival) => {
    nextShow.current = arrival;
  }, []);
  const shown = listOpen ? "list" : focus;
  const last = useRef(shown);
  useEffect(() => {
    if (last.current === shown) return;
    last.current = shown;
    const arrival = nextShow.current;
    nextShow.current = "top";
    if (arrival === "panel") show();
    else if (arrival === "top") view.current?.scrollTo({ y: 0, animated: false });
  }, [shown, show]);
  return [refs, show, arriveAt] as const;
}

/** Close, how far along each exercise is, and Finish. */
function Header({
  clientId,
  exercises,
  focus,
  done,
  total,
  refused,
  onClose,
  onFinish,
}: {
  clientId: string;
  exercises: readonly LiveExercise[];
  focus: number | null;
  done: number;
  total: number;
  refused: boolean;
  onClose: () => void;
  onFinish: (() => void) | null;
}) {
  const t = useTranslations("Live");
  const planned = exercises.map((exercise) => exercise.planned);
  const groups = groupWorkoutSections(planned);
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: top }}>
      <View className="w-full max-w-[1200px] flex-row items-center gap-3 self-center px-4 py-2 md:px-6">
        <IconButton variant="secondary" icon={X} label={t("close")} onPress={onClose} />
        <View className="h-12 flex-1 justify-center">
          <View
            accessible
            accessibilityLabel={t("progress", { done, total })}
            className={`flex-row ${groups.length > 1 ? "gap-2.5 md:gap-4" : "gap-1 md:gap-1.5"}`}
          >
            {groups.map(({ start, items }) => (
              <View
                key={start}
                className="flex-row gap-1 md:gap-1.5"
                style={{ flexGrow: items.length, flexBasis: 0 }}
              >
                {runsOf(planned, start, items.length).map(({ from, to }) => (
                  <Segment
                    key={from}
                    exercises={exercises.slice(from, to + 1)}
                    current={focus !== null && focus >= from && focus <= to}
                  />
                ))}
              </View>
            ))}
          </View>
          {/* Under the bar, so it comes and goes without moving anything. */}
          <View pointerEvents="none" className="absolute -inset-x-6 -bottom-1 items-center">
            <SyncLine oneLine clientId={clientId} refused={refused} />
          </View>
        </View>
        {onFinish && (
          <Button
            fit
            variant={done === total ? "primary" : "ghost"}
            label={t("finishShort")}
            onPress={onFinish}
          />
        )}
      </View>
    </View>
  );
}

/** The exercises of a section, with those of a superset together. */
function runsOf(planned: readonly LiveExercise["planned"][], start: number, count: number) {
  const runs: { from: number; to: number }[] = [];
  for (let from = start; from < start + count;) {
    const to = Math.min(supersetRangeOf(planned, from)?.end ?? from, start + count - 1);
    runs.push({ from, to });
    from = to + 1;
  }
  return runs;
}

/** How far along an exercise or a superset is. */
function Segment({ exercises, current }: { exercises: readonly LiveExercise[]; current: boolean }) {
  const total = exercises.reduce((sum, { sets }) => sum + sets.length, 0);
  const done = exercises.reduce((sum, { doneCount }) => sum + doneCount, 0);
  return (
    <View
      className={`h-1.5 overflow-hidden rounded-full ${
        current ? "bg-primary/35" : "bg-surface-raised"
      }`}
      style={{ flexGrow: exercises.length, flexBasis: 0 }}
    >
      <Fill
        share={done / Math.max(1, total)}
        className={done === total ? "bg-success" : "bg-primary"}
      />
    </View>
  );
}

/** What to do: a compact card on a phone, a column with the figure large beside the sets on tablets. */
function ExerciseCard({
  exercise,
  children,
}: {
  exercise: LiveExercise;
  /** Under its name. */
  children: ReactNode;
}) {
  const t = useTranslations("Live");
  const tDemo = useTranslations("ExerciseDemo");
  const tMuscle = useTranslations("Muscles");
  const colors = useColors();
  const beside = useBeside();
  const { id, swap, planned, name, cues, primaryMuscles, secondaryMuscles } = exercise;
  /** The exercise whose demo plays: another one starts closed. */
  const [playing, setPlaying] = useState<string | null>(null);
  const [cuesOpen, setCuesOpen] = useState(false);
  // Unfolded, every cue is on the page: folding back must not open the sheet again.
  if (beside && cuesOpen) setCuesOpen(false);
  const demo = hasDemo(exercise);
  const open = playing === id;
  const zoom = { name, primary: primaryMuscles, secondary: secondaryMuscles };
  const muscles = primaryMuscles
    .slice(0, 2)
    .map((tag) => (isMuscle(tag) ? tMuscle(tag) : tag))
    .join(", ");
  return (
    <>
      <View className="flex-row items-center gap-4">
        <View className="flex-1 gap-1">
          <Text
            accessibilityRole="header"
            className="text-3xl leading-[1.1] font-bold tracking-tight text-foreground"
          >
            {name}
          </Text>
          {swap && (
            <Text className="text-base text-muted-foreground">
              {t("swappedFrom", { name: planned.name })}
            </Text>
          )}
          {/* On a phone the figure shows them, and the cue is what helps mid-set. */}
          {muscles !== "" && (beside || cues.length === 0) && (
            <Text
              accessibilityLabel={`${t("targetMuscles")} ${muscles}`}
              className="text-base text-muted-foreground"
            >
              {muscles}
            </Text>
          )}
          {!beside && cues.length > 0 && (
            <Press
              accessibilityRole="button"
              accessibilityLabel={`${t("cuePreview")}: ${cues[0]}`}
              onPress={() => setCuesOpen(true)}
              className="min-h-12 flex-row items-center gap-1 py-1 active:opacity-80"
            >
              <Text
                numberOfLines={2}
                className="shrink text-base leading-snug text-muted-foreground"
              >
                {cues[0]}
              </Text>
              <ChevronRight
                size={16}
                color={colors["muted-foreground"]}
                style={{ flexShrink: 0 }}
              />
            </Press>
          )}
        </View>
        {!beside &&
          (demo ? (
            <Press
              accessibilityRole="button"
              accessibilityLabel={tDemo(open ? "hideFor" : "playFor", { name })}
              onPress={() => setPlaying(open ? null : id)}
              className="size-24 shrink-0 items-center justify-center rounded-3xl bg-surface active:opacity-80"
            >
              <View className="h-[60px] w-20">
                <MuscleFigure primary={primaryMuscles} secondary={secondaryMuscles} />
              </View>
              <View className="absolute right-1.5 bottom-1.5 size-8 items-center justify-center rounded-full bg-primary">
                {open ? (
                  <X size={16} color={colors["primary-foreground"]} />
                ) : (
                  <Play
                    size={14}
                    color={colors["primary-foreground"]}
                    fill={colors["primary-foreground"]}
                  />
                )}
              </View>
            </Press>
          ) : (
            <MuscleZoom
              key={id}
              {...zoom}
              className="size-24 justify-center rounded-3xl bg-surface px-2 py-[18px]"
            />
          ))}
      </View>
      {children}
      {open && <InlineDemo exercise={exercise} onClose={() => setPlaying(null)} />}
      {beside && !open && (
        <View>
          <MuscleZoom
            key={id}
            {...zoom}
            large
            className="aspect-[4/3] w-full rounded-[26px] bg-surface p-3"
          />
          {demo && (
            <View className="absolute right-3 bottom-3">
              <PlayDemo filled name={name} onPress={() => setPlaying(id)} />
            </View>
          )}
        </View>
      )}
      {beside && cues.length > 0 && (
        <View accessibilityLabel={t("cues")} className={`gap-2 ${SUMMARY_CARD}`}>
          {cues.map((cue, i) => (
            <View key={`${i}:${cue}`} accessible className="flex-row gap-2">
              <Text className="text-base font-semibold text-primary lg:text-sm">{i + 1}</Text>
              <Text className="flex-1 text-base text-muted-foreground lg:text-sm">{cue}</Text>
            </View>
          ))}
        </View>
      )}
      {cuesOpen && !beside && (
        <CuesSheet
          exercise={exercise}
          onPlay={
            demo
              ? () => {
                  setCuesOpen(false);
                  setPlaying(id);
                }
              : null
          }
          onClose={() => setCuesOpen(false)}
        />
      )}
    </>
  );
}

/** Known not to be at this gym: says so before they walk over to it. */
function NotHere({
  availability: { gyms, of },
  exerciseId,
  gym,
  onSwap,
}: {
  availability: Availability;
  exerciseId: string;
  gym: { id: string; name: string };
  onSwap: () => void;
}) {
  const t = useTranslations("AvailableAt");
  const words = useGymWords();
  const sets = of(exerciseId);
  if (statusAt(sets, gym.id) !== "no") return null;
  return (
    <View className="flex-row items-center gap-3 rounded-3xl bg-warning/10 py-2 pr-2 pl-4">
      <View className="flex-1">
        <Text className="text-base font-semibold text-warning">
          {t("notHere", { gym: gym.name })}
        </Text>
        {sets && sets.gymIds.length > 0 && (
          <Text className="text-sm text-muted-foreground">
            {t("usuallyAt", { gyms: words(gyms, sets) })}
          </Text>
        )}
      </View>
      <Button fit variant="warning" label={t("swap")} onPress={onSwap} />
    </View>
  );
}

/** Asks in the bottom bar before anything that ends or clears a workout with sets in it. */
function Question({
  ask,
  done,
  total,
  onAsk,
  onFinish,
  onLeave,
  onRestart,
  onCancel,
}: {
  ask: Ask;
  done: number;
  total: number;
  onAsk: (ask: Ask | null) => void;
  onFinish: () => void;
  onLeave: () => void;
  onRestart: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("Live");
  const question = {
    finish: t("finishEarly", { done, total }),
    leave: t("leavePrompt", { done, total }),
    restart: t("restartPrompt", { done }),
    cancel: t("cancelPrompt", { done }),
  }[ask];
  return (
    <>
      <SpokenText urgent className="text-base font-medium text-foreground">
        {question}
      </SpokenText>
      <View className="flex-row gap-2">
        <Button large variant="secondary" label={t("keepGoing")} onPress={() => onAsk(null)} />
        {ask === "restart" ? (
          <Button large variant="danger" label={t("restartWorkout")} onPress={onRestart} />
        ) : ask === "cancel" ? (
          <Button large variant="danger" label={t("cancelWorkout")} onPress={onCancel} />
        ) : (
          <Button large label={t("finishAnyway")} onPress={onFinish} />
        )}
      </View>
      {ask === "leave" && (
        <>
          <View className="flex-row">
            <Button large variant="ghost" label={t("leaveForNow")} onPress={onLeave} />
          </View>
          <View className="flex-row gap-2">
            <Button
              variant="ghost"
              icon={RotateCcw}
              label={t("restart")}
              onPress={() => onAsk("restart")}
            />
            <Button
              variant="quietDanger"
              icon={Trash2}
              label={t("cancelWorkout")}
              onPress={() => onAsk("cancel")}
            />
          </View>
        </>
      )}
    </>
  );
}
