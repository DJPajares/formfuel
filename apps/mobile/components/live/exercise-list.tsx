import { groupWorkoutSections } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import BookOpen from "lucide-react-native/icons/book-open";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import type { Availability } from "../../lib/availability";
import type { LiveExercise } from "../../lib/live-model";
import { AvailableAtText } from "../available-at";
import { IconButton } from "../button";
import { useColors } from "../colors";
import { DemoTag } from "../exercise-demo";
import { MuscleThumb } from "../muscle-figure";

/** The workout at a glance, by section: its sets on a tap, and how to do each exercise. */
export function ExerciseList({
  exercises,
  focus,
  availability,
  onOpen,
  onGuide,
}: {
  exercises: readonly LiveExercise[];
  /** The exercise being done, or null before the start. */
  focus: number | null;
  availability: Availability | undefined;
  onOpen: (index: number) => void;
  onGuide: (index: number) => void;
}) {
  const tSection = useTranslations("WorkoutSections");
  const groups = groupWorkoutSections(exercises.map((exercise) => exercise.planned));
  return (
    <View className="gap-5">
      {groups.map(({ section, start, items }) => (
        <View key={start} className="gap-2">
          {groups.length > 1 && (
            <Text
              accessibilityRole="header"
              className="text-base font-semibold text-muted-foreground"
            >
              {tSection(section)}
            </Text>
          )}
          {exercises.slice(start, start + items.length).map((exercise) => (
            <Row
              key={exercise.planned.position}
              exercise={exercise}
              current={exercise.index === focus}
              availability={availability}
              onPress={() => onOpen(exercise.index)}
              onGuide={() => onGuide(exercise.index)}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

function Row({
  exercise,
  current,
  availability,
  onPress,
  onGuide,
}: {
  exercise: LiveExercise;
  current: boolean;
  availability: Availability | undefined;
  onPress: () => void;
  onGuide: () => void;
}) {
  const t = useTranslations("Live");
  const tGuide = useTranslations("WorkoutGuide");
  const colors = useColors();
  const total = exercise.sets.length;
  const done = exercise.doneCount === total;
  const sets = t("overviewSetsProgress", { done: exercise.doneCount, total });
  return (
    <View
      className={`flex-row items-center rounded-2xl border pr-1.5 ${
        current ? "border-primary/60 bg-primary/10" : "border-border bg-surface"
      }`}
    >
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        className="min-h-16 flex-1 flex-row items-center gap-3 py-3 pl-4 active:opacity-80"
      >
        <View
          className={`size-9 items-center justify-center rounded-full ${
            done ? "border border-success/50" : "bg-surface-raised"
          }`}
        >
          {done ? (
            <Check size={18} strokeWidth={2.75} color={colors.success} />
          ) : (
            <Text className="text-sm font-bold text-foreground">
              {exercise.tag ?? exercise.index + 1}
            </Text>
          )}
        </View>
        <MuscleThumb exercise={exercise} />
        <View className="flex-1">
          <Text className="text-base font-semibold text-foreground">{exercise.name}</Text>
          <View className="flex-row flex-wrap items-center gap-x-3">
            <Text className="text-sm text-muted-foreground">
              {current ? `${sets} · ${t("overviewCurrent")}` : sets}
            </Text>
            <DemoTag exercise={exercise} />
          </View>
          <AvailableAtText availability={availability} exerciseId={exercise.id} />
        </View>
      </Pressable>
      <IconButton
        icon={BookOpen}
        label={tGuide("open", { name: exercise.name })}
        onPress={onGuide}
      />
    </View>
  );
}
