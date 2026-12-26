import {
  createExerciseDraft,
  estimateDaySeconds,
  type ExerciseOption,
  groupWorkoutSections,
  insertExercises,
  insertSuperset,
  isLinkedToNext,
  joinSuperset,
  linkExercise,
  type LoadUnit,
  moveExercise,
  moveExerciseTo,
  newExerciseEntry,
  type PlanExerciseDraft,
  type QuickAddInput,
  removeExercise,
  replaceExercise,
  type RestMode,
  restModeOf,
  restoreExercise,
  supersetRangeOf,
  supersetSlotsOf,
  withCategory,
  withSectionsKept,
  WORKOUT_LIMITS,
  type WorkoutSection,
} from "@formfuel/shared";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUpDown from "lucide-react-native/icons/arrow-up-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Layers from "lucide-react-native/icons/layers";
import LayoutGrid from "lucide-react-native/icons/layout-grid";
import Plus from "lucide-react-native/icons/plus";
import Search from "lucide-react-native/icons/search";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import { type ReactNode, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import type { Library } from "../../lib/exercises";
import type { LucideIcon } from "lucide-react-native";
import { useBeside } from "../breakpoints";
import { Button, IconButton } from "../button";
import { useColors } from "../colors";
import { SectionDot } from "../live/section-info";
import { MuscleThumb } from "../muscle-figure";
import { type Notice, NoticeBar } from "../notice-bar";
import { Screen, useScroller } from "../screen";
import { DragGrip, type DragOrder, DragRow, useDragOrder } from "./drag-order";
import { ExerciseForm } from "./exercise-form";
import { ExercisePicker, type PickMode } from "./exercise-picker";
import { ExerciseSheet } from "./exercise-sheet";
import { SupersetSheet } from "./superset-sheet";
import { useExerciseWords, usePlanWords } from "./words";

const SET_MARK = {
  warmup: "bg-set-warmup",
  working: "bg-set-working",
  drop: "bg-set-drop",
} as const;

type Update = (updater: (list: PlanExerciseDraft[]) => PlanExerciseDraft[]) => void;

type Open =
  | { sheet: "exercise"; id: string }
  /** `id` is its first exercise's. */
  | { sheet: "superset"; id: string }
  | { sheet: "picker"; mode: PickMode; joinId: string | null }
  | { sheet: "create"; name: string; typed: QuickAddInput; joinId: string | null };

/**
 * The screen that edits one workout, of a calendar or a plan: its exercises by section, each
 * opening its sets, and the picker that adds more (PRD §6.1).
 */
export function WorkoutEditor({
  top,
  aside,
  header,
  warning,
  exercises,
  library,
  unit,
  clientId,
  update,
}: {
  /** Above it all, such as the plan it is in. */
  top?: ReactNode;
  /** Beside the workout, where there is room. */
  aside?: ReactNode;
  /** The workout's title and what is said about it. */
  header: ReactNode;
  /** Stays in view above the main button, such as that the last changes aren't saved. */
  warning?: ReactNode;
  exercises: PlanExerciseDraft[];
  library: Library;
  unit: LoadUnit;
  /** Whose workout it is, to show what they did last time. */
  clientId: string | null;
  /** Changes the newest exercises, so two quick taps both count. */
  update: Update;
}) {
  const t = useTranslations("Editor");
  const tSection = useTranslations("WorkoutSections");
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [ordering, setOrdering] = useState(false);
  /** The coach's own exercises made here, which the library was loaded without. */
  const [created, setCreated] = useState<ExerciseOption[]>([]);
  const known = new Set(library.exercises.map(({ id }) => id));
  const all: Library = {
    ...library,
    exercises: [...library.exercises, ...created.filter(({ id }) => !known.has(id))],
  };

  const slots = supersetSlotsOf(exercises);
  const groups = groupWorkoutSections(withCategory(exercises));
  const sections = groups.flatMap(({ section, items }) => items.map(() => section));
  const room = WORKOUT_LIMITS.exercises - exercises.length;
  /** With room for them, the grips and buttons that move an exercise are always there. */
  const beside = useBeside();
  const reordering = ordering && !beside && exercises.length > 1;
  const close = () => setOpen(null);

  function say(next: Notice) {
    setNotice(next);
    AccessibilityInfo.announceForAccessibility(next.text);
  }

  function show(next: Open) {
    setNotice(null);
    setOpen(next);
  }

  function add(chosen: readonly ExerciseOption[], typed: QuickAddInput, joinId: string | null) {
    const joined =
      joinId !== null &&
      supersetRangeOf(
        exercises,
        exercises.findIndex(({ id }) => id === joinId),
      );
    const entries = chosen
      .slice(0, room)
      .map((option) => newExerciseEntry(option, joined ? undefined : typed));
    if (entries.length === 0) return;
    update((list) =>
      joined ? joinSuperset(list, joinId!, entries) : insertExercises(list, entries),
    );
    close();
    say({
      text:
        entries.length === 1
          ? t("added", { name: entries[0]!.exercise.name })
          : t("addedCount", { count: entries.length }),
    });
  }

  function move(item: PlanExerciseDraft, direction: -1 | 1) {
    const { name } = item.exercise;
    const from = exercises.findIndex(({ id }) => id === item.id);
    const to = moveExercise(exercises, item.id, direction).findIndex(({ id }) => id === item.id);
    update((list) => moveExercise(list, item.id, direction));
    AccessibilityInfo.announceForAccessibility(
      from === to ? t("leftSuperset", { name }) : t("moved", { name, position: to + 1 }),
    );
  }

  /** Dropped inside a superset, it joins it. */
  const scroller = useScroller();
  const order = useDragOrder(scroller, (from, to) => {
    const item = exercises[from];
    if (!item) return;
    update((list) => withSectionsKept(list, item.id, (l) => moveExerciseTo(l, from, to)));
    AccessibilityInfo.announceForAccessibility(
      t("moved", { name: item.exercise.name, position: to + 1 }),
    );
  });

  function remove(item: PlanExerciseDraft) {
    update((list) => removeExercise(list, item.id));
    close();
    say({
      text: t("removed", { name: item.exercise.name }),
      undo: () => {
        update((list) => restoreExercise(list, exercises, item.id));
        say({ text: t("putBack", { name: item.exercise.name }) });
      },
    });
  }

  /** The first exercise's id of the superset at this place. */
  const supersetAt = (index: number) => {
    const range = supersetRangeOf(exercises, index);
    return range && exercises[range.start]!.id;
  };
  /** The last of a superset that can still take another. */
  const growable = (index: number) => {
    const range = supersetRangeOf(exercises, index);
    return (
      room > 0 && range?.end === index && range.end - range.start + 1 < WORKOUT_LIMITS.superset
    );
  };
  const at = (id: string) => exercises.findIndex((ex) => ex.id === id);
  const opened = open?.sheet === "exercise" ? at(open.id) : -1;
  const openedItem = exercises[opened];
  const superset = open?.sheet === "superset" ? supersetRangeOf(exercises, at(open.id)) : null;
  const joinId = open?.sheet === "picker" ? open.joinId : null;
  const joining = joinId === null ? null : supersetRangeOf(exercises, at(joinId));

  return (
    <>
      <Screen
        scroller={scroller}
        footer={
          <>
            {warning}
            {notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
            <View className={aside ? "pl-78" : ""}>
              {room > 0 ? (
                <AddBar
                  onOpen={(mode) => show({ sheet: "picker", mode, joinId: null })}
                  room={room}
                />
              ) : (
                <Text className="text-sm text-muted-foreground">
                  {t("fullWorkout", { max: WORKOUT_LIMITS.exercises })}
                </Text>
              )}
            </View>
          </>
        }
      >
        {top}
        <View className={aside ? "flex-row items-start gap-6" : ""}>
          {aside && <View className="w-72 gap-4">{aside}</View>}
          <View
            className={`gap-4 ${aside ? "flex-share" : ""} ${
              top ? "md:rounded-2xl md:border md:border-border md:bg-card md:p-5" : ""
            }`}
          >
            {header}
            {exercises.length === 0 && (
              <View className="gap-1 rounded-2xl border border-border bg-card p-4">
                <Text className="text-lg font-semibold text-card-foreground">
                  {t("emptyTitle")}
                </Text>
                <Text className="text-base text-muted-foreground">{t("emptyBody")}</Text>
              </View>
            )}
            {exercises.length > 1 && !beside && (
              <View className="flex-row self-end">
                <Button
                  small
                  fit
                  variant={reordering ? "secondary" : "ghost"}
                  icon={reordering ? Check : ArrowUpDown}
                  label={t(reordering ? "reorderDone" : "reorder")}
                  onPress={() => setOrdering(!reordering)}
                />
              </View>
            )}
            {groups.map(({ section, start, items }) => (
              <View
                key={exercises[start]!.id}
                className="gap-2"
                // The section of the row being dragged goes over the others.
                style={holds(order, start, items.length) && { zIndex: 10, elevation: 10 }}
              >
                {groups.length > 1 && (
                  <SectionTitle
                    section={section}
                    title={tSection(section)}
                    detail={t("sectionMeta", {
                      count: items.length,
                      minutes: Math.max(1, Math.round(estimateDaySeconds(items) / 60)),
                    })}
                  />
                )}
                {exercises.slice(start, start + items.length).map((item, offset) => {
                  const index = start + offset;
                  const slot = slots[index] ?? null;
                  return (
                    <View
                      key={item.id}
                      className={slot ? "gap-2 border-l-4 border-primary pl-2.5" : undefined}
                      style={holds(order, index, 1) && { zIndex: 10, elevation: 10 }}
                    >
                      {slot?.first && (
                        <View className="min-h-12 flex-row items-center justify-between gap-2">
                          <View className="flex-1">
                            <Text className="text-xs font-bold tracking-wider text-primary uppercase">
                              {t("superset", { letter: slot.letter })}
                            </Text>
                            <Text className="text-xs text-muted-foreground">
                              {t("supersetHint")}
                            </Text>
                          </View>
                          {!reordering && (
                            <Button
                              small
                              fit
                              variant="ghost"
                              icon={SlidersHorizontal}
                              label={t("edit")}
                              accessibilityLabel={t("editSuperset", { letter: slot.letter })}
                              onPress={() => show({ sheet: "superset", id: item.id })}
                            />
                          )}
                        </View>
                      )}
                      <DragRow index={index} order={order}>
                        <ExerciseRow
                          item={item}
                          tag={slot?.tag ?? String(offset + 1)}
                          inSuperset={slot !== null}
                          restMode={restModeOf(exercises, index)}
                          moving={
                            reordering || (beside && exercises.length > 1)
                              ? {
                                  first: index === 0,
                                  last: index === exercises.length - 1,
                                  go: (direction) => move(item, direction),
                                  grip: <DragGrip index={index} order={order} />,
                                }
                              : null
                          }
                          onPress={() => show({ sheet: "exercise", id: item.id })}
                        />
                      </DragRow>
                      {!reordering && growable(index) && (
                        <View className="flex-row">
                          <Button
                            small
                            fit
                            variant="quiet"
                            icon={Plus}
                            label={t("supersetAddExercise", { letter: slot?.letter ?? "" })}
                            onPress={() =>
                              show({ sheet: "picker", mode: "single", joinId: supersetAt(index) })
                            }
                          />
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      </Screen>
      {open?.sheet === "exercise" && openedItem && (
        <ExerciseSheet
          key={openedItem.id}
          item={openedItem}
          place={
            slots[opened]?.tag ?? t("position", { position: opened + 1, total: exercises.length })
          }
          unit={unit}
          clientId={clientId}
          restMode={restModeOf(exercises, opened)}
          section={sections[opened] as WorkoutSection}
          nextName={exercises[opened + 1]?.exercise.name ?? null}
          linked={isLinkedToNext(exercises, opened)}
          first={opened === 0}
          last={opened === exercises.length - 1}
          onChange={(next) => update((list) => replaceExercise(list, next))}
          onMove={(direction) => move(openedItem, direction)}
          onLink={(linked) => {
            update((list) => linkExercise(list, openedItem.id, linked));
            AccessibilityInfo.announceForAccessibility(
              t(linked ? "linked" : "unlinked", {
                name: openedItem.exercise.name,
                next: exercises[opened + 1]?.exercise.name ?? "",
              }),
            );
          }}
          onRemove={() => remove(openedItem)}
          onClose={close}
        />
      )}
      {open?.sheet === "superset" && superset && (
        <SupersetSheet
          letter={slots[superset.start]?.letter ?? ""}
          members={exercises.slice(superset.start, superset.end + 1)}
          room={room}
          update={update}
          onEdit={(id) => setOpen({ sheet: "exercise", id })}
          onAdd={() => setOpen({ sheet: "picker", mode: "single", joinId: open.id })}
          onSplit={() => {
            close();
            say({ text: t("splitDone", { letter: slots[superset.start]?.letter ?? "" }) });
          }}
          onClose={close}
        />
      )}
      {open?.sheet === "picker" && (
        <ExercisePicker
          library={all}
          clientId={clientId}
          room={room}
          initialMode={open.mode}
          joining={
            joining && {
              letter: slots[joining.start]?.letter ?? "",
              count: joining.end - joining.start + 1,
            }
          }
          onAdd={(chosen, typed) => add(chosen, typed, joinId)}
          onAddSuperset={(chosen, setup) => {
            const entries = chosen.map(createExerciseDraft);
            update((list) => insertSuperset(list, entries, setup));
            close();
            say({
              text: t("supersetAdded", { names: chosen.map(({ name }) => name).join(" + ") }),
            });
          }}
          onCreate={(name, typed) => setOpen({ sheet: "create", name, typed, joinId })}
          onClose={close}
        />
      )}
      {open?.sheet === "create" && (
        <ExerciseForm
          initialName={open.name}
          options={all.exercises}
          saveLabel={t("createAndAdd")}
          onUse={(exercise) => add([exercise], open.typed, open.joinId)}
          onSaved={(exercise) => {
            setCreated((last) => [...last, exercise]);
            add([exercise], open.typed, open.joinId);
          }}
          onClose={close}
        />
      )}
    </>
  );
}

/** Whether the row being dragged is one of these. */
const holds = ({ drag }: DragOrder, start: number, count: number) =>
  drag !== null && drag.from >= start && drag.from < start + count;

function SectionTitle({
  section,
  title,
  detail,
}: {
  section: WorkoutSection;
  title: string;
  detail: string;
}) {
  return (
    <View className="mt-1 h-11 flex-row items-center gap-2.5 rounded-lg bg-surface-raised px-2.5">
      <SectionDot section={section} />
      <Text accessibilityRole="header" className="flex-1 text-base font-bold text-foreground">
        {title}
      </Text>
      <Text className="shrink-0 text-sm text-muted-foreground">{detail}</Text>
    </View>
  );
}

/** Opens the list to add from, or the same for a superset; it stays at the bottom, in thumb reach. */
function AddBar({ room, onOpen }: { room: number; onOpen: (mode: PickMode) => void }) {
  const t = useTranslations("Editor");
  const colors = useColors();
  const beside = useBeside();
  return (
    <View className="flex-row items-center rounded-2xl border border-input bg-surface-raised pr-1">
      <Press
        accessibilityRole="button"
        onPress={() => onOpen("single")}
        className="h-14 flex-1 flex-row items-center gap-3 px-4 active:opacity-80"
      >
        <Search size={20} color={colors["muted-foreground"]} />
        <Text className="text-base text-muted-foreground">{t("addPlaceholder")}</Text>
      </Press>
      {beside ? (
        <>
          {room > 1 && (
            <Button
              small
              fit
              variant="ghost"
              icon={Layers}
              label={t("supersetShort")}
              accessibilityLabel={t("addSuperset")}
              onPress={() => onOpen("superset")}
            />
          )}
          <Button
            small
            fit
            variant="ghost"
            icon={LayoutGrid}
            label={t("browse")}
            onPress={() => onOpen("single")}
          />
        </>
      ) : (
        <>
          {room > 1 && (
            <IconButton icon={Layers} label={t("addSuperset")} onPress={() => onOpen("superset")} />
          )}
          <IconButton icon={LayoutGrid} label={t("browse")} onPress={() => onOpen("single")} />
        </>
      )}
    </View>
  );
}

function ExerciseRow({
  item,
  tag,
  inSuperset,
  restMode,
  moving,
  onPress,
}: {
  item: PlanExerciseDraft;
  /** Its number in the section, or "A1" in a superset. */
  tag: string;
  inSuperset: boolean;
  restMode: RestMode;
  /** A grip and buttons that move it. On a phone they take the place of opening it. */
  moving: {
    first: boolean;
    last: boolean;
    go: (direction: -1 | 1) => void;
    /** Drags it instead. */
    grip: ReactNode;
  } | null;
  onPress: () => void;
}) {
  const t = useTranslations("Editor");
  const colors = useColors();
  const words = usePlanWords();
  const exerciseWords = useExerciseWords();
  const beside = useBeside();
  const { name, primaryMuscles } = item.exercise;
  const { scheme, detail } = words.prescription(item, restMode);
  const text = (
    <>
      {/* On a phone, reordering needs the width for its grip and buttons. */}
      {(!moving || beside) && (
        <View
          className={`h-7 min-w-7 items-center justify-center rounded-lg px-1 ${
            inSuperset ? "bg-primary" : "bg-surface-raised"
          }`}
        >
          <Text
            className={`text-xs font-bold ${inSuperset ? "text-primary-foreground" : "text-muted-foreground"}`}
          >
            {tag}
          </Text>
        </View>
      )}
      {beside && <MuscleThumb exercise={item.exercise} />}
      <View className="flex-1 gap-0.5">
        <Text numberOfLines={2} className="text-base font-semibold text-foreground">
          {name}
        </Text>
        {beside ? (
          <Text numberOfLines={1} className="text-sm text-muted-foreground">
            {exerciseWords.muscles(primaryMuscles)}
          </Text>
        ) : (
          <View className="flex-row flex-wrap items-baseline gap-x-2">
            <Text className="text-sm font-semibold text-foreground">{scheme}</Text>
            {detail !== "" && <Text className="text-sm text-muted-foreground">{detail}</Text>}
          </View>
        )}
      </View>
      {(!moving || beside) && <SetMarks sets={item.sets} />}
      {beside && (
        <View className="max-w-64 shrink items-end">
          <Text className="text-lg font-bold text-foreground">{scheme}</Text>
          {detail !== "" && (
            <Text className="text-right text-xs text-muted-foreground">{detail}</Text>
          )}
        </View>
      )}
    </>
  );
  const box = `min-h-16 flex-row items-center gap-3 rounded-2xl border border-border px-3 py-2.5 md:gap-4 ${
    inSuperset ? "bg-primary/6" : "bg-surface"
  }`;
  if (moving && beside) {
    return (
      <View className={`${box} px-0 py-0 md:gap-0`}>
        {moving.grip}
        <Press
          accessibilityRole="button"
          onPress={onPress}
          className="flex-1 flex-row items-center gap-4 self-stretch py-2.5 active:opacity-80"
        >
          {text}
          <ChevronRight size={20} color={colors["muted-foreground"]} />
        </Press>
        <View>
          {([-1, 1] as const).map((direction) => (
            <MoveButton
              key={direction}
              icon={direction < 0 ? ArrowUp : ArrowDown}
              label={t(direction < 0 ? "moveUp" : "moveDown", { name })}
              disabled={direction < 0 ? moving.first : moving.last}
              onPress={() => moving.go(direction)}
            />
          ))}
        </View>
      </View>
    );
  }
  if (moving) {
    return (
      <View className={`${box} pl-0`}>
        {moving.grip}
        {text}
        <IconButton
          icon={ArrowUp}
          label={t("moveUp", { name })}
          disabled={moving.first}
          onPress={() => moving.go(-1)}
        />
        <IconButton
          icon={ArrowDown}
          label={t("moveDown", { name })}
          disabled={moving.last}
          onPress={() => moving.go(1)}
        />
      </View>
    );
  }
  return (
    <Press accessibilityRole="button" onPress={onPress} className={`${box} active:opacity-80`}>
      {text}
      <ChevronRight size={20} color={colors["muted-foreground"]} />
    </Press>
  );
}

/** Half of a pair over each other, which together fill a row's end. */
function MoveButton({
  icon: Icon,
  label,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-9 w-12 items-center justify-center active:opacity-80 ${disabled ? "opacity-40" : ""}`}
    >
      <Icon size={16} color={colors["muted-foreground"]} />
    </Press>
  );
}

/** Its sets at a glance, in the color of their type. */
function SetMarks({ sets }: { sets: PlanExerciseDraft["sets"] }) {
  return (
    <View accessible={false} aria-hidden className="flex-row gap-0.5">
      {sets.slice(0, 8).map(({ id, setType }) => (
        <View key={id} className={`h-4 w-1 rounded-full ${SET_MARK[setType]}`} />
      ))}
    </View>
  );
}
