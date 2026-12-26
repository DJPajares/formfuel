import {
  bestPreviousSet,
  formatDuration,
  formatRepRange,
  groupWorkoutSections,
  isMuscle,
  latestSessionSetsFor,
  type PreviousSet,
  type SetType,
  supersetRangeOf,
  supersetSlotsOf,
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
import { useBeside } from "./breakpoints";
import { ExerciseDemo } from "./exercise-demo";
import { NewBadge, type RowExercise } from "./exercise-rows";
import { clock, useWords } from "./live/words";
import { MuscleZoom } from "./muscle-zoom";

const DOT: Record<SetType, string> = {
  warmup: "bg-set-warmup",
  working: "bg-set-working",
  drop: "bg-set-drop",
};

/**
 * One exercise of a workout for someone new to it: its muscles, the steps and the sets (PRD §7). In
 * place of the list on a phone, and beside it from tablets up.
 */
export function ExerciseGuide({
  exercises,
  index,
  previousSets,
  isNew,
  availability,
  live = false,
  action,
  onIndex,
  onDone,
}: {
  exercises: readonly RowExercise[];
  index: number;
  previousSets: readonly PreviousSet[];
  isNew: boolean;
  availability: Availability | undefined;
  live?: boolean;
  /** The main button, over the way on to the next exercise. */
  action?: ReactNode;
  onIndex: (index: number) => void;
  /** After the last one, back to the list on a phone. */
  onDone: () => void;
}) {
  const t = useTranslations("WorkoutGuide");
  const beside = useBeside();
  const position = usePosition(exercises, index);
  const exercise = exercises[index]!;
  const next = exercises[index + 1];
  const { name, primaryMuscles, secondaryMuscles, cues } = exercise;
  return (
    <View className="gap-4">
      <View className="gap-2">
        <Text className="text-base text-muted-foreground md:text-sm">{position}</Text>
        <View className="flex-row gap-1">
          {exercises.map(({ position: key }, i) => (
            <View
              key={key}
              className={`h-1 flex-1 rounded-full ${i <= index ? "bg-primary" : "bg-muted-foreground/20"}`}
            />
          ))}
        </View>
      </View>
      <View className="gap-1">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text
            accessibilityRole="header"
            className="shrink text-xl font-bold text-foreground md:text-lg"
          >
            {name}
          </Text>
          {isNew && <NewBadge />}
        </View>
        {availability && (
          <View className="flex-row">
            <AvailableAtLine
              live={live}
              availability={availability}
              exerciseId={exercise.exerciseId}
              name={name}
            />
          </View>
        )}
      </View>
      <View className="gap-2.5 rounded-xl border border-border bg-background p-2.5">
        <View className="w-full max-w-sm self-center">
          <MuscleZoom
            key={exercise.exerciseId}
            large
            name={name}
            primary={primaryMuscles}
            secondary={secondaryMuscles}
            className="aspect-[4/3] w-full"
          />
        </View>
        <View className="flex-row flex-wrap gap-x-4 gap-y-1 px-1">
          <Muscles message="mainMuscles" tags={primaryMuscles} />
          <Muscles message="alsoMuscles" tags={secondaryMuscles} />
        </View>
      </View>
      <ExerciseDemo key={`demo${exercise.exerciseId}`} exercise={exercise} />
      {cues.length > 0 && (
        <Part title={t("howTo")}>
          {cues.map((cue, step) => (
            <View
              key={`${step}:${cue}`}
              accessible
              className="flex-row gap-2.5 rounded-xl border border-border bg-background p-3"
            >
              <Text className="text-base font-semibold text-primary md:text-sm">{step + 1}</Text>
              <Text className="flex-1 text-base text-foreground md:text-sm">{cue}</Text>
            </View>
          ))}
        </Part>
      )}
      <Part title={t("plan")}>
        <Sets exercises={exercises} index={index} previousSets={previousSets} />
      </Part>
      {action && <View className="flex-row">{action}</View>}
      <View className="flex-row gap-2.5">
        <IconButton
          variant="outline"
          icon={ChevronLeft}
          label={t("previous")}
          disabled={index === 0}
          onPress={() => onIndex(index - 1)}
        />
        {/* From tablets up the list stays beside it, so there is nothing to go back to. */}
        {(next || !beside) && (
          <Button
            variant={next && !action ? "primary" : "outline"}
            label={next ? t("next", { name: next.name }) : t("done")}
            onPress={() => (next ? onIndex(index + 1) : onDone())}
          />
        )}
      </View>
    </View>
  );
}

function Muscles({
  message,
  tags,
}: {
  message: "mainMuscles" | "alsoMuscles";
  tags: readonly string[];
}) {
  const t = useTranslations("WorkoutGuide");
  const tMuscle = useTranslations("Muscles");
  if (tags.length === 0) return null;
  const main = message === "mainMuscles";
  return (
    <View className="shrink flex-row items-center gap-1.5">
      <View
        className={`size-2.5 rounded-full ${main ? "bg-muscle-primary" : "bg-muscle-secondary"}`}
      />
      <Text
        className={`shrink text-base md:text-sm ${main ? "text-foreground" : "text-muted-foreground"}`}
      >
        {t(message, {
          muscles: tags.map((tag) => (isMuscle(tag) ? tMuscle(tag) : tag)).join(", "),
        })}
      </Text>
    </View>
  );
}

/** "Main · 2 of 6 · A1": its section when there are several, and its place in a superset. */
function usePosition(exercises: readonly RowExercise[], index: number): string {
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
    <View className="gap-2 rounded-xl border border-border p-3">
      {lines.map(
        ({ type, text }) =>
          of(type).length > 0 && (
            <View key={type} className="flex-row items-center gap-2">
              <View className={`size-2 rounded-full ${DOT[type]}`} />
              <Text className="flex-1 text-base text-foreground md:text-sm">{text}</Text>
            </View>
          ),
      )}
      {rest && <Text className="text-base text-muted-foreground md:text-sm">{rest}</Text>}
      {best && (
        <Text className="text-base text-muted-foreground md:text-sm">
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
function useRestNote(exercises: readonly RowExercise[], index: number): string | null {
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
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
        {title}
      </Text>
      {children}
    </View>
  );
}
