"use client";

import {
  createSetBatch,
  isLinkedToNext,
  isMuscle,
  type LoadUnit,
  moveExerciseTo,
  normalizeSupersetGroups,
  type QuickAddInput,
  setSupersetLink,
  stepExercise,
  uuidv7,
} from "@formfuel/shared";
import { ArrowDown, ArrowUp, Link2, Trash2, Unlink2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ExerciseForm } from "@/components/exercises/exercise-form";
import { ExerciseCard } from "@/components/plan-builder/exercise-card";
import { ExerciseDetails } from "@/components/plan-builder/exercise-details";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { QuickAdd } from "@/components/plan-builder/quick-add";
import { Button } from "@/components/ui/button";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { createExerciseDraft, type ExerciseOption, type PlanExerciseDraft } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

/** Undo toasts stay longer; hovering them, or Alt+T to reach them by keyboard, pauses them. */
export const UNDO_TOAST_MS = 10_000;
/** The most exercises one session holds. */
export const MAX_EXERCISES = 40;

/**
 * For each exercise in a superset: its superset letter, its tag within it (A1, A2...) and whether
 * it starts the superset. Null for an exercise that is not in a superset.
 */
export function supersetSlotsOf(exercises: readonly PlanExerciseDraft[]) {
  let ordinal = -1;
  let position = 0;
  return exercises.map((item, index) => {
    if (item.supersetGroup === null) return null;
    const first = exercises[index - 1]?.supersetGroup !== item.supersetGroup;
    if (first) {
      ordinal++;
      position = 0;
    }
    position++;
    const letter = supersetLetter(ordinal);
    return { first, letter, tag: `${letter}${position}` };
  });
}

/** Superset A, B, C... in day order, so coaches and clients can refer to them. */
function supersetLetter(ordinal: number): string {
  const letter = String.fromCharCode(65 + (ordinal % 26));
  return ordinal < 26 ? letter : `${letter}${Math.floor(ordinal / 26) + 1}`;
}

