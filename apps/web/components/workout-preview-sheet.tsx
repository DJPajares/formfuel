"use client";

import { formatDuration, formatRepRange, type WorkoutSection } from "@formfuel/shared";
import { BookOpen, ChevronRight, CirclePlay, Play } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { AvailableAtText } from "@/components/available-at";
import { ExerciseGuide, NewBadge } from "@/components/exercise-guide";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { restClock } from "@/components/live/rest-bar";
import { useMe } from "@/components/me-provider";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { ErrorState, LoadingState } from "@/components/states";
import { SupersetRows, SupersetTag, useSupersets } from "@/components/superset-group";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { SectionHeading, workoutGroups } from "@/components/workout-sections";
import { useAvailability } from "@/lib/offline/availability";
import { cn } from "@/lib/utils";
import { type DayLoad, loadWorkoutDay, type WorkoutDay } from "@/lib/workout-day";

/** A workout to preview: its exercises, read through the offline workout-day cache. */
export interface WorkoutPreview {
  /** Null once its plan day was deleted: there are no exercises to show. */
  dayId: string | null;
  title: string;
  /** The line above the title ("Day 2 · ~45 min", or the date). */
  meta: string;
  /** Shown under the title, such as the workout's status. */
  status?: ReactNode;
  /** The button at the end, or none when it can't be started (a finished workout). */
  start: { href: string; label: string; ariaLabel?: string } | null;
  /** What shows when there are no exercises to read (no `dayId`). */
  removedText?: string;
}

/**
 * A workout's exercises in a sheet (bottom on phones, beside from tablets up), with Start. Each
 * exercise opens a guide to learn it before the day: pushed with Back on phones, beside the list
 * from tablets up.
 */
