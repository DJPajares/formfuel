import {
  EMPTY_GYM_SETS,
  groupWorkoutSections,
  isMuscle,
  type GymSets,
  latestSetsByExercise,
  learnAvailable,
  type LoadUnit,
  markNotAvailable,
  type SetValues,
  statusAt,
  supersetRangeOf,
  stepAfterSet,
  swapsIn,
  type SwapOption,
  toLocalDateString,
  type WorkoutDayRecord,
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
import { AccessibilityInfo, BackHandler, Pressable, ScrollView, View } from "react-native";
import { Text } from "../text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { Enter, Fill } from "../motion";
import { Press } from "../press";
import { type Availability, gymOf, saveGymSets, useAvailability } from "../../lib/availability";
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
import { allowAlerts, cancelRestAlert, setRestAlert } from "../../lib/rest-alert";
import { useAlertState } from "../../lib/use-alert-state";
import { useScrollbar } from "../../lib/use-scrollbar";
import type { Workout } from "../../lib/workouts";
import { AvailableAtLine, useGymWords } from "../available-at";
import { useBeside } from "../breakpoints";
import { Button, IconButton } from "../button";
import { Pill } from "../pill";
import { SyncLine } from "../nutrition/sync-line";
import { useColors } from "../colors";
import { hasDemo, InlineDemo, PlayDemo } from "../exercise-demo";
import { TopFade } from "../glow";
import { MuscleFigure } from "../muscle-figure";
import { MuscleZoom } from "../muscle-zoom";
import { Dock } from "../screen";
import { ExerciseJump } from "./exercise-jump";
import { EMPTY_NOTE, type NoteDraft, NoteSheet } from "./note-sheet";
import { ReadinessCheck } from "./readiness-check";
import { RestBar } from "./rest-bar";
import { EnteringSection, minutesOf } from "./section-info";
import { SessionOverview } from "./session-overview";
import { SetCard } from "./set-card";
import { SupersetCard } from "./superset-card";
import { SwapSheet } from "./swap-sheet";
import { TrainingAt } from "./training-at";
import { useWords } from "./words";
import { SpokenText } from "../spoken-text";

/** A second tap this soon was meant for the same set, not for the next one now under it. */
const DOUBLE_TAP_MS = 500;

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
  const insets = useSafeAreaInsets();
  const bar = useScrollbar();
  const beside = useBeside();
  const alerts = useAlertState();
  const [listOpen, setListOpen] = useState(workout === null);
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
  /** The exercise open in the overview's guide. */
  const [selected, setSelected] = useState<number | null>(null);
  const availability = useAvailability();
  const { gym, needsPick } = gymOf(availability?.gyms ?? [], workout?.place.gymId);
  /** The exercise a set just marked as available here, and what was known before. */
  const [learned, setLearned] = useState<{ exerciseId: string; before: GymSets } | null>(null);
  /** Undone in this workout, so not learned again. */
  const unlearned = useRef(new Set<string>());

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
  const { readinessEnergy = null, readinessSoreness = null } = workout?.session ?? {};
  // Until it is answered or skipped, or a set is done (PRD §16).
  const asksReadiness =
    workout !== null &&
    !workout.place.pulseSkipped &&
    logged === 0 &&
    (readinessEnergy === null || readinessSoreness === null);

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

  // The side the next exercise comes in from.
  const [came, setCame] = useState({ focus, turn: 0 });
  if (came.focus !== focus) setCame({ focus, turn: focus > came.focus ? 1 : -1 });
  const { turn } = came;

  const openExercise = (index: number) => {
    setPicked(null);
    setStraightInto(null);
    setListOpen(false);
    setSelected(null);
    setLearned(null);
    if (sessionId) {
      setPlace(sessionId, { focus: index });
      return;
    }
    startWorkout(clientId, day, { localDate: toLocalDateString(), scheduledId, focus: index });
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
    learnHere();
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
    if (step.restSeconds === 0) cancelRestAlert();
    AccessibilityInfo.announceForAccessibility(
      [
        t("setLogged", { name: words.taggedSet(exercise, set) }),
        ...(step.restSeconds > 0 ? [t("restStarted", { seconds: step.restSeconds })] : []),
      ].join(". "),
    );
  };

  /** A set logged at a known gym: the exercise is available there. Undone with one tap. */
  const learnHere = () => {
    setLearned(null);
    if (!availability || !gym || unlearned.current.has(`${exercise.id}:${gym.id}`)) return;
    const before = availability.of(exercise.id);
    const now = learnAvailable(before, gym.id);
    if (!now) return;
    saveGymSets(clientId, exercise.id, now, before);
    setLearned({ exerciseId: exercise.id, before: before ?? EMPTY_GYM_SETS });
  };

  const unlearn = () => {
    if (!learned || !availability || !gym) return;
    unlearned.current.add(`${learned.exerciseId}:${gym.id}`);
    const { exerciseId, before } = learned;
    saveGymSets(clientId, exerciseId, before, availability.of(exerciseId));
    setLearned(null);
  };

  const change = (set: LiveSet, values: SetValues) => {
    if (set.done) updateSet(clientId, set.done, values);
    else setDrafts((all) => ({ ...all, [set.key]: values }));
  };

  const swap = (option: SwapOption | null, notHere: boolean) => {
    if (notHere && availability && gym) {
      const before = availability.of(exercise.id);
      saveGymSets(clientId, exercise.id, markNotAvailable(before, gym.id), before);
    }
    setLearned(null);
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

  /** The guide shows another exercise than the one being done. */
  const elsewhere = selected !== null && selected !== focus;
  const [scroller, showSet] = useScrollTo(focus, listOpen);
  const activeKey = activeSet?.key;
  useEffect(() => {
    // The readiness check stays in view, until a set is opened by hand.
    if (activeKey && (!asksReadiness || picked)) showSet(activeKey);
  }, [activeKey, asksReadiness, picked, showSet]);

  return (
    <View
      className="flex-1 bg-background"
      style={{ paddingLeft: insets.left, paddingRight: insets.right }}
    >
      <TopFade opacity={0.1} className="absolute inset-x-0 top-0 h-56" />
      <Header
        clientId={clientId}
        title={day.title}
        exercises={exercises}
        focus={workout ? focus : null}
        done={done}
        total={total}
        refused={workout?.refused ?? false}
        onClose={close}
        onList={workout && !listOpen ? () => setListOpen(true) : null}
        onFinish={workout ? () => (allDone ? finish() : setAsk("finish")) : null}
      />

      <View ref={scroller.frame} collapsable={false} className="flex-1">
        <ScrollView
          {...bar}
          ref={scroller.view}
          onScroll={scroller.onScroll}
          scrollEventThrottle={32}
          contentContainerClassName="w-full max-w-[1200px] gap-4 self-center p-4 md:px-6"
        >
          {asksReadiness && sessionId && (
            <ReadinessCheck
              energy={readinessEnergy}
              soreness={readinessSoreness}
              onPick={(field, value) => setReadiness(clientId, sessionId, field, value)}
              onSkip={() => setPlace(sessionId, { pulseSkipped: true })}
            />
          )}
          {listOpen ? (
            <SessionOverview
              description={day.description}
              exercises={exercises}
              previousSets={previousSets}
              started={workout !== null}
              focus={focus}
              selected={selected}
              availability={availability}
              onSelect={setSelected}
              onTop={scroller.toTop}
              onGo={openExercise}
            />
          ) : (
            <>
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
                onOpen={(index, set) => {
                  if (index !== focus) openExercise(index);
                  setPicked(set?.key ?? null);
                }}
              />
              <Enter key={focus} x={turn * 24} y={0} className="gap-4 md:flex-row md:gap-6">
                <View className="gap-3 rounded-2xl border border-border bg-surface p-3.5 md:flex-2 md:rounded-none md:border-0 md:bg-transparent md:p-0">
                  <ExerciseJump exercises={exercises} focus={focus} onJump={openExercise} />
                  <ExerciseCard exercise={exercise}>
                    {availability && sessionId && (
                      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
                        {availability.gyms.length > 0 && (
                          <TrainingAt
                            gyms={availability.gyms}
                            gym={gym}
                            needsPick={needsPick}
                            onPick={(gymId) => {
                              setLearned(null);
                              setPlace(sessionId, { gymId });
                            }}
                          />
                        )}
                        <AvailableAtLine
                          live
                          availability={availability}
                          exerciseId={exercise.id}
                          name={exercise.name}
                        />
                      </View>
                    )}
                  </ExerciseCard>
                  {gym && learned?.exerciseId === exercise.id && (
                    <Learned gym={gym.name} onUndo={unlearn} />
                  )}
                  {gym && availability && (
                    <NotHere
                      availability={availability}
                      exerciseId={exercise.id}
                      gym={gym}
                      onSwap={() => setSwapOpen(true)}
                    />
                  )}
                </View>
                <View className="gap-2.5 md:flex-3">
                  {exercise.sets.map((set) => (
                    <View key={set.key} ref={scroller.row(set.key)} collapsable={false}>
                      <SetCard
                        exercise={exercise}
                        set={set}
                        unit={unit}
                        active={set.key === activeKey}
                        note={
                          set.done && set.done.exerciseId !== exercise.id
                            ? t("doneAs", {
                                name: nameOf(day, swaps, set.done.exerciseId) ?? t("untitled"),
                              })
                            : null
                        }
                        onSelect={() => setPicked(set.key)}
                        onChange={(values) => change(set, values)}
                        onUndo={() => set.done && undoSet(clientId, set.done)}
                        onTimerStart={() => rest && sessionId && clearRest(sessionId)}
                        onLog={() => complete(set)}
                      />
                    </View>
                  ))}
                  <View className="flex-row gap-2">
                    <Button
                      variant="outline"
                      fit={beside}
                      icon={ArrowLeftRight}
                      label={t(exercise.swap ? "swapAgain" : "swap")}
                      accessibilityLabel={t("swapButtonLabel", { name: exercise.name })}
                      onPress={() => setSwapOpen(true)}
                    />
                    <Button
                      fit={beside}
                      variant={pain ? "danger" : "outline"}
                      icon={pain ? TriangleAlert : MessageSquarePlus}
                      label={t("noteButton", { count: notes.length })}
                      accessibilityLabel={[
                        t("noteButtonLabel", { name: exercise.name, count: notes.length }),
                        ...(pain ? [t("painFlag")] : []),
                      ].join(", ")}
                      onPress={() => setNoteOpen(noteKey)}
                    />
                  </View>
                </View>
              </Enter>
            </>
          )}
        </ScrollView>
      </View>

      <Dock narrow bottom={insets.bottom}>
        {rest && sessionId && !ask && (
          <RestBar
            rest={rest}
            upNext={upNext}
            alerts={alerts}
            onExtend={() => extendRest(sessionId)}
            onDone={() => clearRest(sessionId)}
          />
        )}
        {straightInto === focus && !rest && !ask && !listOpen && (
          <View
            accessibilityLiveRegion="polite"
            className="rounded-2xl border border-primary/50 bg-primary/10 px-4 py-3"
          >
            <Text className="text-base font-bold text-foreground">
              {t("supersetStraightInto", { name: exercise.name })}
            </Text>
            <Text className="text-sm text-muted-foreground">{t("supersetStraightIntoHint")}</Text>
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
                  variant="outline"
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
            {beside ? (
              <Button
                large
                fit
                variant="outline"
                icon={ChevronLeft}
                label={t("previous")}
                accessibilityLabel={t("previousExercise")}
                disabled={focus === 0}
                onPress={() => openExercise(focus - 1)}
              />
            ) : (
              <IconButton
                large
                variant="outline"
                icon={ChevronLeft}
                label={t("previousExercise")}
                disabled={focus === 0}
                onPress={() => openExercise(focus - 1)}
              />
            )}
            {allDone ? (
              <Button large icon={Check} label={t("finish")} onPress={finish} />
            ) : ctaSet ? (
              <Button
                large
                icon={Check}
                label={t("completeSet", {
                  // Never split inside "Warm-up", or between a load and its unit.
                  name: words.taggedSet(exercise, ctaSet).replaceAll("-", "\u2011"),
                  reading: words.reading(exercise.mode, ctaSet.values).replaceAll(" ", "\u00a0"),
                })}
                onPress={() => complete(ctaSet)}
              />
            ) : (
              <Button
                large
                label={
                  nextGroup.start > focus
                    ? tSection("startSection", { section: nextGroup.section })
                    : t("nextExercise")
                }
                onPress={() => openExercise(nextOpen)}
              />
            )}
            {beside ? (
              <Button
                large
                fit
                variant="outline"
                iconAfter={ChevronRight}
                label={t("next")}
                accessibilityLabel={t("nextExercise")}
                disabled={focus === exercises.length - 1}
                onPress={() => openExercise(focus + 1)}
              />
            ) : (
              <IconButton
                large
                variant="outline"
                icon={ChevronRight}
                label={t("nextExercise")}
                disabled={focus === exercises.length - 1}
                onPress={() => openExercise(focus + 1)}
              />
            )}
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

/** The name of an exercise a set may have been logged as: planned, or swapped in. */
const nameOf = (
  day: WorkoutDayRecord,
  swaps: Readonly<Record<number, SwapOption>>,
  id: string,
): string | undefined =>
  day.exercises.find((exercise) => exercise.exerciseId === id)?.name ??
  [...Object.values(swaps), ...day.exercises.flatMap((ex) => ex.alternatives)].find(
    (option) => option.id === id,
  )?.name;

/** Keeps the open set in view, and starts each exercise at the top. */
function useScrollTo(focus: number, listOpen: boolean) {
  const view = useRef<ComponentRef<typeof ScrollView>>(null);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const rows = useRef(new Map<string, ComponentRef<typeof View>>());
  const offset = useRef(0);
  const [refs] = useState(() => ({
    view,
    frame,
    toTop: () => view.current?.scrollTo({ y: 0, animated: false }),
    onScroll: (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
    row: (key: string) => (row: ComponentRef<typeof View> | null) => {
      if (row) rows.current.set(key, row);
      else rows.current.delete(key);
    },
  }));
  const show = useCallback((key: string) => {
    // After the card has opened, so its full height counts.
    requestAnimationFrame(() =>
      frame.current?.measureInWindow((_x, top, _w, height) =>
        rows.current.get(key)?.measureInWindow((_rx, y, _rw, rowHeight) => {
          const below = y + rowHeight - (top + height);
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
  const shown = listOpen ? "list" : focus;
  const last = useRef(shown);
  useEffect(() => {
    if (last.current === shown) return;
    last.current = shown;
    view.current?.scrollTo({ y: 0, animated: false });
  }, [shown]);
  return [refs, show] as const;
}

function Header({
  clientId,
  title,
  exercises,
  focus,
  done,
  total,
  refused,
  onClose,
  onList,
  onFinish,
}: {
  clientId: string;
  title: string;
  exercises: readonly LiveExercise[];
  focus: number | null;
  done: number;
  total: number;
  refused: boolean;
  onClose: () => void;
  onList: (() => void) | null;
  onFinish: (() => void) | null;
}) {
  const colors = useColors();
  const t = useTranslations("Live");
  const tSection = useTranslations("WorkoutSections");
  const planned = exercises.map((exercise) => exercise.planned);
  const groups = groupWorkoutSections(planned);
  const sectioned = groups.length > 1;
  const current = focus === null ? null : groups.filter(({ start }) => start <= focus).at(-1);
  const { top } = useSafeAreaInsets();
  return (
    // Behind the status bar too, so the light over the page doesn't show as a band there.
    <View className="border-b border-border bg-background/90" style={{ paddingTop: top }}>
      <View className="w-full max-w-[1200px] gap-2 self-center px-3 py-2 md:px-6">
        <View className="flex-row items-center gap-1">
          {/* The sides are as wide as each other, so the title stays in the middle. */}
          <View className="min-w-25 flex-1 flex-row items-center gap-1 sm:min-w-44">
            <IconButton icon={X} label={t("close")} onPress={onClose} />
            {onList && (
              <Press
                accessibilityRole="button"
                accessibilityLabel={t("overviewOpen")}
                onPress={onList}
                className="h-12 min-w-12 flex-row items-center justify-center gap-1.5 rounded-full px-3 active:opacity-80"
              >
                <LayoutList size={20} color={colors.foreground} style={{ flexShrink: 0 }} />
                <Text className="hidden text-sm font-semibold text-foreground sm:flex">
                  {t("overview")}
                </Text>
              </Press>
            )}
          </View>
          <View className="shrink items-center">
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              className="text-sm font-semibold tracking-wide text-primary uppercase"
            >
              {title}
            </Text>
            <SyncLine clientId={clientId} refused={refused} />
          </View>
          <View className="min-w-25 flex-1 flex-row justify-end sm:min-w-44">
            {onFinish && (
              <Button
                fit
                round
                variant={done === total ? "primary" : "outline"}
                label={t("finishShort")}
                onPress={onFinish}
              />
            )}
          </View>
        </View>
        <View
          accessible
          accessibilityLabel={t("progress", { done, total })}
          className={`flex-row ${sectioned ? "gap-3" : "gap-1.5"}`}
        >
          {groups.map((group) => (
            <View
              key={group.start}
              className="gap-1"
              style={{ flexGrow: Math.max(group.items.length, 2), flexBasis: 0 }}
            >
              <View className="h-2 flex-row items-center gap-1.5">
                {runsOf(planned, group.start, group.items.length).map(({ from, to }) => (
                  <Segment
                    key={from}
                    exercises={exercises.slice(from, to + 1)}
                    current={focus !== null && focus >= from && focus <= to}
                  />
                ))}
              </View>
              {sectioned && (
                <Text
                  numberOfLines={1}
                  className={`text-xs ${
                    group === current ? "font-semibold text-foreground" : "text-muted-foreground"
                  }`}
                >
                  {tSection(group.section)}
                </Text>
              )}
            </View>
          ))}
        </View>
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
      className={`overflow-hidden rounded-full bg-surface-raised ${
        current ? "h-2 border border-primary/50" : "h-1.5"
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
function ExerciseCard({ exercise, children }: { exercise: LiveExercise; children: ReactNode }) {
  const t = useTranslations("Live");
  const tDemo = useTranslations("ExerciseDemo");
  const tMuscle = useTranslations("Muscles");
  const colors = useColors();
  const beside = useBeside();
  const { id, swap, planned, name, cues, primaryMuscles, secondaryMuscles } = exercise;
  /** The exercise whose demo plays: another one starts closed. */
  const [playing, setPlaying] = useState<string | null>(null);
  const demo = hasDemo(exercise);
  const open = playing === id;
  const zoom = { name, primary: primaryMuscles, secondary: secondaryMuscles };
  return (
    <>
      <View className="flex-row items-center gap-3">
        {!beside &&
          (demo ? (
            <Press
              accessibilityRole="button"
              accessibilityLabel={tDemo(open ? "hideFor" : "playFor", { name })}
              onPress={() => setPlaying(open ? null : id)}
              className="active:opacity-80"
            >
              <View className="h-14 w-[75px] overflow-hidden rounded-xl border border-border bg-background">
                <MuscleFigure primary={primaryMuscles} secondary={secondaryMuscles} />
              </View>
              <View className="absolute -right-1.5 -bottom-1.5 size-7 items-center justify-center rounded-full border-3 border-surface bg-primary">
                <Play
                  size={12}
                  color={colors["primary-foreground"]}
                  fill={colors["primary-foreground"]}
                />
              </View>
            </Press>
          ) : (
            <MuscleZoom key={id} {...zoom} className="h-14 w-[75px]" />
          ))}
        <View className="flex-1 gap-1.5">
          <Text
            accessibilityRole="header"
            className="text-xl font-bold text-foreground md:text-2xl"
          >
            {name}
          </Text>
          {swap && (
            <Text className="text-sm text-muted-foreground">
              {t("swappedFrom", { name: planned.name })}
            </Text>
          )}
          {primaryMuscles.length > 0 && (
            <View className="flex-row flex-wrap gap-1.5">
              {primaryMuscles.slice(0, 2).map((tag) => (
                <Pill key={tag} small label={isMuscle(tag) ? tMuscle(tag) : tag} />
              ))}
            </View>
          )}
          {children}
        </View>
      </View>
      {open && <InlineDemo exercise={exercise} onClose={() => setPlaying(null)} />}
      {beside ? (
        <>
          {!open && (
            <View>
              <MuscleZoom
                key={id}
                {...zoom}
                large
                className="aspect-[4/3] w-full border border-border bg-surface p-2"
              />
              {demo && (
                <View className="absolute right-3 bottom-3">
                  <PlayDemo filled name={name} onPress={() => setPlaying(id)} />
                </View>
              )}
            </View>
          )}
          {cues.length > 0 && (
            <View
              accessibilityLabel={t("cues")}
              className="gap-2 rounded-2xl border border-border bg-surface p-3.5"
            >
              {cues.map((cue, i) => (
                <View key={`${i}:${cue}`} accessible className="flex-row gap-2">
                  <Text className="text-sm font-semibold text-primary">{i + 1}</Text>
                  <Text className="flex-1 text-sm text-muted-foreground">{cue}</Text>
                </View>
              ))}
            </View>
          )}
        </>
      ) : (
        // By place too: another set of the same exercise starts closed.
        <HowTo
          key={`${exercise.index}:${id}`}
          name={name}
          cues={cues}
          onPlay={demo && !open ? () => setPlaying(id) : null}
        />
      )}
    </>
  );
}

/** What logging a set taught: the exercise is at this gym. */
function Learned({ gym, onUndo }: { gym: string; onUndo: () => void }) {
  const t = useTranslations("AvailableAt");
  const colors = useColors();
  return (
    <View className="flex-row items-center gap-2">
      <Check size={16} color={colors.primary} />
      <SpokenText className="flex-1 text-sm text-muted-foreground">
        {t("learnedShort", { gym })}
      </SpokenText>
      <Button fit variant="ghost" label={t("undo")} onPress={onUndo} />
    </View>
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
    <View className="flex-row items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 py-2 pr-2 pl-4">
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
      <Button fit variant="outline" label={t("swap")} onPress={onSwap} />
    </View>
  );
}

/** One tap from the demo, beside the first cue while they are closed (PRD §7). */
function HowTo({
  name,
  cues,
  onPlay,
}: {
  name: string;
  cues: readonly string[];
  /** Null without a demo, or while it plays. */
  onPlay: (() => void) | null;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  const [open, setOpen] = useState(false);
  if (!onPlay && cues.length === 0) return null;
  return (
    <View className={open ? "gap-2" : "flex-row gap-2"}>
      {onPlay && (
        <View className="flex-row">
          <PlayDemo filled name={name} onPress={onPlay} />
        </View>
      )}
      {cues.length > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("cues")}: ${(open ? cues : cues.slice(0, 1)).join(". ")}`}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          className={`${open ? "" : "flex-1"} min-h-12 flex-row items-center gap-2 rounded-xl bg-surface-raised/70 px-3 py-2.5`}
        >
          <Text className={`text-sm font-semibold text-primary ${open ? "self-start" : ""}`}>
            {t("cuePreview")}
          </Text>
          <View className="flex-1 gap-1.5">
            {(open ? cues : cues.slice(0, 1)).map((cue) => (
              <Text
                key={cue}
                numberOfLines={open ? undefined : 1}
                className="text-sm text-muted-foreground"
              >
                {cue}
              </Text>
            ))}
          </View>
          <View style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }}>
            <ChevronRight size={20} color={colors["muted-foreground"]} />
          </View>
        </Pressable>
      )}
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
        <Button variant="outline" label={t("keepGoing")} onPress={() => onAsk(null)} />
        {ask === "restart" ? (
          <Button variant="danger" label={t("restartWorkout")} onPress={onRestart} />
        ) : ask === "cancel" ? (
          <Button variant="danger" label={t("cancelWorkout")} onPress={onCancel} />
        ) : (
          <Button label={t("finishAnyway")} onPress={onFinish} />
        )}
      </View>
      {ask === "leave" && (
        <>
          <View className="flex-row">
            <Button variant="secondary" label={t("leaveForNow")} onPress={onLeave} />
          </View>
          <View className="flex-row gap-2">
            <Button
              variant="ghost"
              icon={RotateCcw}
              label={t("restart")}
              onPress={() => onAsk("restart")}
            />
            <Button
              variant="ghost"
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
