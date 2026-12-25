import {
  bestPreviousSet,
  formatDuration,
  formatRepRange,
  groupWorkoutSections,
  latestSessionSetsFor,
  type PreviousSet,
  type SetType,
  supersetRangeOf,
  supersetSlotsOf,
  type WorkoutDayRecord,
} from "@formfuel/shared";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { useUnit } from "../lib/exercises";
import type { Availability } from "../lib/availability";
import { AvailableAtLine } from "./available-at";
import { Button, IconButton } from "./button";
import { ExerciseDemo } from "./exercise-demo";
import { clock, useWords } from "./live/words";
import { MuscleFigure } from "./muscle-figure";
import { MuscleLists } from "./muscle-zoom";
import { Sheet, SheetBody } from "./sheet";

type GuideExercise = WorkoutDayRecord["exercises"][number];

const DOT: Record<SetType, string> = {
  warmup: "bg-set-warmup",
  working: "bg-set-working",
  drop: "bg-set-drop",
};

/** One exercise of a workout for someone new to it: its muscles, the steps and the sets (PRD §7). */
export function ExerciseGuide({
  exercises,
  index,
  previousSets,
  availability,
  live = false,
  onIndex,
  onClose,
}: {
  exercises: readonly GuideExercise[];
  index: number;
  previousSets: readonly PreviousSet[];
  availability: Availability | undefined;
  live?: boolean;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations("WorkoutGuide");
  const position = usePosition(exercises, index);
  const exercise = exercises[index]!;
  const next = exercises[index + 1];
  return (
    <Sheet
      tall
      title={exercise.name}
      description={position}
      closeLabel={t("close")}
      onClose={onClose}
    >
      {/* Starts at the top for each exercise. */}
      <SheetBody key={index}>
        <ExerciseDemo exercise={exercise} />
        <View className="aspect-[290/268] w-full max-w-xs self-center overflow-hidden rounded-2xl border border-border bg-background">
          <MuscleFigure
            large
            primary={exercise.primaryMuscles}
            secondary={exercise.secondaryMuscles}
          />
        </View>
        <MuscleLists primary={exercise.primaryMuscles} secondary={exercise.secondaryMuscles} />
        {availability && (
          <View className="flex-row">
            <AvailableAtLine
              live={live}
              availability={availability}
              exerciseId={exercise.exerciseId}
              name={exercise.name}
            />
          </View>
        )}
        {exercise.cues.length > 0 && (
          <Part title={t("howTo")}>
            {exercise.cues.map((cue, step) => (
              <View
                key={`${step}:${cue}`}
                accessible
                className="flex-row gap-3 rounded-xl border border-border px-4 py-3"
              >
                <Text className="text-base font-semibold text-primary">{step + 1}</Text>
                <Text className="flex-1 text-base text-foreground">{cue}</Text>
              </View>
            ))}
          </Part>
        )}
        <Part title={t("plan")}>
          <Sets exercises={exercises} index={index} previousSets={previousSets} />
        </Part>
      </SheetBody>
      <View className="flex-row gap-2">
        <IconButton
          large
          variant="outline"
          icon={ChevronLeft}
          label={t("previous")}
          disabled={index === 0}
          onPress={() => onIndex(index - 1)}
        />
        <Button
          large
          variant={next ? "primary" : "outline"}
          label={next ? t("next", { name: next.name }) : t("done")}
          onPress={() => (next ? onIndex(index + 1) : onClose())}
        />
      </View>
    </Sheet>
  );
}

/** "Main · 2 of 6 · A1": its section when there are several, and its place in a superset. */
function usePosition(exercises: readonly GuideExercise[], index: number): string {
  const t = useTranslations("WorkoutGuide");
  const tSection = useTranslations("WorkoutSections");
  const tag = supersetRangeOf(exercises, index) ? supersetSlotsOf(exercises)[index]?.tag : null;
  const groups = groupWorkoutSections(exercises);
  const group = groups.find(({ start, items }) => index < start + items.length);
  if (groups.length > 1 && group) {
    return tSection(tag ? "positionSuperset" : "position", {
      section: tSection(group.section),
      number: index - group.start + 1,
      count: group.items.length,
      tag: tag ?? "",
    });
  }
  return t(tag ? "positionSuperset" : "position", {
    index: index + 1,
    total: exercises.length,
    tag: tag ?? "",
  });
}

function Sets({
  exercises,
  index,
  previousSets,
}: Pick<Parameters<typeof ExerciseGuide>[0], "exercises" | "index" | "previousSets">) {
  const t = useTranslations("WorkoutGuide");
  const tPlan = useTranslations("PlanPage");
  const words = useWords(useUnit());
  const rest = useRestNote(exercises, index);
  const { sets, exerciseId } = exercises[index]!;
  const of = (type: SetType) => sets.filter((set) => set.setType === type);
  const working = of("working");
  const timed = working.find((set) => set.targetDurationSeconds != null);
  const best = bestPreviousSet(latestSessionSetsFor(previousSets, exerciseId));
  const lines: { type: SetType; text: string }[] = [
    { type: "warmup", text: tPlan("warmupSets", { count: of("warmup").length }) },
    ...(working.length > 0
      ? [
          {
            type: "working" as const,
            text: tPlan("workingSets", {
              count: working.length,
              reps: timed
                ? formatDuration(timed.targetDurationSeconds!)
                : formatRepRange(
                    Math.min(...working.map((set) => set.repMin)),
                    Math.max(...working.map((set) => set.repMax)),
                  ),
            }),
          },
        ]
      : []),
    { type: "drop", text: tPlan("dropSets", { count: of("drop").length }) },
  ];
  return (
    <View className="gap-2 rounded-xl border border-border p-4">
      {lines.map(
        ({ type, text }) =>
          of(type).length > 0 && (
            <View key={type} className="flex-row items-center gap-2">
              <View className={`size-2 rounded-full ${DOT[type]}`} />
              <Text className="flex-1 text-base text-foreground">{text}</Text>
            </View>
          ),
      )}
      {rest && <Text className="text-base text-muted-foreground">{rest}</Text>}
      {best && (
        <Text className="text-base text-muted-foreground">
          {best.durationSeconds != null
            ? t("lastTimeDuration", { duration: formatDuration(best.durationSeconds) })
            : best.loadKg > 0
              ? t("lastTime", { load: words.load(best.loadKg), reps: best.reps })
              : t("lastTimeReps", { reps: best.reps })}
        </Text>
      )}
    </View>
  );
}

/** The rest after a set; in a superset it comes only after the round. */
function useRestNote(exercises: readonly GuideExercise[], index: number): string | null {
  const t = useTranslations("WorkoutGuide");
  const tLive = useTranslations("Live");
  const range = supersetRangeOf(exercises, index);
  if (range && index < range.end) {
    return t("supersetNoRestInto", {
      name: tLive("taggedSet", {
        tag: supersetSlotsOf(exercises)[index + 1]?.tag ?? "",
        set: exercises[index + 1]!.name,
      }),
    });
  }
  const { restSeconds, activeRest } = exercises[index]!;
  if (restSeconds <= 0) return null;
  const time = clock(restSeconds);
  if (range) {
    return t(activeRest ? "supersetRestAfterRoundActive" : "supersetRestAfterRound", { time });
  }
  return t(activeRest ? "restBetweenActive" : "restBetween", { time });
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-2 pt-1">
      <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
        {title}
      </Text>
      {children}
    </View>
  );
}
