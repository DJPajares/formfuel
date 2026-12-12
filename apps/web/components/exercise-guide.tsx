"use client";

import {
  bestPreviousSet,
  formatDuration,
  formatRepRange,
  isMuscle,
  type LoadUnit,
  type PreviousSet,
  type WorkoutDayRecord,
  type GymRecord,
  type GymSets,
} from "@formfuel/shared";
import { ChevronLeft } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode, Ref } from "react";
import { AvailableAtLine } from "@/components/available-at";
import { ExerciseDemo } from "@/components/exercise-demo";
import { restClock } from "@/components/live/rest-bar";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { Button } from "@/components/ui/button";
import { formatLoad } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MuscleZoom } from "@/components/muscle-zoom";

export type GuideExercise = WorkoutDayRecord["exercises"][number];

/** Sets of an exercise by type, and the working rep range or duration, for one-line summaries. */
export function setSummary(exercise: GuideExercise) {
  const warmups = exercise.sets.filter((s) => s.setType === "warmup").length;
  const working = exercise.sets.filter((s) => s.setType === "working");
  const drops = exercise.sets.filter((s) => s.setType === "drop").length;
  const timed = working.find((s) => s.targetDurationSeconds != null);
  const reps = timed
    ? formatDuration(timed.targetDurationSeconds!)
    : working.length > 0
      ? formatRepRange(
          Math.min(...working.map((s) => s.repMin)),
          Math.max(...working.map((s) => s.repMax)),
        )
      : null;
  return { warmups, working: working.length, drops, reps };
}

