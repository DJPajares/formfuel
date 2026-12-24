"use client";

import {
  freeSupersetGroup,
  isLinkedToNext,
  isMuscle,
  type LoadUnit,
  moveExerciseTo,
  type QuickAddInput,
  sectionInsertIndex,
  supersetRangeOf,
  supersetSlotsOf,
  type WorkoutSection,
  workoutSectionsOf,
  createExerciseDraft,
  type ExerciseOption,
  type PlanExerciseDraft,
  closeMatch,
  WORKOUT_LIMITS,
  changeSuperset,
  insertExercises,
  insertSuperset,
  joinSuperset,
  linkExercise,
  moveExercise,
  newExerciseEntry,
  removeExercise,
  replaceExercise,
  restModeOf,
  restoreExercise,
  splitSuperset,
  withCategory,
  withScheme,
  withSectionsKept,
  DEFAULT_SUPERSET_SETUP,
  type SupersetSetup,
} from "@formfuel/shared";
import { ArrowUpDown, Check, Plus, Settings2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ExerciseForm } from "@/components/exercises/exercise-form";
import {
  ExerciseActions,
  ExerciseCard,
  type EditorMode,
} from "@/components/plan-builder/exercise-card";
import { ExerciseDetails } from "@/components/plan-builder/exercise-details";
import { ExercisePicker, type PickerMode } from "@/components/plan-builder/exercise-picker";
import { clearLastTimeCache } from "@/components/plan-builder/last-time";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { QuickAdd } from "@/components/plan-builder/quick-add";
import { SupersetSheet } from "@/components/plan-builder/superset-sheet";
import { Button } from "@/components/ui/button";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SectionHeading, workoutGroups } from "@/components/workout-sections";
import { cn } from "@/lib/utils";
import { MuscleZoom } from "@/components/muscle-zoom";

/** Undo toasts stay longer; hovering them, or Alt+T to reach them by keyboard, pauses them. */
export const UNDO_TOAST_MS = 10_000;
/** Phone opens a sheet for an exercise; wider screens edit it in place. */
const WIDE_QUERY = "(min-width: 768px)";

function subscribeWide(onChange: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether the screen is tablet width or wider. */
export function useWide(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  );
}

/** Focuses the first match once React has rendered the change that removed the focused button. */
export function focusSoon(selector: string) {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(selector)?.focus();
  });
}
/** The editor's width from which the selected exercise opens in a side panel (desktop). */
const PANEL_MIN_WIDTH = 896;

/** The width of an element, kept up to date. 0 until it's measured. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

function useMuscleList(muscles: readonly string[]): string {
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
  return format.list(
    muscles.map((m) => (isMuscle(m) ? tMuscle(m) : m)),
    { type: "unit" },
  );
}

interface ExerciseActionProps {
  index: number;
  total: number;
  unit: LoadUnit;
  restMode: "set" | "round" | "none";
  nextName: string | null;
  /** The section it shows in: the one chosen, else the one worked out from its place. */
  section: WorkoutSection;
  linked: boolean;
  followingName: string | null;
  clientId: string | null;
  onChange: (next: PlanExerciseDraft) => void;
  onMove: (direction: -1 | 1) => void;
  onLink: (linked: boolean) => void;
  onRemove: () => void;
}

