"use client";

import {
  estimateDaySeconds,
  formatDuration,
  formatRepRange,
  type GymRecord,
  latestSessionSetsFor,
  type LoadUnit,
  type PreviousSet,
  statusAt,
  type SwapOption,
  type WorkoutSection,
} from "@formfuel/shared";
import { ArrowRight, Check, ChevronRight, CirclePlay, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useMemo, useRef } from "react";
import { hasExerciseDemo } from "@/components/exercise-demo";
import type { AvailabilityState } from "@/lib/offline/availability";
import { ExerciseGuide, type GuideExercise, NewBadge } from "@/components/exercise-guide";
import { restClock } from "@/components/live/rest-bar";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { Button } from "@/components/ui/button";
import { SupersetRows, SupersetTag, useSupersets } from "@/components/superset-group";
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
  started = true,
  starting = false,
  clientId,
  availability,
  gym,
  beforeStart,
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
  /** False before the client presses Start workout (nothing created or moved yet). */
  started?: boolean;
  /** True while the session is being created locally after pressing Start workout. */
  starting?: boolean;
  /** The signed-in client, who can edit where they can do each exercise. */
  clientId: string;
  /** The client's gyms and where they can do each exercise. */
  availability: AvailabilityState | undefined;
  /** The gym the client trains at now, if known. */
  gym: GymRecord | null;
  /** The optional questions, under the title. */
  beforeStart: ReactNode;
}) {
  const t = useTranslations("Live");
  const tGuide = useTranslations("WorkoutGuide");
  const tPlan = useTranslations("PlanPage");
  const tSection = useTranslations("WorkoutSections");
  const tAvail = useTranslations("AvailableAt");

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

  const totalMinutes = useMemo(
    () => Math.max(1, Math.round(estimateDaySeconds(day.exercises) / 60)),
    [day.exercises],
  );
  const groups = useMemo(() => workoutGroups(exercises), [exercises]);
  const sectioned = groups.length > 1;
  const isNew = useMemo(
    () => exercises.map((ex) => !previousSets.some((set) => set.exerciseId === ex.exerciseId)),
    [previousSets, exercises],
  );

  const safeFocus = Math.min(Math.max(0, focus), Math.max(0, exercises.length - 1));
  const guideIndex = Math.min(selected ?? safeFocus, Math.max(0, exercises.length - 1));
  const guideGroup = sectioned
    ? groups.find((g) => guideIndex >= g.start && guideIndex < g.start + g.items.length)
    : undefined;
  // A1, A2... for exercises in a superset, and the guide's position and rest lines.
  const supersets = useSupersets(exercises);
  const tagOf = supersets.tagOf;
  const guidePosition = supersets.positionOf(
    guideIndex,
    exercises.length,
    guideGroup
      ? { section: guideGroup.section, start: guideGroup.start, count: guideGroup.items.length }
      : undefined,
  );
  const guideExercise = exercises[guideIndex];
  const nextExercise = exercises[guideIndex + 1];
  const guideRestNote = supersets.restNoteOf(guideIndex);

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
    const isCurrent = started && idx === safeFocus;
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
            "hover:bg-surface-raised dark:hover:bg-surface-raised h-auto min-h-16 w-full justify-start gap-3 rounded-[1.375rem] p-2 text-left font-normal whitespace-normal lg:h-auto",
            isCurrent && "bg-surface",
            isSelectedInGuide && "md:bg-surface-raised",
          )}
        >
          <ExerciseThumb
            primary={ex.primaryMuscles}
            secondary={ex.secondaryMuscles}
            className="h-14 w-[4.5rem] rounded-2xl border-0"
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {tag && <SupersetTag tag={tag} />}
              <span className="text-base font-semibold break-words">
                {tPlan("exerciseRow", { index: idx - start + 1, name: ex.name })}
              </span>
              {isCurrent && (
                <span className="text-primary shrink-0 text-sm font-semibold">
                  {t("overviewCurrent")}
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
              {showRest && (
                <span>
                  {tPlan(ex.activeRest ? "restShortActive" : "restShort", {
                    time: restClock(ex.restSeconds),
                  })}
                </span>
              )}
              {hasDemo && (
                <span className="text-primary inline-flex items-center gap-1">
                  <CirclePlay className="size-3.5" aria-hidden="true" />
                  {tGuide("demo")}
                </span>
              )}
            </span>
            {gym && statusAt(availability?.byExercise.get(ex.exerciseId), gym.id) === "no" && (
              <span className="text-warning flex min-w-0 items-start gap-1.5 text-sm font-semibold">
                <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">{tAvail("notHere", { gym: gym.name })}</span>
              </span>
            )}
          </span>
          {isComplete ? (
            <span className="text-success mr-1 shrink-0">
              <Check className="size-5" strokeWidth={2.75} aria-hidden="true" />
              <span className="sr-only">{t("overviewDone")}</span>
            </span>
          ) : (
            <ChevronRight
              className="text-muted-foreground mr-1 size-5 shrink-0 md:hidden"
              aria-hidden="true"
            />
          )}
        </Button>
      </li>
    );
  };

  /** Rows from `start` for `count` exercises, with each superset's members in one block. */
  const renderRows = (start: number, count: number, numberFrom: number) => (
    <SupersetRows
      exercises={exercises}
      start={start}
      count={count}
      idPrefix={listId}
      renderRow={(idx) => renderRow(exercises[idx]!, idx, numberFrom)}
    />
  );

  return (
    <section aria-labelledby="session-overview-heading" className="flex flex-col gap-4">
      <h1
        id="session-overview-heading"
        tabIndex={-1}
        className={cn(
          "text-3xl leading-tight font-bold tracking-tight break-words outline-none",
          selected !== null && "max-md:sr-only",
        )}
      >
        {day.title}
      </h1>

      <WorkoutProgress
        minutes={totalMinutes}
        doneSets={doneSets}
        totalSets={totalSets}
        sections={groups.map((group) => ({
          section: group.section,
          minutes: group.minutes,
          sets: group.items.reduce((sum, ex) => sum + ex.sets.length, 0),
          done: group.items.reduce(
            (sum, _, offset) => sum + (doneCounts[group.start + offset] ?? 0),
            0,
          ),
        }))}
        className={cn(selected !== null && "max-md:hidden")}
      />

      <div className={cn("empty:hidden", selected !== null && "max-md:hidden")}>{beforeStart}</div>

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

      <div className="flex flex-col gap-4 md:grid md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:items-start md:gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <div className={cn("flex flex-col gap-3", selected !== null && "max-md:hidden")}>
          {sectioned ? (
            groups.map((group) => (
              <section key={group.start} className="flex flex-col gap-2">
                <SectionHeading
                  section={group.section}
                  count={group.items.length}
                  minutes={group.minutes}
                />
                <ol aria-label={tSection(group.section)} className="flex flex-col gap-2">
                  {renderRows(group.start, group.items.length, group.start)}
                </ol>
              </section>
            ))
          ) : (
            <ol aria-label={tGuide("exercises")} className="flex flex-col gap-2">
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
              workoutTitle={day.title}
              headingRef={headingRef}
              onBack={backToList}
              onPrevious={() => stepGuide(Math.max(guideIndex - 1, 0))}
              onNext={() => (nextExercise ? stepGuide(guideIndex + 1) : backToList())}
              nextName={nextExercise?.name ?? null}
              positionLabel={guidePosition}
              restNote={guideRestNote}
              availableAt={{
                clientId,
                gyms: availability?.gyms ?? [],
                sets: availability?.byExercise.get(guideExercise.exerciseId),
              }}
              live
              primaryAction={
                <div className="hidden pt-1 md:block">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={starting}
                    className="h-12 w-full gap-2 rounded-full text-base font-semibold lg:h-12"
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

const smallUnit = (chunks: ReactNode) => (
  <span className="text-muted-foreground text-base font-normal tracking-normal">{chunks}</span>
);

/** How long the workout takes and how far along it is: one bar, split by section. */
function WorkoutProgress({
  minutes,
  doneSets,
  totalSets,
  sections,
  className,
}: {
  minutes: number;
  doneSets: number;
  totalSets: number;
  sections: { section: WorkoutSection; minutes: number; sets: number; done: number }[];
  className?: string;
}) {
  const t = useTranslations("Live");
  return (
    <div className={cn("summary-card flex flex-col gap-3.5", className)}>
      <div className="flex items-end justify-between gap-3">
        <p className="shrink-0 text-4xl leading-none font-bold tracking-tight tabular-nums">
          {t.rich("overviewMinutes", {
            minutes,
            unit: smallUnit,
          })}
        </p>
        <p className="text-muted-foreground text-right text-base tabular-nums">
          {t("progress", { done: doneSets, total: totalSets })}
        </p>
      </div>
      <div aria-hidden="true" className="flex gap-1">
        {sections.map((item, index) => (
          <span
            key={index}
            className="bg-surface-raised h-2.5 overflow-hidden rounded-full"
            style={{ flexGrow: item.minutes, flexBasis: 0 }}
          >
            <span
              className={cn(
                "block h-full rounded-full",
                sections.length > 1 ? SECTION_DOT[item.section] : "bg-primary",
              )}
              style={{ width: `${item.sets > 0 ? (item.done / item.sets) * 100 : 0}%` }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