/** A beginner-friendly page for one exercise of a workout: muscles, demo, steps, sets (PRD §7). */
export function ExerciseGuide({
  exercise,
  index,
  total,
  isNew,
  previous,
  unit,
  workoutTitle,
  headingRef,
  onBack,
  onPrevious,
  onNext,
  nextName,
  positionLabel,
  restNote,
  primaryAction,
  availableAt,
  live = false,
}: {
  exercise: GuideExercise;
  index: number;
  total: number;
  isNew: boolean;
  /** The sets of the last finished session that logged this exercise. */
  previous: readonly PreviousSet[];
  unit: LoadUnit;
  workoutTitle: string;
  headingRef?: Ref<HTMLHeadingElement>;
  onBack: () => void;
  onPrevious: () => void;
  onNext: () => void;
  /** The next exercise's name, or null on the last one. */
  nextName: string | null;
  /** Where it sits, such as "Main · 2 of 6"; defaults to its place in the whole workout. */
  positionLabel?: string;
  /** Replaces the "Rest between sets" line, such as the rest of a superset round. */
  restNote?: string;
  /** Optional primary CTA rendered above the Previous/Next navigation (e.g. jump to exercise in live mode). */
  primaryAction?: ReactNode;
  /** The client's own "Available at" for this exercise, editable here. */
  availableAt?: { clientId: string; gyms: readonly GymRecord[]; sets: GymSets | undefined };
  /** Keeps all interactive controls at least 48 x 48 px across every breakpoint (live mode). */
  live?: boolean;
}) {
  const t = useTranslations("WorkoutGuide");
  const tPlan = useTranslations("PlanPage");
  const tMuscles = useTranslations("Muscles");
  const format = useFormatter();
  const muscleList = (tags: readonly string[]) =>
    format.list(tags.map((tag) => (isMuscle(tag) ? tMuscles(tag) : tag)));
  const secondary = exercise.secondaryMuscles;
  const sets = setSummary(exercise);
  const best = bestPreviousSet(previous);

  return (
    <div className="flex flex-col gap-4">
      {/* Clear of the sheet's close button, which sits over this row on phones. */}
      <div className={cn("flex min-w-0 items-center md:hidden", !live && "pr-12")}>
        <Button
          type="button"
          variant="ghost"
          className={cn("-ml-3 min-w-0 shrink gap-1 px-3 text-base", live ? "h-12" : "h-11")}
          onClick={onBack}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
          <span className="truncate">{t("back", { title: workoutTitle })}</span>
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-muted-foreground text-base tabular-nums md:text-sm">
          {positionLabel ?? t("position", { index: index + 1, total })}
        </p>
        <div className="flex gap-1" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={cn(
                "h-1 flex-1 rounded-full",
                i <= index ? "bg-primary" : "bg-surface-raised",
              )}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <h3
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-bold tracking-tight outline-none md:text-lg"
        >
          {exercise.name}
        </h3>
        {isNew && <NewBadge />}
      </div>
      {availableAt && (
        <AvailableAtLine
          clientId={availableAt.clientId}
          exercise={{
            id: exercise.exerciseId,
            name: exercise.name,
            primaryMuscles: exercise.primaryMuscles,
          }}
          gyms={availableAt.gyms}
          sets={availableAt.sets}
          live={live}
          className="-mt-2"
        />
      )}

      <figure className="bg-background flex flex-col gap-2.5 rounded-xl border p-2.5">
        <MuscleZoom
          name={exercise.name}
          primary={exercise.primaryMuscles}
          secondary={secondary}
          className="mx-auto aspect-[4/3] w-full max-w-sm rounded-lg"
        >
          <ExerciseThumb
            primary={exercise.primaryMuscles}
            secondary={secondary}
            texture
            className="size-full rounded-lg"
          />
        </MuscleZoom>
        <figcaption className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-base md:text-sm">
          {exercise.primaryMuscles.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="bg-muscle-primary size-2.5 rounded-full" aria-hidden="true" />
              {t("mainMuscles", { muscles: muscleList(exercise.primaryMuscles) })}
            </span>
          )}
          {secondary.length > 0 && (
            <span className="text-muted-foreground inline-flex items-center gap-1.5">
              <span className="bg-muscle-secondary size-2.5 rounded-full" aria-hidden="true" />
              {t("alsoMuscles", { muscles: muscleList(secondary) })}
            </span>
          )}
        </figcaption>
      </figure>

      <ExerciseDemo
        name={exercise.name}
        videoUrl={exercise.videoUrl}
        animationClip={exercise.animationClip}
        buttonClassName={
          live ? "h-12 w-full justify-center lg:h-12" : "h-12 w-full justify-center md:h-11"
        }
      />

      {exercise.cues.length > 0 && (
        <section className="flex flex-col gap-2">
          <h4 className="text-base font-semibold">{t("howTo")}</h4>
          <ol className="flex flex-col gap-2">
            {exercise.cues.map((cue, i) => (
              <li
                key={`${i}:${cue}`}
                className="bg-background flex gap-2.5 rounded-xl border p-3 text-base md:text-sm"
              >
                <span className="text-primary font-semibold tabular-nums">{i + 1}</span>
                <span>{cue}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h4 className="text-base font-semibold">{t("plan")}</h4>
        <ul className="flex flex-col gap-2 rounded-xl border p-3 text-base tabular-nums md:text-sm">
          {sets.warmups > 0 && (
            <li className="flex items-center gap-2">
              <span className="bg-set-warmup size-2 rounded-full" aria-hidden="true" />
              {tPlan("warmupSets", { count: sets.warmups })}
            </li>
          )}
          {sets.working > 0 && sets.reps && (
            <li className="flex items-center gap-2">
              <span className="bg-set-working size-2 rounded-full" aria-hidden="true" />
              {tPlan("workingSets", { count: sets.working, reps: sets.reps })}
            </li>
          )}
          {sets.drops > 0 && (
            <li className="flex items-center gap-2">
              <span className="bg-set-drop size-2 rounded-full" aria-hidden="true" />
              {tPlan("dropSets", { count: sets.drops })}
            </li>
          )}
          {restNote ? (
            <li className="text-muted-foreground">{restNote}</li>
          ) : (
            exercise.restSeconds > 0 && (
              <li className="text-muted-foreground">
                {t(exercise.activeRest ? "restBetweenActive" : "restBetween", {
                  time: restClock(exercise.restSeconds),
                })}
              </li>
            )
          )}
          {best && (
            <li className="text-muted-foreground">
              {best.durationSeconds != null
                ? t("lastTimeDuration", { duration: formatDuration(best.durationSeconds) })
                : best.loadKg > 0
                  ? t("lastTime", { load: formatLoad(format, best.loadKg, unit), reps: best.reps })
                  : t("lastTimeReps", { reps: best.reps })}
            </li>
          )}
        </ul>
      </section>

      {primaryAction}

      <div className="flex gap-2.5 pt-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className={cn("size-12 shrink-0 rounded-full", live ? "lg:size-12" : "md:size-11")}
          aria-label={t("previous")}
          disabled={index === 0}
          onClick={onPrevious}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={primaryAction ? "outline" : nextName ? "default" : "outline"}
          // From tablets up the list stays beside the guide, so there's nothing to go back to.
          className={cn(
            "h-12 min-w-0 flex-1 rounded-full text-base font-semibold",
            live ? "lg:h-12" : "md:h-11",
            !nextName && "md:hidden",
          )}
          onClick={onNext}
        >
          <span className="truncate">{nextName ? t("next", { name: nextName }) : t("done")}</span>
        </Button>
      </div>
    </div>
  );
}

/** Marks an exercise the client has never logged. */
export function NewBadge() {
  const t = useTranslations("WorkoutGuide");
  return (
    <span className="bg-primary text-primary-foreground shrink-0 rounded-full px-2 py-px text-sm leading-5 font-semibold">
      {t("newBadge")}
    </span>
  );
}