/** Tablet and desktop open exercise cards inline; phone opens a sheet. */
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
/** Phone bottom sheet for one exercise. Tablet and desktop open the card inline instead. */
function MobileSetsSheet({
  open,
  exercise,
  index,
  total,
  unit,
  restMode,
  nextName,
  onChange,
  onMove,
  onRemove,
  onClose,
}: {
  open: boolean;
  exercise: PlanExerciseDraft | null;
  index: number;
  total: number;
  unit: LoadUnit;
  restMode: "set" | "round" | "none";
  nextName: string | null;
  onChange: (next: PlanExerciseDraft) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("PlanBuilder");
  const tMuscle = useTranslations("Muscles");

  // Close automatically when rotating or resizing to tablet/desktop, where the card opens inline.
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
        closeLabel={t("closeSetsSheet")}
        className="bg-surface max-h-[88dvh] gap-4 rounded-t-3xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:hidden"
      >
        {exercise && (
          <>
            <div className="flex items-center gap-3 pr-12">
              <ExerciseThumb
                primary={exercise.exercise.primaryMuscles}
                secondary={exercise.exercise.secondaryMuscles}
                className="h-16 w-21"
              />
              <div className="flex min-w-0 flex-col">
                <SheetTitle className="text-lg leading-tight font-bold">
                  {exercise.exercise.name}
                </SheetTitle>
                <p className="text-muted-foreground truncate text-sm">
                  {exercise.exercise.primaryMuscles
                    .map((m) => (isMuscle(m) ? tMuscle(m) : m))
                    .join(", ")}
                </p>
              </div>
            </div>
            <ScrollShadow className="-mx-1 min-h-0 flex-1 px-1">
              <ExerciseDetails
                key={exercise.id}
                item={exercise}
                unit={unit}
                restMode={restMode}
                nextName={nextName}
                onChange={onChange}
              />
            </ScrollShadow>
            <div className="flex items-center gap-2 border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-12"
                focusableWhenDisabled
                disabled={index <= 0}
                aria-label={t("moveExerciseUp", { name: exercise.exercise.name })}
                onClick={() => onMove(-1)}
              >
                <ArrowUp className="size-5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-12"
                focusableWhenDisabled
                disabled={index >= total - 1}
                aria-label={t("moveExerciseDown", { name: exercise.exercise.name })}
                onClick={() => onMove(1)}
              >
                <ArrowDown className="size-5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="text-danger size-12"
                aria-label={t("removeExercise", { name: exercise.exercise.name })}
                onClick={onRemove}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </Button>
              <Button type="button" className="h-12 flex-1 text-base" onClick={onClose}>
                {t("doneButton")}
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** A new exercise entry, with the sets typed in the add bar when there are any. */
export function newExerciseEntry(
  option: ExerciseOption,
  scheme?: QuickAddInput,
): PlanExerciseDraft {
  const base = createExerciseDraft(option);
  if (!scheme || (scheme.sets === null && scheme.rir === null)) return base;
  return {
    ...base,
    sets: createSetBatch(
      {
        setType: "working" as const,
        repMin: scheme.repMin ?? 8,
        repMax: scheme.repMax ?? 12,
        targetLoadKg: null,
        targetRir: scheme.rir,
      },
      scheme.sets ?? base.sets.length,
      uuidv7,
    ),
  };
}

/**
 * The exercise editor for one session: its exercises and sets, supersets, and the add bar. The
 * plan builder and a client's calendar session both use it. `update` changes the exercises of
 * the session `sessionKey`, so an undo still reaches that session after the coach moves on.
 */
export function SessionEditor({
  sessionKey,
  exercises,
  options,
  unit,
  update,
  onExerciseCreated,
}: {
  sessionKey: string;
  exercises: PlanExerciseDraft[];
  options: ExerciseOption[];
  unit: LoadUnit;
  update: (
    sessionKey: string,
    updater: (exercises: PlanExerciseDraft[]) => PlanExerciseDraft[],
  ) => void;
  onExerciseCreated: (option: ExerciseOption) => void;
}) {
  const t = useTranslations("PlanBuilder");
  const wide = useWide();
  /** Polite screen-reader message for changes that aren't visible where focus is. */
  const [announcement, setAnnouncement] = useState("");
  /** The exercise open inline (tablet and desktop). */
  const [openExerciseId, setOpenExerciseId] = useState<string | null>(null);
  const [mobileSetsExerciseId, setMobileSetsExerciseId] = useState<string | null>(null);
  const [mobileSetsOpen, setMobileSetsOpen] = useState(false);
  /** The custom exercise form, opened from the add bar with the typed name. */
  const [create, setCreate] = useState<{ name: string; scheme: QuickAddInput; key: number } | null>(
    null,
  );
  const closeMobileSets = useCallback(() => setMobileSetsOpen(false), []);
  const dragExerciseIndex = useRef<number | null>(null);

  const change = (updater: (list: PlanExerciseDraft[]) => PlanExerciseDraft[]) =>
    update(sessionKey, updater);

  function addExercise(option: ExerciseOption, scheme?: QuickAddInput) {
    if (exercises.length >= MAX_EXERCISES) return;
    const entry = newExerciseEntry(option, scheme);
    change((list) => [...list, entry]);
    if (wide) setOpenExerciseId(entry.id);
    toast(t("toastAdded", { name: option.name }));
  }

  function updateExercise(exerciseId: string, next: PlanExerciseDraft) {
    change((list) => list.map((ex) => (ex.id === exerciseId ? next : ex)));
  }

  /** Move buttons: one step, never splitting a superset (see `stepExercise`). */
  function stepActiveExercise(index: number, direction: -1 | 1) {
    const item = exercises[index];
    let next: PlanExerciseDraft[] = [];
    // Compute from the latest list, so two quick presses both apply.
    change((list) => {
      next = stepExercise(list, index, direction);
      return next;
    });
    if (!item) return;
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
    change((list) => moveExerciseTo(list, fromIndex, toIndex));
  }

  function linkExercise(index: number, linked: boolean) {
    const name = exercises[index]?.exercise.name ?? "";
    const next = exercises[index + 1]?.exercise.name ?? "";
    change((list) => setSupersetLink(list, index, linked));
    setAnnouncement(
      linked ? t("announceLinked", { name, next }) : t("announceUnlinked", { name, next }),
    );
  }

  function removeExercise(exerciseId: string) {
    const index = exercises.findIndex((ex) => ex.id === exerciseId);
    const removed = exercises[index];
    if (!removed) return;
    const neighbour = exercises[index + 1] ?? exercises[index - 1];
    change((list) => normalizeSupersetGroups(list.filter((ex) => ex.id !== exerciseId)));
    if (mobileSetsExerciseId === exerciseId) setMobileSetsOpen(false);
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
        onClick: () =>
          change((list) => {
            if (list.some((ex) => ex.id === removed.id)) return list;
            const next = [...list];
            next.splice(Math.min(index, next.length), 0, removed);
            return normalizeSupersetGroups(next);
          }),
      },
    });
  }

  /** Phone opens the sets sheet; tablet and desktop open the card inline. */
  function toggleExercise(exerciseId: string) {
    if (wide) {
      setOpenExerciseId((current) => (current === exerciseId ? null : exerciseId));
    } else {
      setMobileSetsExerciseId(exerciseId);
      setMobileSetsOpen(true);
    }
  }

  const supersetSlots = supersetSlotsOf(exercises);
  const restModeAt = (index: number): "set" | "round" | "none" => {
    if (supersetSlots[index] == null) return "set";
    return isLinkedToNext(exercises, index) ? "none" : "round";
  };
  const nextNameAt = (index: number) =>
    isLinkedToNext(exercises, index) ? (exercises[index + 1]?.exercise.name ?? null) : null;
  const mobileSetsExercise = exercises.find((e) => e.id === mobileSetsExerciseId) ?? null;
  const mobileSetsIndex = exercises.findIndex((e) => e.id === mobileSetsExerciseId);

  return (
    <>
      {/* Exercises */}
      {exercises.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
          <h3 className="text-lg font-semibold">{t("emptyExercisesTitle")}</h3>
          <p className="text-muted-foreground max-w-sm text-sm leading-relaxed">
            {t("emptyExercisesBody")}
          </p>
        </div>
      ) : (
        <ol className="flex flex-col">
          {exercises.map((item, idx) => {
            const next = exercises[idx + 1];
            const linked = isLinkedToNext(exercises, idx);
            const slot = supersetSlots[idx] ?? null;
            // One flat list keyed by exercise, so reordering and linking keep focus.
            return (
              <li key={item.id} className="flex flex-col">
                {slot?.first && (
                  <div className="flex flex-wrap items-baseline gap-x-2 px-1.5 pb-1.5">
                    <p className="text-primary text-xs font-bold tracking-wider uppercase">
                      {t("supersetLabel", { letter: slot.letter })}
                    </p>
                    <p className="text-muted-foreground text-xs">{t("supersetHint")}</p>
                  </div>
                )}
                <ExerciseCard
                  item={item}
                  supersetTag={slot?.tag ?? null}
                  index={idx}
                  total={exercises.length}
                  unit={unit}
                  open={openExerciseId === item.id}
                  wide={wide}
                  restMode={restModeAt(idx)}
                  nextName={nextNameAt(idx)}
                  onToggle={() => toggleExercise(item.id)}
                  onChange={(nextItem) => updateExercise(item.id, nextItem)}
                  onMove={(from, to) => stepActiveExercise(from, to > from ? 1 : -1)}
                  onRemove={() => removeExercise(item.id)}
                  onDragStart={(from) => {
                    dragExerciseIndex.current = from;
                  }}
                  onDragEnd={() => {
                    dragExerciseIndex.current = null;
                  }}
                  onDropOn={(to) => {
                    if (dragExerciseIndex.current !== null && dragExerciseIndex.current !== to) {
                      dropExercise(dragExerciseIndex.current, to);
                    }
                    dragExerciseIndex.current = null;
                  }}
                />
                {next ? (
                  <div className="relative flex h-11 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2",
                        linked ? "bg-primary" : "bg-border",
                      )}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(
                        "bg-background dark:bg-background hover:bg-surface-raised dark:hover:bg-surface-raised relative h-9 gap-1.5 rounded-full px-3 text-xs font-semibold",
                        linked
                          ? "border-primary text-primary hover:text-primary"
                          : "text-muted-foreground border-dashed",
                      )}
                      aria-label={
                        linked
                          ? t("unlinkSupersetLabel", {
                              name: item.exercise.name,
                              next: next.exercise.name,
                            })
                          : t("linkSupersetLabel", {
                              name: item.exercise.name,
                              next: next.exercise.name,
                            })
                      }
                      onClick={() => linkExercise(idx, !linked)}
                    >
                      {linked ? (
                        <Unlink2 className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Link2 className="size-3.5" aria-hidden="true" />
                      )}
                      {linked ? t("unlinkSuperset") : t("linkSuperset")}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {/* Add bar: above the phone's bottom navigation, at the bottom of the day elsewhere */}
      <div
        data-page-sticky-bottom
        className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 md:bottom-4"
      >
        <QuickAdd
          exercises={options}
          disabled={exercises.length >= MAX_EXERCISES}
          disabledHint={t("quickAddFull", { max: MAX_EXERCISES })}
          onAdd={(exercise, scheme) => addExercise(exercise, scheme)}
          onCreate={(name, scheme) => setCreate({ name, scheme, key: Date.now() })}
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {/* Phone: one exercise in a bottom sheet */}
      <MobileSetsSheet
        open={mobileSetsOpen}
        exercise={mobileSetsExercise}
        index={mobileSetsIndex}
        total={exercises.length}
        unit={unit}
        restMode={restModeAt(mobileSetsIndex)}
        nextName={nextNameAt(mobileSetsIndex)}
        onChange={(next) => updateExercise(next.id, next)}
        onMove={(direction) => stepActiveExercise(mobileSetsIndex, direction)}
        onRemove={() => {
          if (mobileSetsExerciseId) removeExercise(mobileSetsExerciseId);
        }}
        onClose={closeMobileSets}
      />

      {/* A custom exercise named in the add bar, then added to the session */}
      {create && (
        <ExerciseForm
          key={create.key}
          open
          onOpenChange={(open) => {
            if (!open) setCreate(null);
          }}
          exercise={null}
          initialName={create.name}
          onSaved={(saved) => {
            const option: ExerciseOption = { ...saved, isCustom: true };
            onExerciseCreated(option);
            addExercise(option, create.scheme);
            setCreate(null);
          }}
        />
      )}
    </>
  );
}