/** Desktop side panel: the selected exercise's sets, rest, cues and actions. */
function ExercisePanel({
  exercise,
  ...props
}: ExerciseActionProps & { exercise: PlanExerciseDraft }) {
  const t = useTranslations("PlanBuilder");
  const muscles = useMuscleList(exercise.exercise.primaryMuscles);
  return (
    <section
      id={`panel-${exercise.id}`}
      aria-labelledby={`panel-title-${exercise.id}`}
      className="bg-card sticky top-[calc(var(--shell-top)+var(--page-fade))] flex max-h-[calc(100dvh-var(--shell-top)-var(--page-fade)-1.5rem)] flex-col rounded-3xl border shadow-xl shadow-black/15"
    >
      <div className="flex items-center gap-3 border-b p-4">
        <MuscleZoom
          name={exercise.exercise.name}
          primary={exercise.exercise.primaryMuscles}
          secondary={exercise.exercise.secondaryMuscles}
          badge="sm"
          className="h-14 w-19"
        >
          <ExerciseThumb
            primary={exercise.exercise.primaryMuscles}
            secondary={exercise.exercise.secondaryMuscles}
            className="size-full"
          />
        </MuscleZoom>
        <div className="flex min-w-0 flex-col">
          <h3 id={`panel-title-${exercise.id}`} className="text-lg leading-tight font-bold">
            {exercise.exercise.name}
          </h3>
          <p className="text-muted-foreground truncate text-sm">{muscles}</p>
        </div>
        {exercise.exercise.isCustom && (
          <span className="text-muted-foreground ml-auto shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold">
            {t("pickerYours")}
          </span>
        )}
      </div>
      <ScrollShadow className="min-h-0 flex-1 p-4">
        <ExerciseDetails
          key={exercise.id}
          item={exercise}
          unit={props.unit}
          restMode={props.restMode}
          nextName={props.nextName}
          section={props.section}
          variant="table"
          clientId={props.clientId}
          onChange={props.onChange}
        />
      </ScrollShadow>
      <div className="border-t p-3">
        <ExerciseActions
          name={exercise.exercise.name}
          index={props.index}
          total={props.total}
          linked={props.linked}
          followingName={props.followingName}
          onMove={props.onMove}
          onLink={props.onLink}
          onRemove={props.onRemove}
        />
      </div>
    </section>
  );
}

