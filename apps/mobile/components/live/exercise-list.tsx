import {
  estimateDaySeconds,
  groupWorkoutSections,
  sectionDurations,
  workoutSectionsOf,
} from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import BookOpen from "lucide-react-native/icons/book-open";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import type { Availability } from "../../lib/availability";
import type { LiveExercise } from "../../lib/live-model";
import { AvailableAtText } from "../available-at";
import { IconButton } from "../button";
import { useColors } from "../colors";
import { DemoTag } from "../exercise-demo";
import { MuscleThumb } from "../muscle-figure";
import { SectionDot } from "./section-info";

/** About how long these exercises take. */
export const minutesOf = (planned: readonly LiveExercise["planned"][]) =>
  Math.max(1, Math.round(estimateDaySeconds(planned) / 60));

/** The workout at a glance, by section: its sets on a tap, and how to do each exercise. */
export function ExerciseList({
  description,
  exercises,
  focus,
  availability,
  onOpen,
  onGuide,
}: {
  /** What the coach says about the workout. */
  description: string | null;
  exercises: readonly LiveExercise[];
  /** The exercise being done, or null before the start. */
  focus: number | null;
  availability: Availability | undefined;
  onOpen: (index: number) => void;
  onGuide: (index: number) => void;
}) {
  const t = useTranslations("Live");
  const tSection = useTranslations("WorkoutSections");
  const planned = exercises.map((exercise) => exercise.planned);
  const groups = groupWorkoutSections(planned);
  return (
    <View className="gap-5">
      <View className="gap-2">
        <Text className="text-base font-semibold text-foreground">
          {t("overviewMeta", {
            done: exercises.reduce((sum, exercise) => sum + exercise.doneCount, 0),
            total: exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0),
            minutes: minutesOf(planned),
          })}
        </Text>
        {description && <Text className="text-base text-muted-foreground">{description}</Text>}
      </View>
      {groups.length > 1 && <Breakdown exercises={exercises} />}
      {groups.map(({ section, start, items }) => (
        <View key={start} className="gap-2">
          {groups.length > 1 && (
            <View className="flex-row items-center gap-2">
              <SectionDot section={section} />
              <Text
                accessibilityRole="header"
                className="flex-1 text-base font-bold text-foreground"
              >
                {tSection(section)}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {tSection("meta", { count: items.length, minutes: minutesOf(items) })}
              </Text>
            </View>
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

/** About how long each section takes, and how far along it is. */
function Breakdown({ exercises }: { exercises: readonly LiveExercise[] }) {
  const t = useTranslations("Live");
  const tSection = useTranslations("WorkoutSections");
  const colors = useColors();
  const planned = exercises.map((exercise) => exercise.planned);
  const sections = workoutSectionsOf(planned);
  return (
    <View accessibilityLabel={t("overviewBreakdown")} className="gap-2 sm:flex-row">
      {sectionDurations(planned).map(({ section, exerciseCount: total, minutes }) => {
        const done = exercises.filter(
          (exercise, i) => sections[i] === section && exercise.doneCount === exercise.sets.length,
        ).length;
        const time = t("overviewSectionMinutes", { minutes });
        return (
          <View
            key={section}
            accessible
            accessibilityLabel={[
              tSection(section),
              time,
              t("overviewSectionProgressSr", { done, total }),
            ].join(", ")}
            className="flex-row items-center gap-2 rounded-xl border border-border bg-surface-raised px-3 py-2.5 sm:flex-1"
          >
            <SectionDot section={section} />
            <Text className="flex-1 text-sm font-semibold text-foreground">
              {tSection(section)}
            </Text>
            <Text className="text-sm font-bold text-foreground">{time}</Text>
            {done === total && <Check size={14} strokeWidth={2.75} color={colors.success} />}
            <Text
              className={`text-sm font-medium ${done === total ? "text-success" : "text-muted-foreground"}`}
            >
              {t("overviewSectionProgress", { done, total })}
            </Text>
          </View>
        );
      })}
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
      <Press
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
      </Press>
      <IconButton
        icon={BookOpen}
        label={tGuide("open", { name: exercise.name })}
        onPress={onGuide}
      />
    </View>
  );
}
