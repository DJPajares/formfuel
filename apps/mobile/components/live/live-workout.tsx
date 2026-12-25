import {
  EMPTY_GYM_SETS,
  type GymSets,
  latestSetsByExercise,
  learnAvailable,
  type LoadUnit,
  markNotAvailable,
  type SetValues,
  statusAt,
  stepAfterSet,
  supersetRangeOf,
  swapsIn,
  type SwapOption,
  toLocalDateString,
  type WorkoutDayRecord,
} from "@formfuel/shared";
import { useKeepAwake } from "expo-keep-awake";
import ArrowLeftRight from "lucide-react-native/icons/arrow-left-right";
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
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, BackHandler, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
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
import { useWaitingToSync } from "../../lib/stored";
import { useAlertState } from "../../lib/use-alert-state";
import type { Workout } from "../../lib/workouts";
import { AvailableAtLine, useGymWords } from "../available-at";
import { Button, IconButton } from "../button";
import { useColors } from "../colors";
import { hasDemo, InlineDemo, PlayDemo } from "../exercise-demo";
import { ExerciseGuide } from "../exercise-guide";
import { MuscleTags } from "../muscle-figure";
import { MuscleZoom } from "../muscle-zoom";
import { Dock } from "../screen";
import { ExerciseList } from "./exercise-list";
import { EMPTY_NOTE, type NoteDraft, NoteSheet } from "./note-sheet";
import { ReadinessCheck } from "./readiness-check";
import { RestBar } from "./rest-bar";
import { SetCard } from "./set-card";
import { SwapSheet } from "./swap-sheet";
import { TrainingAt } from "./training-at";
import { clock, useWords } from "./words";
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
  const words = useWords(unit);
  const insets = useSafeAreaInsets();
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
  const [guide, setGuide] = useState<number | null>(null);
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

  const openExercise = (index: number) => {
    setPicked(null);
    setStraightInto(null);
    setListOpen(false);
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
  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      latestClose.current();
      return true;
    });
    return () => back.remove();
  }, []);

  const [scroller, showSet] = useScrollTo(focus, listOpen);
  const activeKey = activeSet?.key;
  useEffect(() => {
    // The readiness check stays in view, until a set is opened by hand.
    if (activeKey && (!asksReadiness || picked)) showSet(activeKey);
  }, [activeKey, asksReadiness, picked, showSet]);

  return (
    <View
      className="flex-1 bg-background"
      style={{ paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}
    >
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
          ref={scroller.view}
          onScroll={scroller.onScroll}
          scrollEventThrottle={32}
          contentContainerClassName="w-full max-w-5xl gap-4 self-center p-4 md:px-8"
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
            <ExerciseList
              exercises={exercises}
              focus={workout ? focus : null}
              availability={availability}
              onOpen={openExercise}
              onGuide={setGuide}
            />
          ) : (
            <View className="gap-4 md:flex-row md:gap-6">
              <View className="gap-3 md:flex-2">
                <SupersetStrip exercises={exercises} focus={focus} onOpen={openExercise} />
                <ExerciseCard exercise={exercise} count={exercises.length} />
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
                    />
                  </View>
                ))}
                <View className="flex-row gap-2">
                  <Button
                    variant="outline"
                    icon={ArrowLeftRight}
                    label={t(exercise.swap ? "swapAgain" : "swap")}
                    accessibilityLabel={t("swapButtonLabel", { name: exercise.name })}
                    onPress={() => setSwapOpen(true)}
                  />
                  <Button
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
            </View>
          )}
        </ScrollView>
      </View>

      <Dock bottom={insets.bottom}>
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
        ) : allDone && workout ? (
          <View className="flex-row">
            <Button large icon={Check} label={t("finish")} onPress={finish} />
          </View>
        ) : listOpen ? (
          <View className="flex-row">
            <Button
              large
              icon={Play}
              label={t(done > 0 ? "overviewContinue" : "overviewStart")}
              onPress={() => openExercise(focus)}
            />
          </View>
        ) : (
          <View className="flex-row items-center gap-2">
            <IconButton
              large
              variant="outline"
              icon={ChevronLeft}
              label={t("previousExercise")}
              disabled={focus === 0}
              onPress={() => openExercise(focus - 1)}
            />
            {ctaSet ? (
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
                label={t("nextExercise")}
                onPress={() =>
                  openExercise(
                    Math.max(
                      0,
                      exercises.findIndex((ex) => nextSetOf(ex)),
                    ),
                  )
                }
              />
            )}
            <IconButton
              large
              variant="outline"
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
      {guide !== null && (
        <ExerciseGuide
          live
          // What is done today, with the exercises swapped in.
          exercises={exercises.map(({ planned, ...now }) => ({
            ...planned,
            exerciseId: now.id,
            name: now.name,
            primaryMuscles: [...now.primaryMuscles],
            secondaryMuscles: [...now.secondaryMuscles],
            cues: [...now.cues],
            videoUrl: now.videoUrl,
            animationClip: now.animationClip,
          }))}
          index={guide}
          previousSets={previousSets}
          availability={availability}
          onIndex={setGuide}
          onClose={() => setGuide(null)}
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
  const t = useTranslations("Live");
  const waiting = useWaitingToSync(clientId);
  return (
    <View className="border-b border-border px-2 pb-3 md:px-6">
      <View className="min-h-14 flex-row items-center gap-1">
        <IconButton icon={X} label={t("close")} onPress={onClose} />
        {onList && <IconButton icon={LayoutList} label={t("overviewOpen")} onPress={onList} />}
        <View className="flex-1 px-1">
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            className="text-base font-bold text-foreground"
          >
            {title}
          </Text>
          <Text numberOfLines={2} className="text-sm text-muted-foreground">
            {[
              t("progress", { done, total }),
              ...(focus === null
                ? []
                : [t(refused ? "refused" : waiting ? "savedHere" : "synced")]),
            ].join(" · ")}
          </Text>
        </View>
        {onFinish && (
          <View className="flex-row">
            <Pressable
              accessibilityRole="button"
              onPress={onFinish}
              className="min-h-12 justify-center rounded-full border border-border px-4 active:opacity-80"
            >
              <Text className="text-base font-semibold text-foreground">{t("finishShort")}</Text>
            </Pressable>
          </View>
        )}
      </View>
      <View className="flex-row gap-1.5 px-2 pt-1">
        {exercises.map(({ index, doneCount, sets }) => (
          <View
            key={index}
            className={`h-1.5 flex-1 overflow-hidden rounded-full ${
              index === focus ? "bg-primary/30" : "bg-surface-raised"
            }`}
          >
            <View
              className={`h-full rounded-full ${doneCount === sets.length ? "bg-success" : "bg-primary"}`}
              style={{ width: `${(doneCount / Math.max(1, sets.length)) * 100}%` }}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

function ExerciseCard({ exercise, count }: { exercise: LiveExercise; count: number }) {
  const t = useTranslations("Live");
  const { swap, planned, name, tag, index } = exercise;
  return (
    <View className="gap-2.5">
      <Text className="text-sm font-semibold text-muted-foreground">
        {tag
          ? t("exerciseOfSuperset", { number: index + 1, count, tag })
          : t("exerciseOf", { number: index + 1, count })}
      </Text>
      <View className="flex-row items-start gap-3 md:flex-col">
        <MuscleZoom
          key={exercise.id}
          name={name}
          primary={exercise.primaryMuscles}
          secondary={exercise.secondaryMuscles}
          className="h-[72px] w-24 md:aspect-[4/3] md:h-auto md:w-full"
        />
        <View className="flex-1 gap-2 md:flex-none">
          <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
            {name}
          </Text>
          {swap && (
            <Text className="text-sm text-muted-foreground">
              {t("swappedFrom", { name: planned.name })}
            </Text>
          )}
          <MuscleTags tags={exercise.primaryMuscles} />
        </View>
      </View>
      {/* By place too: another set of the same exercise starts closed. */}
      <HowTo key={`${index}:${exercise.id}`} exercise={exercise} />
    </View>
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

/** One tap from the demo, beside the cues while both are closed (PRD §7). */
function HowTo({ exercise }: { exercise: LiveExercise }) {
  const { name, cues } = exercise;
  const [cuesOpen, setCuesOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const demo = hasDemo(exercise);
  if (!demo && cues.length === 0) return null;
  return (
    <>
      {playing && <InlineDemo exercise={exercise} onClose={() => setPlaying(false)} />}
      <View className={cuesOpen ? "gap-2" : "flex-row gap-2"}>
        {demo && !playing && (
          <View className="flex-row">
            <PlayDemo fit name={name} onPress={() => setPlaying(true)} />
          </View>
        )}
        {cues.length > 0 && (
          <Cues
            cues={cues}
            open={cuesOpen}
            fill={!cuesOpen}
            short={demo && !playing}
            onOpen={setCuesOpen}
          />
        )}
      </View>
    </>
  );
}

/** The first cue, and the rest on a tap. */
function Cues({
  cues,
  open,
  fill,
  short,
  onOpen,
}: {
  cues: readonly string[];
  open: boolean;
  /** Takes what is left of a row. */
  fill: boolean;
  /** One line until it is opened. */
  short: boolean;
  onOpen: (open: boolean) => void;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  const more = cues.length > 1 || short;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t("cues")}: ${(open ? cues : cues.slice(0, 1)).join(". ")}`}
      accessibilityState={{ expanded: open }}
      disabled={!more}
      onPress={() => onOpen(!open)}
      className={`${fill ? "flex-1" : ""} min-h-12 flex-row items-center gap-2 rounded-xl bg-surface-raised/60 px-3.5 py-2.5`}
    >
      <View className="flex-1 gap-1.5">
        {(open ? cues : cues.slice(0, 1)).map((cue) => (
          <Text
            key={cue}
            numberOfLines={short && !open ? 1 : undefined}
            className="text-base text-foreground"
          >
            {cue}
          </Text>
        ))}
      </View>
      {more && (
        <View style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }}>
          <ChevronRight size={20} color={colors["muted-foreground"]} />
        </View>
      )}
    </Pressable>
  );
}

/** The superset the shown exercise is in: its members, done back to back (PRD §9.1). */
function SupersetStrip({
  exercises,
  focus,
  onOpen,
}: {
  exercises: readonly LiveExercise[];
  focus: number;
  onOpen: (index: number) => void;
}) {
  const t = useTranslations("Live");
  const range = supersetRangeOf(
    exercises.map((exercise) => exercise.planned),
    focus,
  );
  if (!range) return null;
  const members = exercises.slice(range.start, range.end + 1);
  // The last member holds the round's rest.
  const seconds = members.at(-1)!.planned.restSeconds;
  return (
    <View className="gap-3 rounded-2xl border border-border bg-surface p-3.5">
      <View>
        <Text className="text-base font-bold text-foreground">
          {t("supersetTitle", { letter: members[0]!.tag?.slice(0, -1) ?? "" })}
        </Text>
        <Text className="text-sm text-muted-foreground">
          {seconds > 0 ? t("supersetHintRest", { time: clock(seconds) }) : t("supersetHintNoRest")}
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-2">
        {members.map((member) => (
          <Pressable
            key={member.index}
            accessibilityRole="button"
            accessibilityState={{ selected: member.index === focus }}
            onPress={() => onOpen(member.index)}
            className={`min-h-12 max-w-full flex-row items-center gap-2 rounded-xl border px-3 py-2 active:opacity-80 ${
              member.index === focus ? "border-primary bg-primary/10" : "border-border"
            }`}
          >
            <Text className="text-base font-bold text-primary">{member.tag}</Text>
            <Text className="shrink text-base font-medium text-foreground">{member.name}</Text>
            <Text className="shrink-0 text-sm text-muted-foreground">
              {t("overviewSetsProgress", {
                done: member.doneCount,
                total: member.sets.length,
              })}
            </Text>
          </Pressable>
        ))}
      </View>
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
