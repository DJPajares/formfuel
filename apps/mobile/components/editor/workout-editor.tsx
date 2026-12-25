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
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ListOrdered from "lucide-react-native/icons/list-ordered";
import Plus from "lucide-react-native/icons/plus";
import { type ReactNode, useState } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import type { Library } from "../../lib/exercises";
import { Button, IconButton } from "../button";
import { useColors } from "../colors";
import { MuscleThumb } from "../muscle-figure";
import { type Notice, NoticeBar } from "../notice-bar";
import { Screen, useScroller } from "../screen";
import { DragGrip, type DragOrder, DragRow, useDragOrder } from "./drag-order";
import { ExerciseForm } from "./exercise-form";
import { ExercisePicker, type PickMode } from "./exercise-picker";
import { ExerciseSheet } from "./exercise-sheet";
import { SupersetSheet } from "./superset-sheet";
import { usePlanWords } from "./words";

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
  header,
  warning,
  exercises,
  library,
  unit,
  clientId,
  update,
}: {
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
  const reordering = ordering && exercises.length > 1;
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
            {room > 0 ? (
              <View className="flex-row gap-3">
                <Button
                  large
                  icon={Plus}
                  label={t("addExercises")}
                  onPress={() => show({ sheet: "picker", mode: "single", joinId: null })}
                />
              </View>
            ) : (
              <Text className="text-sm text-muted-foreground">
                {t("fullWorkout", { max: WORKOUT_LIMITS.exercises })}
              </Text>
            )}
          </>
        }
      >
        {header}
        {exercises.length === 0 && (
          <View className="gap-1 rounded-2xl border border-border bg-card p-4">
            <Text className="text-lg font-semibold text-card-foreground">{t("emptyTitle")}</Text>
            <Text className="text-base text-muted-foreground">{t("emptyBody")}</Text>
          </View>
        )}
        {exercises.length > 1 && (
          <View className="flex-row self-end">
            <Button
              fit
              variant={reordering ? "secondary" : "ghost"}
              icon={reordering ? Check : ListOrdered}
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
                  className={slot ? "gap-2 border-l-4 border-primary pl-3" : undefined}
                  style={holds(order, index, 1) && { zIndex: 10, elevation: 10 }}
                >
                  {slot?.first && (
                    <View className="min-h-12 flex-row items-center justify-between">
                      <Text className="text-base font-bold text-primary">
                        {t("superset", { letter: slot.letter })}
                      </Text>
                      {!reordering && (
                        <Button
                          fit
                          variant="ghost"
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
                      restMode={restModeOf(exercises, index)}
                      moving={
                        reordering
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
                </View>
              );
            })}
          </View>
        ))}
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

function SectionTitle({ title, detail }: { title: string; detail: string }) {
  return (
    <View className="flex-row items-baseline justify-between gap-3 pt-2">
      <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
        {title}
      </Text>
      <Text className="shrink text-right text-sm text-muted-foreground">{detail}</Text>
    </View>
  );
}

function ExerciseRow({
  item,
  tag,
  restMode,
  moving,
  onPress,
}: {
  item: PlanExerciseDraft;
  /** Its number in the section, or "A1" in a superset. */
  tag: string;
  restMode: RestMode;
  /** Set while reordering: a grip and buttons that move it, instead of opening it. */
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
  const { name } = item.exercise;
  const { scheme, detail } = words.prescription(item, restMode);
  const text = (
    <>
      {/* Reordering needs the width for its grip and buttons. */}
      {!moving && (
        <View className="size-9 items-center justify-center rounded-full bg-surface-raised">
          <Text className="text-sm font-bold text-foreground">{tag}</Text>
        </View>
      )}
      {!moving && <MuscleThumb exercise={item.exercise} />}
      <View className="flex-1">
        <Text className="text-base font-semibold text-foreground">{name}</Text>
        <Text className="text-base text-foreground">{scheme}</Text>
        {detail !== "" && <Text className="text-sm text-muted-foreground">{detail}</Text>}
      </View>
    </>
  );
  const box =
    "min-h-16 flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-3";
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
