"use client";

import {
  estimateDaySeconds,
  formatDuration,
  formatRepRange,
  latestSessionSetsFor,
  type LoadUnit,
  type PreviousSet,
  sectionDurations,
  supersetRangeOf,
  supersetSlotsOf,
  type SwapOption,
  workoutSectionsOf,
} from "@formfuel/shared";
import { ArrowRight, Check, ChevronRight, CirclePlay } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef } from "react";
import { hasExerciseDemo } from "@/components/exercise-demo";
import { ExerciseGuide, type GuideExercise, NewBadge } from "@/components/exercise-guide";
import { restClock } from "@/components/live/rest-bar";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { Button } from "@/components/ui/button";
import { SECTION_DOT, SectionHeading, workoutGroups } from "@/components/workout-sections";
import { cn } from "@/lib/utils";
import type { WorkoutDay } from "@/lib/workout-day";

const PHONE_QUERY = "(max-width: 767.98px)";

/** A row's set count and target: working sets, or all sets when an exercise only has warm-ups. */
function rowSets(exercise: GuideExercise) {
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

/**
 * Full-page workout session overview: estimated time per category (Warm-up, Main, Cool-down),
 * all exercises with live progress and swaps, and inline cues/demo with one-tap jump to sets.
 */
export function SessionOverview({
  day,
  unit,
  focus,
  swaps,
  doneCounts,
  previousSets,
  totalSets,
  doneSets,
  selected,
  onSelect,
  onGoToExercise,
}: {
  day: WorkoutDay;
  unit: LoadUnit;
  /** Index of the currently active exercise in `day.exercises`. */
  focus: number;
  /** In-session exercise swaps keyed by planned exercise position. */
  swaps: Readonly<Record<number, SwapOption>>;
  /** Completed set counts aligned with `day.exercises`. */
  doneCounts: readonly number[];
  /** Merged server + local IndexedDB previous sets (includes offline history and swaps). */
  previousSets: readonly PreviousSet[];
  totalSets: number;
  doneSets: number;
  /** The exercise open in the guide; null shows the overview list on phones. */
  selected: number | null;
  onSelect: (index: number | null) => void;
  /** Switches live mode to the sets page on `index`. */
  onGoToExercise: (index: number) => void;
}) {
  const t = useTranslations("Live");
  const tGuide = useTranslations("WorkoutGuide");
  const tPlan = useTranslations("PlanPage");
  const tSection = useTranslations("WorkoutSections");

  const listId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pendingFocus = useRef<"heading" | number | null>(null);

  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target === "heading") {
      guideRef.current?.scrollIntoView({ block: "start" });
      headingRef.current?.focus({ preventScroll: true });
    } else if (typeof target === "number") {
      rowRefs.current[target]?.focus();
    }
  });

  // Apply in-session swaps so the overview and guide always reflect the active exercises.
  const exercises: GuideExercise[] = useMemo(
    () =>
      day.exercises.map((planned) => {
        const swap = swaps[planned.position];
        if (!swap) return planned;
        return {
          ...planned,
          exerciseId: swap.id,
          name: swap.name,
          imagePath: swap.imagePath,
          videoUrl: swap.videoUrl,
          animationClip: swap.animationClip ?? null,
          primaryMuscles: swap.primaryMuscles,
          secondaryMuscles: [],
          cues: swap.defaultCues,
        };
      }),
    [day.exercises, swaps],
  );

  const durations = useMemo(() => sectionDurations(day.exercises), [day.exercises]);
  const totalMinutes = useMemo(
    () => Math.max(1, Math.round(estimateDaySeconds(day.exercises) / 60)),
    [day.exercises],
  );
  const groups = useMemo(() => workoutGroups(exercises), [exercises]);
  const sectioned = groups.length > 1;
  const sectionsByIndex = useMemo(() => workoutSectionsOf(day.exercises), [day.exercises]);

  const completedBySection = useMemo(() => {
    const map = new Map<string, number>();
    day.exercises.forEach((ex, idx) => {
      const done = doneCounts[idx] ?? 0;
      if (ex.sets.length > 0 && done >= ex.sets.length) {
        const sec = sectionsByIndex[idx] ?? "main";
        map.set(sec, (map.get(sec) ?? 0) + 1);
      }
    });
    return map;
  }, [day.exercises, doneCounts, sectionsByIndex]);

  const isNew = useMemo(
    () => exercises.map((ex) => !previousSets.some((set) => set.exerciseId === ex.exerciseId)),
    [previousSets, exercises],
  );

  const safeFocus = Math.min(Math.max(0, focus), Math.max(0, exercises.length - 1));
  const guideIndex = Math.min(selected ?? safeFocus, Math.max(0, exercises.length - 1));
  const guideGroup = sectioned
    ? groups.find((g) => guideIndex >= g.start && guideIndex < g.start + g.items.length)
    : undefined;
  // A1, A2... for exercises in a superset.
  const supersetSlots = useMemo(() => supersetSlotsOf(day.exercises), [day.exercises]);
  const tagOf = (index: number) =>
    supersetRangeOf(day.exercises, index) ? (supersetSlots[index]?.tag ?? null) : null;
  const guideTag = tagOf(guideIndex);
  const guidePosition = guideGroup
    ? tSection(guideTag ? "positionSuperset" : "position", {
        section: tSection(guideGroup.section),
        tag: guideTag ?? "",
        number: guideIndex - guideGroup.start + 1,
        count: guideGroup.items.length,
      })
    : guideTag
      ? tGuide("positionSuperset", {
          index: guideIndex + 1,
          total: exercises.length,
          tag: guideTag,
        })
      : undefined;
  const guideExercise = exercises[guideIndex];
  const nextExercise = exercises[guideIndex + 1];
  // In a superset: straight into the next member, and rest only after the round.
  const guideRange = supersetRangeOf(day.exercises, guideIndex);
  const guideRestNote = !guideRange
    ? undefined
    : guideIndex < guideRange.end
      ? tGuide("supersetNoRestInto", {
          name: t("taggedSet", {
            tag: supersetSlots[guideIndex + 1]?.tag ?? "",
            set: exercises[guideIndex + 1]?.name ?? "",
          }),
        })
      : day.exercises[guideIndex]!.restSeconds > 0
        ? tGuide("supersetRestAfterRound", {
            time: restClock(day.exercises[guideIndex]!.restSeconds),
          })
        : undefined;

  const openGuide = (index: number) => {
    if (window.matchMedia(PHONE_QUERY).matches) pendingFocus.current = "heading";
    onSelect(index);
  };
  const stepGuide = (index: number) => {
    pendingFocus.current = "heading";
    onSelect(index);
  };
  const backToList = () => {
    pendingFocus.current = guideIndex;
    onSelect(null);
  };

  const renderRow = (ex: GuideExercise, idx: number, start: number) => {
    const tag = tagOf(idx);
    // In a superset the rest comes after the round, shown on the superset, not on each member.
    const showRest = ex.restSeconds > 0 && tag === null;
    const setCount = ex.sets.length;
    const done = doneCounts[idx] ?? 0;
    const isComplete = setCount > 0 && done >= setCount;
    const isCurrent = idx === safeFocus;
    const isSelectedInGuide = idx === guideIndex;
    const sets = rowSets(ex);
    const hasDemo = hasExerciseDemo(ex.videoUrl, ex.animationClip);

    return (
      <li key={`${ex.exerciseId}:${ex.position}`}>
        <Button
          type="button"
          variant="ghost"
          ref={(el) => {
            rowRefs.current[idx] = el;
          }}
          onClick={() => openGuide(idx)}
          aria-current={isSelectedInGuide ? "true" : undefined}
          className={cn(
            "bg-surface hover:bg-surface-raised dark:hover:bg-surface-raised h-auto min-h-14 w-full justify-start gap-3 rounded-xl border border-border p-2.5 text-left font-normal whitespace-normal",
            isCurrent && "border-primary/60",
            isSelectedInGuide && "md:border-primary md:bg-surface-raised",
          )}
        >
          <ExerciseThumb
            primary={ex.primaryMuscles}
            secondary={ex.secondaryMuscles}
            className="h-14 w-[4.5rem] md:h-12 md:w-16"
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {tag && (
                <span className="bg-primary/15 text-primary shrink-0 rounded-full px-2 py-px text-sm leading-5 font-bold">
                  {tag}
                </span>
              )}
              <span className="text-base font-semibold break-words md:text-sm">
                {tPlan("exerciseRow", { index: idx - start + 1, name: ex.name })}
              </span>
              {isCurrent && (
                <span className="border-primary/40 bg-surface text-primary shrink-0 rounded-full border px-2 py-px text-sm leading-5 font-semibold">
                  {t("overviewCurrent")}
                </span>
              )}
              {isComplete && (
                <span className="border-success/40 bg-surface text-success inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-px text-sm leading-5 font-semibold">
                  <Check className="size-3.5" strokeWidth={2.75} aria-hidden="true" />
                  {t("overviewDone")}
                </span>
              )}
              {!isCurrent && !isComplete && isNew[idx] && <NewBadge />}
            </span>
            <span className="text-muted-foreground flex flex-wrap items-center gap-x-2.5 text-sm tabular-nums">
              {done > 0 ? (
                <span>{t("overviewSetsProgress", { done, total: setCount })}</span>
              ) : (
                sets.count > 0 &&
                sets.reps && (
                  <span>{tGuide("setsShort", { count: sets.count, reps: sets.reps })}</span>
                )
              )}
              {showRest && <span>{tPlan("restShort", { time: restClock(ex.restSeconds) })}</span>}
              {hasDemo && (
                <span className="text-primary inline-flex items-center gap-1">
                  <CirclePlay className="size-3.5" aria-hidden="true" />
                  {tGuide("demo")}
                </span>
              )}
            </span>
          </span>
          <ChevronRight
            className="text-muted-foreground size-5 shrink-0 md:hidden"
            aria-hidden="true"
          />
        </Button>
      </li>
    );
  };

  /** Rows from `start` for `count` exercises, with each superset's members in one block. */
  const renderRows = (start: number, count: number, numberFrom: number) => {
    const rows: React.ReactNode[] = [];
    let idx = start;
    while (idx < start + count) {
      const range = supersetRangeOf(day.exercises, idx);
      if (!range) {
        rows.push(renderRow(exercises[idx]!, idx, numberFrom));
        idx++;
        continue;
      }
      const from = idx;
      const to = Math.min(range.end, start + count - 1);
      const letter = supersetSlots[from]?.letter ?? "";
      const rest = day.exercises[range.end]!.restSeconds;
      const titleId = `${listId}-superset-${letter}`;
      rows.push(
        <li key={`superset:${day.exercises[from]!.position}`}>
          <div className="border-primary/40 flex flex-col gap-2 rounded-2xl border border-dashed p-2">
            <p className="flex flex-col px-1 pt-0.5">
              <span id={titleId} className="text-sm font-bold">
                {t("supersetTitle", { letter })}
              </span>
              <span className="text-muted-foreground text-sm">
                {rest > 0
                  ? t("supersetHintRest", { time: restClock(rest) })
                  : t("supersetHintNoRest")}
              </span>
            </p>
            <ol aria-labelledby={titleId} className="flex flex-col gap-2">
              {exercises
                .slice(from, to + 1)
                .map((ex, offset) => renderRow(ex, from + offset, numberFrom))}
            </ol>
          </div>
        </li>,
      );
      idx = to + 1;
    }
    return rows;
  };

  return (
    <section aria-labelledby="session-overview-heading" className="flex flex-col gap-4">
      <div className={cn("flex flex-col gap-1", selected !== null && "max-md:sr-only")}>
        <p className="text-primary text-sm font-semibold tracking-wider uppercase tabular-nums">
          {t("overviewMeta", { done: doneSets, total: totalSets, minutes: totalMinutes })}
        </p>
        <h2
          id="session-overview-heading"
          tabIndex={-1}
          className="text-xl font-bold tracking-tight outline-none md:text-2xl"
        >
          {t("overviewTitle")}
        </h2>
      </div>

      {day.description && (
        <p
          className={cn(
            "text-muted-foreground max-w-prose text-base leading-relaxed whitespace-pre-line md:text-sm",
            selected !== null && "max-md:hidden",
          )}
        >
          {day.description}
        </p>
      )}

      {/* Time estimate per category (Warm-up, Main, Cool-down) */}
      {durations.length > 0 && (
        <ul
          aria-label={t("overviewBreakdown")}
          className={cn(
            "grid grid-cols-1 gap-2",
            durations.length === 2 && "sm:grid-cols-2",
            durations.length >= 3 && "sm:grid-cols-3",
            selected !== null && "max-md:hidden",
          )}
        >
          {durations.map((item) => {
            const doneInSection = completedBySection.get(item.section) ?? 0;
            const sectionComplete = doneInSection >= item.exerciseCount;
            return (
              <li
                key={item.section}
                className="bg-surface-raised flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 sm:flex-col sm:items-stretch sm:gap-1"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn("size-2.5 shrink-0 rounded-full", SECTION_DOT[item.section])}
                  />
                  <span className="truncate text-sm font-semibold">{tSection(item.section)}</span>
                </span>
                <span className="flex shrink-0 items-baseline justify-between gap-2 text-sm tabular-nums">
                  <span className="text-foreground font-bold">
                    {t("overviewSectionMinutes", { minutes: item.minutes })}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 text-sm font-medium",
                      sectionComplete ? "text-success" : "text-muted-foreground",
                    )}
                  >
                    {sectionComplete && (
                      <Check className="size-3.5" strokeWidth={2.75} aria-hidden="true" />
                    )}
                    <span aria-hidden="true">
                      {t("overviewSectionProgress", {
                        done: doneInSection,
                        total: item.exerciseCount,
                      })}
                    </span>
                    <span className="sr-only">
                      {t("overviewSectionProgressSr", {
                        done: doneInSection,
                        total: item.exerciseCount,
                      })}
                    </span>
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-4 md:grid md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:items-start md:gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <div className={cn("flex flex-col gap-3", selected !== null && "max-md:hidden")}>
          <p className="text-muted-foreground text-sm">{t("overviewHint")}</p>

          {sectioned ? (
            groups.map((group) => (
              <section key={group.start} className="flex flex-col gap-2">
                <SectionHeading
                  section={group.section}
                  count={group.items.length}
                  minutes={group.minutes}
                />
                <ol aria-label={tSection(group.section)} className="flex flex-col gap-2.5">
                  {renderRows(group.start, group.items.length, group.start)}
                </ol>
              </section>
            ))
          ) : (
            <ol aria-label={tGuide("exercises")} className="flex flex-col gap-2.5">
              {renderRows(0, exercises.length, 0)}
            </ol>
          )}
        </div>

        {guideExercise && (
          <div
            ref={guideRef}
            className={cn(
              "scroll-mt-[calc(7rem+env(safe-area-inset-top))] md:border-l md:pl-6",
              selected === null && "max-md:hidden",
            )}
          >
            <ExerciseGuide
              key={`${guideIndex}:${guideExercise.exerciseId}`}
              exercise={guideExercise}
              index={guideIndex}
              total={exercises.length}
              isNew={isNew[guideIndex] ?? false}
              previous={latestSessionSetsFor(previousSets, guideExercise.exerciseId)}
              unit={unit}
              workoutTitle={t("overviewTitle")}
              headingRef={headingRef}
              onBack={backToList}
              onPrevious={() => stepGuide(Math.max(guideIndex - 1, 0))}
              onNext={() => (nextExercise ? stepGuide(guideIndex + 1) : backToList())}
              nextName={nextExercise?.name ?? null}
              positionLabel={guidePosition}
              restNote={guideRestNote}
              live
              primaryAction={
                <div className="hidden pt-1 md:block">
                  <Button
                    type="button"
                    variant="outline"
                    className="border-primary text-primary h-12 w-full gap-2 rounded-full text-base font-semibold lg:h-12"
                    onClick={() => onGoToExercise(guideIndex)}
                  >
                    {guideIndex === safeFocus && doneSets > 0 ? (
                      t("overviewBackToSets")
                    ) : (
                      <>
                        {t("overviewGoToExercise")}
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </>
                    )}
                  </Button>
                </div>
              }
            />
          </div>
        )}
      </div>
    </section>
  );
}