/** Phone bottom sheet for one exercise: its sets as stepper cards, rest, cues and actions. */
function MobileSetsSheet({
  open,
  exercise,
  onClose,
  position,
  announcement,
  ...props
}: ExerciseActionProps & {
  open: boolean;
  exercise: PlanExerciseDraft | null;
  /** "A1" in a superset, else "2 of 6": shows a move or link took effect. */
  position: string;
  /** The editor's announcements, repeated inside the sheet, which hides the rest of the page. */
  announcement: string;
  onClose: () => void;
}) {
  const t = useTranslations("PlanBuilder");
  const muscles = useMuscleList(exercise?.exercise.primaryMuscles ?? []);

  // Close automatically when rotating or resizing to tablet/desktop, where the card opens in place.
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia(WIDE_QUERY);
    if (mq.matches) {
      onClose();
      return;
    }
    const onMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) onClose();
    };
    mq.addEventListener("change", onMediaChange);
    return () => mq.removeEventListener("change", onMediaChange);
  }, [open, onClose]);

  return (
    <Sheet open={open && exercise !== null} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="bottom"
        className="bg-surface max-h-[92dvh] gap-3 rounded-t-3xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:hidden"
      >
        {exercise && (
          <>
            <div className="flex items-center gap-3">
              <MuscleZoom
                name={exercise.exercise.name}
                primary={exercise.exercise.primaryMuscles}
                secondary={exercise.exercise.secondaryMuscles}
                badge="sm"
                className="h-12 w-16"
              >
                <ExerciseThumb
                  primary={exercise.exercise.primaryMuscles}
                  secondary={exercise.exercise.secondaryMuscles}
                  className="size-full"
                />
              </MuscleZoom>
              <div className="flex min-w-0 flex-1 flex-col">
                <SheetTitle className="text-lg leading-tight font-bold">
                  {exercise.exercise.name}
                </SheetTitle>
                <p className="text-muted-foreground flex min-w-0 gap-2 text-sm">
                  <span className="text-primary shrink-0 font-semibold tabular-nums">
                    {position}
                  </span>
                  <span className="truncate">{muscles}</span>
                </p>
                <p className="sr-only" aria-live="polite">
                  {announcement}
                </p>
              </div>
              <Button type="button" className="h-11 shrink-0 px-4 text-base" onClick={onClose}>
                {t("doneButton")}
              </Button>
            </div>
            <ScrollShadow className="-mx-1 -mt-1 min-h-0 flex-1 px-1 pt-1">
              <ExerciseDetails
                key={exercise.id}
                item={exercise}
                unit={props.unit}
                restMode={props.restMode}
                nextName={props.nextName}
                section={props.section}
                variant="phone"
                clientId={props.clientId}
                onChange={props.onChange}
              />
            </ScrollShadow>
            <div className="border-t pt-2">
              <ExerciseActions
                name={exercise.exercise.name}
                index={props.index}
                total={props.total}
                linked={props.linked}
                followingName={props.followingName}
                size="large"
                onMove={props.onMove}
                onLink={props.onLink}
                onRemove={props.onRemove}
              />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/**
 * The exercise editor for one session: its exercises and sets, supersets, and the add bar. The
 * plan builder and a client's calendar session both use it. `update` changes the exercises of
 * the session `sessionKey`, so an undo still reaches that session after the coach moves on.
 *
 * Phone: compact rows that open a sets sheet. Tablet: cards that expand in place. Desktop (when
 * the editor is wide enough): the list beside a side panel for the selected exercise.
 */
export function SessionEditor({
  sessionKey,
  exercises,
  options,
  recentIds = [],
  unit,
  clientId = null,
  sessionTitle,
  update,
  onExerciseCreated,
}: {
  sessionKey: string;
  exercises: PlanExerciseDraft[];
  options: ExerciseOption[];
  /** The coach's recently used exercises, for the picker's Recent list. */
  recentIds?: readonly string[];
  unit: LoadUnit;
  /** The client the session is for, to show what they did last time. */
  clientId?: string | null;
  /** Named in the picker ("Add to Upper A"). */
  sessionTitle: string;
  update: (
    sessionKey: string,
    updater: (exercises: PlanExerciseDraft[]) => PlanExerciseDraft[],
  ) => void;
  onExerciseCreated: (option: ExerciseOption) => void;
}) {
  const t = useTranslations("PlanBuilder");
  const wide = useWide();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const width = useWidth(rootRef);
  const mode: EditorMode = !wide ? "phone" : width >= PANEL_MIN_WIDTH ? "panel" : "inline";
  /** Polite screen-reader message for changes that aren't visible where focus is. */
  const [announcement, setAnnouncement] = useState("");
  // Sections folded away in this editor; adding to one opens it again.
  const [collapsed, setCollapsed] = useState<ReadonlySet<WorkoutSection>>(new Set());
  /** The exercise open in place (tablet) or in the side panel (desktop). */
  const [openExerciseId, setOpenExerciseId] = useState<string | null>(null);
  const [mobileSetsExerciseId, setMobileSetsExerciseId] = useState<string | null>(null);
  const [mobileSetsOpen, setMobileSetsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<PickerMode>("single");
  /** Adding to an existing superset: the id of its first exercise. */
  const [pickerTarget, setPickerTarget] = useState<string | null>(null);
  /** The superset whose settings sheet is open: the id of its first exercise. */
  const [supersetSheetId, setSupersetSheetId] = useState<string | null>(null);
  const [supersetSheetOpen, setSupersetSheetOpen] = useState(false);
  /** Starts the sheet afresh each time it opens. */
  const [supersetSheetKey, setSupersetSheetKey] = useState(0);
  /** The custom exercise form, opened from the add bar or the picker with the typed name. */
  const [create, setCreate] = useState<{ name: string; scheme: QuickAddInput; key: number } | null>(
    null,
  );
  const closeMobileSets = useCallback(() => setMobileSetsOpen(false), []);
  // "Last time" is kept while this session is open; the next one asks again, so it's never stale.
  useEffect(() => () => clearLastTimeCache(), []);
  const [reordering, setReordering] = useState(false);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const dragExerciseIndex = useRef<number | null>(null);
  const isReordering = !wide && reordering && exercises.length > 1;

  const change = (updater: (list: PlanExerciseDraft[]) => PlanExerciseDraft[]) =>
    update(sessionKey, updater);

  function addExercises(chosen: readonly ExerciseOption[], scheme?: QuickAddInput) {
    const room = WORKOUT_LIMITS.exercises - exercises.length;
    const entries = chosen.slice(0, Math.max(0, room)).map((o) => newExerciseEntry(o, scheme));
    const first = entries[0];
    if (!first) return;
    let added: PlanExerciseDraft[] = [];
    change((list) => (added = insertExercises(list, entries)));
    unfoldSectionsOf(
      added,
      entries.map((entry) => entry.id),
    );
    if (wide) setOpenExerciseId(first.id);
    toast(
      entries.length === 1
        ? t("toastAdded", { name: first.exercise.name })
        : t("toastAddedMany", { count: entries.length }),
    );
  }

  /** Adds a new superset in one step: its exercises in order, sharing rounds, reps and rest. */
  function addSuperset(chosen: readonly ExerciseOption[], setup: SupersetSetup) {
    if (chosen.length < 2 || chosen.length > WORKOUT_LIMITS.exercises - exercises.length) return;
    const entries = chosen.map(createExerciseDraft);
    const first = entries[0]!;
    let added: PlanExerciseDraft[] = [];
    change((list) => (added = insertSuperset(list, entries, setup)));
    const letter =
      supersetSlotsOf(added)[added.findIndex((ex) => ex.id === first.id)]?.letter ?? "";
    unfoldSectionsOf(
      added,
      entries.map((entry) => entry.id),
    );
    if (wide) setOpenExerciseId(first.id);
    toast(
      t("toastSupersetAdded", {
        letter,
        names: entries.map((entry) => entry.exercise.name).join(" + "),
      }),
    );
  }

  /** Adds exercises to the end of a superset, with its shared sets and rest when it has them. */
  function addToSuperset(firstId: string, chosen: readonly ExerciseOption[]) {
    const index = exercises.findIndex((ex) => ex.id === firstId);
    const range = supersetRangeOf(exercises, index);
    if (!range) return addExercises(chosen);
    const room = Math.min(
      WORKOUT_LIMITS.exercises - exercises.length,
      WORKOUT_LIMITS.superset - (range.end - range.start + 1),
    );
    const entries = chosen.slice(0, Math.max(0, room)).map((o) => newExerciseEntry(o));
    if (entries.length === 0) return;
    change((list) => joinSuperset(list, firstId, entries));
    if (wide) setOpenExerciseId(entries[0]!.id);
    toast(
      entries.length === 1
        ? t("toastAdded", { name: entries[0]!.exercise.name })
        : t("toastAddedMany", { count: entries.length }),
    );
  }

  function split(firstId: string, letter: string) {
    change((list) => splitSuperset(list, firstId));
    setSupersetSheetOpen(false);
    // The superset's Edit button is gone: focus its first exercise.
    focusSoon(`[data-exercise-header="${firstId}"]`);
    toast(t("supersetSplitToast", { letter }));
  }

  function openPicker(next: PickerMode, target: string | null = null) {
    setPickerMode(next);
    setPickerTarget(target);
    setPickerOpen(true);
  }

  /** Unfolds the sections the given exercises sit in, so a just added or moved one shows. */
  function unfoldSectionsOf(list: readonly PlanExerciseDraft[], ids: readonly string[]) {
    const sections = workoutSectionsOf(withCategory(list));
    const shown = new Set(
      list.flatMap((ex, index) => (ids.includes(ex.id) ? [sections[index]!] : [])),
    );
    setCollapsed((current) => {
      if (![...shown].some((section) => current.has(section))) return current;
      return new Set([...current].filter((section) => !shown.has(section)));
    });
  }

  function toggleSection(section: WorkoutSection) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(section)) next.add(section);
      return next;
    });
  }

  function updateExercise(next: PlanExerciseDraft) {
    const section = exercises.find((ex) => ex.id === next.id)?.section;
    let changed: PlanExerciseDraft[] = [];
    change((list) => (changed = replaceExercise(list, next)));
    // A new section moved it: show where it went.
    if (next.section !== section) unfoldSectionsOf(changed, [next.id]);
  }

  /** Move buttons: one step, never splitting a superset (see `stepExercise`). */
  function stepActiveExercise(index: number, direction: -1 | 1) {
    const item = exercises[index];
    if (!item) return;
    let next: PlanExerciseDraft[] = [];
    // Computed from the latest list, so two quick presses both apply.
    change((list) => (next = moveExercise(list, item.id, direction)));
    unfoldSectionsOf(next, [item.id]);
    const position = next.findIndex((ex) => ex.id === item.id);
    const name = item.exercise.name;
    setAnnouncement(
      position === index
        ? t("announceLeftSuperset", { name })
        : t("announceMoved", { name, position: position + 1 }),
    );
  }

  /** Drag and drop: joins a superset when dropped inside one (see `moveExerciseTo`). */
  function dropExercise(fromIndex: number, toIndex: number) {
    const item = exercises[fromIndex];
    let next: PlanExerciseDraft[] = [];
    change((list) => {
      next = withSectionsKept(list, item?.id, (l) => moveExerciseTo(l, fromIndex, toIndex));
      return next;
    });
    if (item) unfoldSectionsOf(next, [item.id]);
  }

  function link(index: number, linked: boolean) {
    const item = exercises[index];
    if (!item) return;
    const name = item.exercise.name;
    const next = exercises[index + 1]?.exercise.name ?? "";
    change((list) => linkExercise(list, item.id, linked));
    setAnnouncement(
      linked ? t("announceLinked", { name, next }) : t("announceUnlinked", { name, next }),
    );
  }

  function remove(exerciseId: string) {
    const index = exercises.findIndex((ex) => ex.id === exerciseId);
    const removed = exercises[index];
    if (!removed) return;
    const neighbour = exercises[index + 1] ?? exercises[index - 1];
    change((list) => removeExercise(list, exerciseId));
    if (mobileSetsExerciseId === exerciseId) setMobileSetsOpen(false);
    if (mode === "panel") setOpenExerciseId(neighbour?.id ?? null);
    // The remove button is gone: move focus to the next card, or the add bar.
    focusSoon(
      neighbour
        ? `[data-exercise-header="${neighbour.id}"]`
        : '[data-slot="input-group-control"][role="combobox"]',
    );
    toast(t("toastRemoved", { name: removed.exercise.name }), {
      duration: UNDO_TOAST_MS,
      action: {
        label: t("undo"),
        // Put back only the removed exercise, so edits made since are kept.
        onClick: () => change((list) => restoreExercise(list, exercises, exerciseId)),
      },
    });
  }

  /** Phone opens the sets sheet; tablet toggles the card; desktop selects it into the panel. */
  function toggleExercise(exerciseId: string) {
    if (mode === "panel") {
      setOpenExerciseId(exerciseId);
    } else if (mode === "inline") {
      setOpenExerciseId((current) => (current === exerciseId ? null : exerciseId));
    } else {
      setMobileSetsExerciseId(exerciseId);
      setMobileSetsOpen(true);
    }
  }

  const supersetSlots = supersetSlotsOf(exercises);
  // Sections (warm-up, main, cool-down): the one each exercise has, else worked out from its place.
  const groups = workoutGroups(withCategory(exercises));
  const sectionAt = workoutSectionsOf(withCategory(exercises));
  const sectioned = groups.length > 1;
  const groupAt = groups.flatMap((g) => g.items.map(() => g));
  const nextNameAt = (index: number) =>
    isLinkedToNext(exercises, index) ? (exercises[index + 1]?.exercise.name ?? null) : null;
  const actionsAt = (index: number): ExerciseActionProps | null => {
    const item = exercises[index];
    if (!item) return null;
    return {
      index,
      total: exercises.length,
      unit,
      restMode: restModeOf(exercises, index),
      nextName: nextNameAt(index),
      section: sectionAt[index] ?? "main",
      linked: isLinkedToNext(exercises, index),
      followingName: exercises[index + 1]?.exercise.name ?? null,
      clientId,
      onChange: (next) => updateExercise(next),
      onMove: (direction) => stepActiveExercise(index, direction),
      onLink: (linked) => link(index, linked),
      onRemove: () => remove(item.id),
    };
  };
  const mobileSetsIndex = exercises.findIndex((e) => e.id === mobileSetsExerciseId);
  // Desktop always shows one exercise in the panel: the one picked, else the first one shown
  // (one in a folded section isn't).
  const shownAt = (index: number) => {
    const group = sectioned ? groupAt[index] : undefined;
    return !group || !collapsed.has(group.section);
  };
  const pickedIndex = exercises.findIndex((e) => e.id === openExerciseId);
  const panelIndex = Math.max(
    0,
    pickedIndex >= 0 && shownAt(pickedIndex)
      ? pickedIndex
      : exercises.findIndex((_, index) => shownAt(index)),
  );
  const panelExercise = mode === "panel" ? (exercises[panelIndex] ?? null) : null;
  const panelActions = panelExercise ? actionsAt(panelIndex) : null;
  const mobileActions = actionsAt(mobileSetsIndex);
  const full = exercises.length >= WORKOUT_LIMITS.exercises;
  /** Under a superset's last exercise: the superset's first id, when another one can join. */
  const addTargetAt = (index: number): string | null => {
    if (full || isReordering || isLinkedToNext(exercises, index)) return null;
    const range = supersetRangeOf(exercises, index);
    if (!range || range.end - range.start + 1 >= WORKOUT_LIMITS.superset) return null;
    return exercises[range.start]?.id ?? null;
  };
  const sheetIndex = exercises.findIndex((ex) => ex.id === supersetSheetId);
  const sheetRange = supersetRangeOf(exercises, sheetIndex);
  const sheetMembers = sheetRange
    ? exercises.slice(sheetRange.start, sheetRange.end + 1).map((item, i) => ({
        item,
        tag: supersetSlots[sheetRange.start + i]?.tag ?? "",
      }))
    : [];
  const sheetLetter = supersetSlots[sheetIndex]?.letter ?? "";
  const targetIndex = exercises.findIndex((ex) => ex.id === pickerTarget);
  const targetRange = pickerTarget ? supersetRangeOf(exercises, targetIndex) : null;
  const pickerTargetInfo = targetRange
    ? {
        letter: supersetSlots[targetIndex]?.letter ?? "",
        count: targetRange.end - targetRange.start + 1,
      }
    : null;
  // The letter a new superset gets: tried at the end of Main, where most supersets go.
  const nextLetter = (() => {
    const trial = withCategory(exercises).map((ex, i) => ({ ...ex, key: i }));
    const at = sectionInsertIndex(trial, "main");
    const group = freeSupersetGroup(exercises);
    const probe = { supersetGroup: group, key: -1 };
    const slots = supersetSlotsOf([
      ...trial.slice(0, at),
      probe,
      { ...probe, key: -2 },
      ...trial.slice(at),
    ]);
    return slots[at]?.letter ?? "A";
  })();

  const list =
    exercises.length === 0 ? (
      <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
        <h3 className="text-lg font-semibold">{t("emptyExercisesTitle")}</h3>
        <p className="text-muted-foreground max-w-sm text-sm leading-relaxed">
          {t("emptyExercisesBody")}
        </p>
      </div>
    ) : (
      <div className="flex flex-col gap-2">
        {exercises.length > 1 && (
          <div className="flex justify-end md:hidden">
            <Button
              type="button"
              variant={isReordering ? "secondary" : "ghost"}
              className="h-11 gap-2 rounded-xl px-3.5 text-sm font-semibold"
              aria-pressed={isReordering}
              onClick={() => {
                const next = !isReordering;
                setReordering(next);
                if (next) setCollapsed(new Set());
              }}
            >
              {isReordering ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <ArrowUpDown className="size-4" aria-hidden="true" />
              )}
              {isReordering ? t("reorderDone") : t("reorderExercises")}
            </Button>
          </div>
        )}
        <ol className="flex flex-col gap-2">
          {exercises.map((item, idx) => {
            const slot = supersetSlots[idx] ?? null;
            const linked = isLinkedToNext(exercises, idx);
            const group = sectioned ? groupAt[idx] : undefined;
            const startsGroup = group?.start === idx;
            const folded = group ? collapsed.has(group.section) : false;
            if (folded && !startsGroup) return null;
            const heading = group && startsGroup && (
              <SectionHeading
                section={group.section}
                count={group.items.length}
                minutes={group.minutes}
                collapsed={folded}
                names={group.items.map((ex) => ex.exercise.name)}
                onToggle={() => toggleSection(group.section)}
                className={cn("px-1", idx > 0 && "mt-3")}
              />
            );
            // One flat list keyed by exercise, so reordering and linking keep focus. The heading
            // keeps one place whether its section is folded or not, so its button keeps focus. A
            // superset is drawn as a group: a label over its first exercise and a rail down its side.
            return (
              <li key={item.id} className="flex flex-col">
                {heading && <div>{heading}</div>}
                {!folded && (
                  <div className={cn("relative flex flex-col", slot && "pl-4")}>
                    {slot?.first && (
                      <div className="flex items-center gap-2 pb-1 pl-1.5">
                        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                          <p className="text-primary text-xs font-bold tracking-wider uppercase">
                            {t("supersetLabel", { letter: slot.letter })}
                          </p>
                          <p className="text-muted-foreground text-xs">{t("supersetHint")}</p>
                        </div>
                        {!isReordering && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="text-muted-foreground hover:text-foreground h-11 shrink-0 gap-1.5 rounded-xl px-3 text-sm lg:h-8"
                            aria-label={t("supersetEditLabel", { letter: slot.letter })}
                            onClick={() => {
                              setSupersetSheetId(item.id);
                              setSupersetSheetKey((k) => k + 1);
                              setSupersetSheetOpen(true);
                            }}
                          >
                            <Settings2 className="size-4" aria-hidden="true" />
                            {t("supersetEdit")}
                          </Button>
                        )}
                      </div>
                    )}
                    {slot && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "bg-primary absolute left-1 w-1 rounded-full",
                          slot.first ? "top-13 lg:top-10" : "top-0",
                          linked ? "-bottom-2" : "bottom-3",
                        )}
                      />
                    )}
                    <ExerciseCard
                      item={item}
                      supersetTag={slot?.tag ?? null}
                      index={idx}
                      number={group ? idx - group.start + 1 : undefined}
                      total={exercises.length}
                      unit={unit}
                      mode={mode}
                      open={
                        mode === "panel"
                          ? panelExercise?.id === item.id
                          : openExerciseId === item.id
                      }
                      restMode={restModeOf(exercises, idx)}
                      nextName={nextNameAt(idx)}
                      section={sectionAt[idx] ?? "main"}
                      linked={linked}
                      followingName={exercises[idx + 1]?.exercise.name ?? null}
                      clientId={clientId}
                      reordering={isReordering}
                      dragging={draggingIndex === idx}
                      onToggle={() => toggleExercise(item.id)}
                      onChange={(nextItem) => updateExercise(nextItem)}
                      onMove={(direction) => stepActiveExercise(idx, direction)}
                      onLink={(next) => link(idx, next)}
                      onRemove={() => remove(item.id)}
                      onDragStart={(from) => {
                        dragExerciseIndex.current = from;
                        setDraggingIndex(from);
                      }}
                      onDragEnd={() => {
                        dragExerciseIndex.current = null;
                        setDraggingIndex(null);
                      }}
                      onDropOn={(to) => {
                        if (
                          dragExerciseIndex.current !== null &&
                          dragExerciseIndex.current !== to
                        ) {
                          dropExercise(dragExerciseIndex.current, to);
                        }
                        dragExerciseIndex.current = null;
                        setDraggingIndex(null);
                      }}
                    />
                    {addTargetAt(idx) && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-primary hover:text-primary mt-1.5 h-11 justify-start gap-2 self-start rounded-xl px-3 text-sm font-semibold lg:h-9"
                        onClick={() => openPicker("single", addTargetAt(idx))}
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        {t("supersetAddExercise", { letter: slot?.letter ?? "" })}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    );

  return (
    <div
      ref={rootRef}
      className={cn(
        "min-w-0",
        panelExercise
          ? "grid grid-cols-[minmax(0,1fr)_30rem] items-start gap-6"
          : "flex flex-col gap-4",
      )}
    >
      <div className="flex min-w-0 flex-col gap-4">
        {list}

        {/* Add bar: above the phone's bottom navigation, at the bottom of the session elsewhere */}
        <div
          data-page-sticky-bottom
          className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 md:bottom-4"
        >
          <QuickAdd
            exercises={options}
            disabled={full}
            disabledHint={t("quickAddFull", { max: WORKOUT_LIMITS.exercises })}
            onAdd={(exercise, scheme) => addExercises([exercise], scheme)}
            onCreate={(name, scheme) => setCreate({ name, scheme, key: Date.now() })}
            onBrowse={() => openPicker("single")}
            room={WORKOUT_LIMITS.exercises - exercises.length}
            onSuperset={() => openPicker("superset")}
            onAddSuperset={(chosen, scheme) =>
              addSuperset(chosen, {
                ...DEFAULT_SUPERSET_SETUP,
                ...(scheme.sets !== null && scheme.repMin !== null && scheme.repMax !== null
                  ? { rounds: scheme.sets, repMin: scheme.repMin, repMax: scheme.repMax }
                  : {}),
              })
            }
          />
        </div>
      </div>

      {panelExercise && panelActions && (
        <ExercisePanel exercise={panelExercise} {...panelActions} />
      )}

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {/* Phone: one exercise in a bottom sheet */}
      {mobileActions && (
        <MobileSetsSheet
          open={mobileSetsOpen}
          exercise={exercises[mobileSetsIndex] ?? null}
          position={
            supersetSlots[mobileSetsIndex]?.tag ??
            t("sheetPosition", { position: mobileSetsIndex + 1, total: exercises.length })
          }
          announcement={mobileSetsOpen ? announcement : ""}
          onClose={closeMobileSets}
          {...mobileActions}
        />
      )}

      {/* Browse, filter and pick several exercises at once */}
      <ExercisePicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        options={options}
        recentIds={recentIds}
        room={WORKOUT_LIMITS.exercises - exercises.length}
        unit={unit}
        clientId={clientId}
        sessionTitle={sessionTitle}
        mode={pickerTargetInfo ? "single" : pickerMode}
        onModeChange={setPickerMode}
        target={pickerTargetInfo}
        nextLetter={nextLetter}
        onAdd={(chosen, scheme) => {
          if (pickerTarget && pickerTargetInfo) addToSuperset(pickerTarget, chosen);
          else addExercises(chosen, scheme);
          setPickerOpen(false);
        }}
        onAddSuperset={(chosen, setup) => {
          addSuperset(chosen, setup);
          setPickerOpen(false);
        }}
        onCreate={(name, scheme) => {
          setPickerOpen(false);
          setCreate({ name, scheme, key: Date.now() });
        }}
      />

      {/* One superset's shared sets, rest, order and split */}
      <SupersetSheet
        open={supersetSheetOpen && sheetRange !== null}
        onOpenChange={setSupersetSheetOpen}
        resetKey={supersetSheetKey}
        letter={sheetLetter}
        members={sheetMembers}
        canAdd={!full && sheetMembers.length < WORKOUT_LIMITS.superset}
        onScheme={(scheme) =>
          supersetSheetId &&
          change((current) =>
            changeSuperset(current, supersetSheetId, (ex) => withScheme(ex, scheme)),
          )
        }
        onRest={(restSeconds) =>
          supersetSheetId &&
          change((current) =>
            changeSuperset(current, supersetSheetId, (ex) => ({ ...ex, restSeconds })),
          )
        }
        onEditMember={(exerciseId) => {
          setSupersetSheetOpen(false);
          // Open it, never fold it away: tablet cards toggle on a tap.
          if (mode === "phone") toggleExercise(exerciseId);
          else setOpenExerciseId(exerciseId);
        }}
        onAddExercise={() => {
          setSupersetSheetOpen(false);
          openPicker("single", supersetSheetId);
        }}
        onSplit={() => supersetSheetId && split(supersetSheetId, sheetLetter)}
      />

      {/* A custom exercise named in the add bar or the picker, then added to the session */}
      {create && (
        <ExerciseForm
          key={create.key}
          open
          onOpenChange={(open) => {
            if (!open) setCreate(null);
          }}
          exercise={null}
          initialName={create.name}
          saveLabel={t("createAndAdd", { title: sessionTitle })}
          findCloseMatch={(name) => {
            const match = closeMatch(name, options);
            return (
              match && {
                name: match.name,
                onUse: () => {
                  addExercises([match], create.scheme);
                  setCreate(null);
                },
              }
            );
          }}
          onSaved={(saved) => {
            const option: ExerciseOption = { ...saved, isCustom: true };
            onExerciseCreated(option);
            addExercises([option], create.scheme);
            setCreate(null);
          }}
        />
      )}
    </div>
  );
}
