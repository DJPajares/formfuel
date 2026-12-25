import { groupWorkoutSections } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import type { LiveExercise } from "../../lib/live-model";
import { useColors } from "../colors";
import { MuscleThumb } from "../muscle-figure";

/** The workout at a glance, by section. A tap opens an exercise's sets. */
export function ExerciseList({
  exercises,
  focus,
  onOpen,
}: {
  exercises: readonly LiveExercise[];
  /** The exercise being done, or null before the start. */
  focus: number | null;
  onOpen: (index: number) => void;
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
              onPress={() => onOpen(exercise.index)}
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
  onPress,
}: {
  exercise: LiveExercise;
  current: boolean;
  onPress: () => void;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  const total = exercise.sets.length;
  const done = exercise.doneCount === total;
  const sets = t("overviewSetsProgress", { done: exercise.doneCount, total });
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={`min-h-16 flex-row items-center gap-3 rounded-2xl border px-4 py-3 active:opacity-80 ${
        current ? "border-primary/60 bg-primary/10" : "border-border bg-surface"
      }`}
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
        <Text className="text-sm text-muted-foreground">
          {current ? `${sets} · ${t("overviewCurrent")}` : sets}
        </Text>
      </View>
      <ChevronRight size={20} color={colors["muted-foreground"]} />
    </Pressable>
  );
}