export function WorkoutPreviewSheet({
  clientId,
  target,
  onOpenChange,
}: {
  clientId: string | null;
  target: WorkoutPreview | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("PlanPage");
  const [attempt, setAttempt] = useState(0);
  const dayId = target?.dayId ?? null;
  const key = clientId && dayId ? `${clientId}:${dayId}:${attempt}` : null;
  const [loaded, setLoaded] = useState<{ key: string; result: DayLoad } | null>(null);
  const result = key && loaded?.key === key ? loaded.result : undefined;
  // The exercise open in the guide, for this target only; phones show the list while it's null.
  const targetKey = target ? `${target.dayId}:${target.title}` : null;
  const [picked, setPicked] = useState<{ key: string; index: number } | null>(null);
  const selected = picked && picked.key === targetKey ? picked.index : null;
  const setSelected = (index: number | null) =>
    setPicked(index === null || !targetKey ? null : { key: targetKey, index });

  useEffect(() => {
    if (!clientId || !dayId || !key) return;
    let active = true;
    void loadWorkoutDay(clientId, dayId).then((next) => {
      if (active) setLoaded({ key, result: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, dayId, key]);

  return (
    <Sheet
      open={target !== null}
      onOpenChange={(isOpen) => {
        // The next preview, even of the same workout, starts at its list.
        if (!isOpen) setPicked(null);
        onOpenChange(isOpen);
      }}
    >
      <SheetContent
        side="bottom"
        desktop="right"
        scrollable
        className={cn(FOOD_SHEET_CLASS, target?.dayId && "md:max-w-3xl lg:max-w-4xl")}
        closeLabel={t("previewClose")}
      >
        {target && (
          <div className="flex flex-col gap-4 px-4 pt-4">
            <SheetHeader
              className={cn("p-0 pr-12 text-left", selected !== null && "max-md:sr-only")}
            >
              <SheetDescription className="text-primary text-sm font-semibold tracking-wider uppercase tabular-nums">
                {target.meta}
              </SheetDescription>
              <SheetTitle className="text-xl font-bold tracking-tight">{target.title}</SheetTitle>
            </SheetHeader>

            {target.status && (
              <div className={cn(selected !== null && "max-md:hidden")}>{target.status}</div>
            )}

            {!target.dayId && (
              <p className="text-muted-foreground py-4 text-center text-base md:text-sm">
                {target.removedText ?? t("previewRemoved")}
              </p>
            )}

            {result?.kind === "ready" && result.day.description && (
              <p
                className={cn(
                  "text-muted-foreground max-w-prose text-base leading-relaxed whitespace-pre-line md:text-sm",
                  selected !== null && "max-md:hidden",
                )}
              >
                {result.day.description}
              </p>
            )}

            {target.dayId && result === undefined && <LoadingState rows={3} />}

            {result && result.kind !== "ready" && (
              <ErrorState
                title={t("previewLoadFailedTitle")}
                description={t("previewLoadFailedBody")}
                onRetry={() => setAttempt((n) => n + 1)}
              />
            )}

            {result?.kind === "ready" &&
              (result.day.exercises.length === 0 ? (
                <p className="text-muted-foreground py-4 text-center text-base md:text-sm">
                  {t("previewEmpty")}
                </p>
              ) : (
                <WorkoutExercises
                  key={`${target.dayId}:${target.title}`}
                  day={result.day}
                  title={target.title}
                  selected={selected}
                  onSelect={setSelected}
                />
              ))}

            {target.start && (
              <Link
                href={target.start.href}
                aria-label={target.start.ariaLabel}
                onClick={() => {
                  setPicked(null);
                  onOpenChange(false);
                }}
                className={buttonVariants({
                  size: "lg",
                  className: cn(
                    "focus-visible:ring-offset-surface h-12 w-full gap-2 rounded-full text-base font-semibold focus-visible:ring-offset-2 motion-safe:active:scale-[0.99] md:h-11",
                    // On phones the guide has its own Previous and Next at the bottom.
                    selected !== null && "max-md:hidden",
                  ),
                })}
              >
                <Play className="size-4" aria-hidden="true" />
                {target.start.label}
              </Link>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

const PHONE_QUERY = "(max-width: 767.98px)";

/**
 * A row's set count and target: its working sets, or its warm-up sets when it has only those
 * (a warm-up move or a stretch), so every row says what to do.
 */
function rowSets(exercise: WorkoutDay["exercises"][number]) {
  const working = exercise.sets.filter((s) => s.setType === "working");
  const sets = working.length > 0 ? working : exercise.sets;
  const timed = sets.find((s) => s.targetDurationSeconds != null);
  const reps = timed
    ? formatDuration(timed.targetDurationSeconds!)
    : sets.length > 0
      ? formatRepRange(
          Math.min(...sets.map((s) => s.repMin)),
          Math.max(...sets.map((s) => s.repMax)),
        )
      : null;
  return { count: sets.length, reps };
}

/** The exercise list and its guide: one at a time on phones, side by side from tablets up. */
function WorkoutExercises({
  day,
  title,
  selected,
  onSelect,
}: {
  day: WorkoutDay;
  title: string;
  /** The exercise open in the guide; null shows the list on phones. */
  selected: number | null;
  onSelect: (index: number | null) => void;
}) {
  const t = useTranslations("WorkoutGuide");
  const tPlan = useTranslations("PlanPage");
  const tSection = useTranslations("WorkoutSections");
  const { state: meState } = useMe();
  const unit = meState.kind === "ready" ? meState.me.unitPreference : "kg";
  const meId = meState.kind === "ready" ? meState.me.id : null;
  const availability = useAvailability(meId);
  const listId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // Where focus goes once the view changes on a phone, so it never drops to the page.
  const pendingFocus = useRef<"heading" | number | null>(null);
  // The warm-up and cool-down start folded to one line, so the main work leads.
  const [collapsed, setCollapsed] = useState<ReadonlySet<WorkoutSection>>(
    () => new Set<WorkoutSection>(["warmup", "cooldown"]),
  );

  // Runs after each render; it only acts when a view change asked for focus.
  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target === "heading") {
      // A row low in the list leaves the sheet scrolled down: start the guide at its top.
      guideRef.current?.scrollIntoView({ block: "start" });
      headingRef.current?.focus({ preventScroll: true });
    } else if (typeof target === "number") rowRefs.current[target]?.focus();
  });

  const exercises = day.exercises;
  const isNew = exercises.map(
    (ex) => !day.previousSets.some((set) => set.exerciseId === ex.exerciseId),
  );
  const newCount = isNew.filter(Boolean).length;
  const groups = workoutGroups(exercises);
  const sectioned = groups.length > 1;
  // Beside the list (tablets up) the guide starts on the first exercise shown, not a folded one.
  const firstShown = sectioned ? (groups.find((g) => !collapsed.has(g.section))?.start ?? 0) : 0;
  const guideIndex = Math.min(selected ?? firstShown, exercises.length - 1);
  const guideGroup = sectioned
    ? groups.find((g) => guideIndex >= g.start && guideIndex < g.start + g.items.length)
    : undefined;
  const supersets = useSupersets(exercises);
  const guidePosition = supersets.positionOf(
    guideIndex,
    exercises.length,
    guideGroup
      ? { section: guideGroup.section, start: guideGroup.start, count: guideGroup.items.length }
      : undefined,
  );
  const exercise = exercises[guideIndex]!;
  const next = exercises[guideIndex + 1];

  // Opening an exercise in the guide unfolds its section, so its row is there to come back to.
  const unfoldAt = (index: number) => {
    const group = groups.find((g) => index >= g.start && index < g.start + g.items.length);
    if (!group || !collapsed.has(group.section)) return;
    setCollapsed((current) => {
      const updated = new Set(current);
      updated.delete(group.section);
      return updated;
    });
  };
  const open = (index: number) => {
    unfoldAt(index);
    // On phones the guide replaces the list; from tablets up the list stays where it is.
    if (window.matchMedia(PHONE_QUERY).matches) pendingFocus.current = "heading";
    onSelect(index);
  };
  // The guide is rebuilt for each exercise, so Previous and Next would drop focus: keep it on it.
  const step = (index: number) => {
    unfoldAt(index);
    pendingFocus.current = "heading";
    onSelect(index);
  };
  const back = () => {
    pendingFocus.current = guideIndex;
    onSelect(null);
  };

  const toggleSection = (section: WorkoutSection) =>
    setCollapsed((current) => {
      const updated = new Set(current);
      if (!updated.delete(section)) updated.add(section);
      return updated;
    });

  const renderRow = (ex: (typeof exercises)[number], idx: number, start: number) => {
    const sets = rowSets(ex);
    const active = idx === guideIndex;
    const tag = supersets.tagOf(idx);
    return (
      <li key={`${ex.exerciseId}:${ex.position}`}>
        <Button
          type="button"
          variant="ghost"
          ref={(el) => {
            rowRefs.current[idx] = el;
          }}
          onClick={() => open(idx)}
          aria-current={selected !== null && active ? "true" : undefined}
          className={cn(
            "bg-surface hover:bg-surface-raised dark:hover:bg-surface-raised h-auto w-full justify-start gap-3 rounded-xl border-border p-2.5 text-left font-normal whitespace-normal",
            active && "md:border-primary md:bg-surface-raised",
          )}
        >
          <ExerciseThumb
            primary={ex.primaryMuscles}
            secondary={ex.secondaryMuscles}
            className="h-14 w-[4.5rem] md:h-12 md:w-16"
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {tag && <SupersetTag tag={tag} />}
              <span className="text-base font-semibold break-words md:text-sm">
                {tPlan("exerciseRow", { index: idx - start + 1, name: ex.name })}
              </span>
              {isNew[idx] && <NewBadge />}
            </span>
            <span className="text-muted-foreground flex flex-wrap items-center gap-x-2.5 text-sm tabular-nums">
              {sets.count > 0 && sets.reps && (
                <span>{t("setsShort", { count: sets.count, reps: sets.reps })}</span>
              )}
              {/* In a superset the rest comes after the round, shown on the superset. */}
              {ex.restSeconds > 0 && tag === null && (
                <span>
                  {tPlan(ex.activeRest ? "restShortActive" : "restShort", {
                    time: restClock(ex.restSeconds),
                  })}
                </span>
              )}
              {(ex.videoUrl || ex.animationClip) && (
                <span className="text-primary inline-flex items-center gap-1">
                  <CirclePlay className="size-3.5" aria-hidden="true" />
                  {t("demo")}
                </span>
              )}
            </span>
            {availability && (
              <AvailableAtText
                gyms={availability.gyms}
                sets={availability.byExercise.get(ex.exerciseId)}
              />
            )}
          </span>
          <ChevronRight
            className="text-muted-foreground size-5 shrink-0 md:hidden"
            aria-hidden="true"
          />
        </Button>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4 md:grid md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:items-start md:gap-6">
      <div className={cn("flex flex-col gap-3", selected !== null && "max-md:hidden")}>
        <div className="bg-surface-raised flex flex-col gap-3 rounded-xl p-3.5">
          <p className="flex gap-2.5 text-base md:text-sm">
            <BookOpen className="text-primary mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <span>
              {newCount > 0 && (
                <strong className="font-semibold">{t("newCount", { count: newCount })} </strong>
              )}
              <span className="text-muted-foreground">
                {newCount > 0 ? t("newHint") : t("learnHint")}
              </span>
            </span>
          </p>
          <Button
            type="button"
            variant="outline"
            className="border-primary text-primary h-11 rounded-full text-base font-semibold md:hidden"
            onClick={() => open(0)}
          >
            {t("learn")}
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>

        {sectioned ? (
          groups.map((group) => {
            const folded = collapsed.has(group.section);
            return (
              <section key={group.start} className="flex flex-col gap-2">
                <SectionHeading
                  section={group.section}
                  count={group.items.length}
                  minutes={group.minutes}
                  collapsed={folded}
                  names={supersets.namesOf(group.start, group.items.length)}
                  onToggle={() => toggleSection(group.section)}
                />
                {!folded && (
                  <ol aria-label={tSection(group.section)} className="flex flex-col gap-2.5">
                    <SupersetRows
                      exercises={exercises}
                      start={group.start}
                      count={group.items.length}
                      idPrefix={listId}
                      renderRow={(idx) => renderRow(exercises[idx]!, idx, group.start)}
                    />
                  </ol>
                )}
              </section>
            );
          })
        ) : (
          <ol aria-label={t("exercises")} className="flex flex-col gap-2.5">
            <SupersetRows
              exercises={exercises}
              idPrefix={listId}
              renderRow={(idx) => renderRow(exercises[idx]!, idx, 0)}
            />
          </ol>
        )}
      </div>

      <div
        ref={guideRef}
        className={cn("scroll-mt-4 md:border-l md:pl-6", selected === null && "max-md:hidden")}
      >
        <ExerciseGuide
          key={guideIndex}
          exercise={exercise}
          index={guideIndex}
          total={exercises.length}
          isNew={isNew[guideIndex]!}
          previous={day.previousSets.filter((set) => set.exerciseId === exercise.exerciseId)}
          unit={unit}
          workoutTitle={title}
          headingRef={headingRef}
          onBack={back}
          onPrevious={() => step(Math.max(guideIndex - 1, 0))}
          onNext={() => (next ? step(guideIndex + 1) : back())}
          nextName={next?.name ?? null}
          positionLabel={guidePosition}
          restNote={supersets.restNoteOf(guideIndex)}
          availableAt={
            meId
              ? {
                  clientId: meId,
                  gyms: availability?.gyms ?? [],
                  sets: availability?.byExercise.get(exercise.exerciseId),
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}
