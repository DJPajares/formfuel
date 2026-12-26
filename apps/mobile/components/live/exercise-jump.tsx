import { groupWorkoutSections } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import type { LiveExercise } from "../../lib/live-model";
import { useColors } from "../colors";
import { Popover } from "../popover";
import { SECTION_TEXT, SectionDot } from "./section-info";

/**
 * Where this exercise is in the workout ("Main · 3 of 8"), as a button that lists every exercise:
 * one more tap goes back to review one, or ahead to skip.
 */
export function ExerciseJump({
  exercises,
  focus,
  onJump,
}: {
  exercises: readonly LiveExercise[];
  focus: number;
  onJump: (index: number) => void;
}) {
  const t = useTranslations("Live");
  const tSection = useTranslations("WorkoutSections");
  const colors = useColors();
  const groups = groupWorkoutSections(exercises.map((exercise) => exercise.planned));
  const sectioned = groups.length > 1;
  const group = groups.filter(({ start }) => start <= focus).at(-1)!;
  const { tag } = exercises[focus]!;
  const place = sectioned
    ? { number: focus - group.start + 1, count: group.items.length }
    : { number: focus + 1, count: exercises.length };
  const section = tSection(group.section);
  const label = sectioned
    ? tag
      ? tSection("positionSuperset", { ...place, section, tag })
      : tSection("position", { ...place, section })
    : tag
      ? t("exerciseOfSuperset", { ...place, tag })
      : t("exerciseOf", place);
  return (
    <Popover
      width={320}
      renderButton={(show, open) => (
        <Press
          accessibilityRole="button"
          accessibilityLabel={`${label}${t("jumpOpen")}`}
          accessibilityState={{ expanded: open }}
          onPress={show}
          className="min-h-12 flex-row items-center gap-1 active:opacity-80"
        >
          <Text
            className={`shrink text-base ${
              sectioned
                ? `font-semibold ${SECTION_TEXT[group.section]}`
                : "font-medium text-muted-foreground"
            }`}
          >
            {label}
          </Text>
          <ChevronDown size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
        </Press>
      )}
    >
      {(close) => (
        <View className="gap-0.5 p-2">
          <Text
            accessibilityRole="header"
            className="px-3 pt-2 pb-1 text-sm font-medium text-muted-foreground"
          >
            {t("jumpTitle")}
          </Text>
          {groups.map(({ section: of, start, items }) => (
            <View key={start} className="gap-0.5">
              {sectioned && (
                <View className="flex-row items-center gap-2 px-3 pt-2 pb-1">
                  <SectionDot section={of} />
                  <Text
                    accessibilityRole="header"
                    className="text-sm font-semibold text-muted-foreground"
                  >
                    {tSection(of)}
                  </Text>
                </View>
              )}
              {exercises.slice(start, start + items.length).map((exercise) => (
                <Row
                  key={exercise.index}
                  exercise={exercise}
                  number={exercise.index - (sectioned ? start : 0) + 1}
                  current={exercise.index === focus}
                  onPress={() => {
                    close();
                    if (exercise.index !== focus) onJump(exercise.index);
                  }}
                />
              ))}
            </View>
          ))}
        </View>
      )}
    </Popover>
  );
}

function Row({
  exercise: { tag, name, doneCount, sets },
  number,
  current,
  onPress,
}: {
  exercise: LiveExercise;
  number: number;
  current: boolean;
  onPress: () => void;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  const complete = doneCount === sets.length;
  const mark = tag ?? String(number);
  const progress = t("overviewSetsProgress", { done: doneCount, total: sets.length });
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: current }}
      accessibilityLabel={[
        `${mark} ${name}`,
        ...(current ? [t("overviewCurrent")] : []),
        complete ? t("overviewDone") : progress,
      ].join(", ")}
      onPress={onPress}
      className={`min-h-12 flex-row items-center gap-3 rounded-2xl px-2.5 py-2 active:opacity-80 ${
        current ? "bg-surface-raised" : ""
      }`}
    >
      <Text
        className={`w-7 text-center text-sm font-semibold ${current ? "text-primary" : "text-muted-foreground"}`}
      >
        {mark}
      </Text>
      <View className="flex-1">
        <Text
          numberOfLines={2}
          className={`text-base font-semibold ${current ? "text-primary" : "text-foreground"}`}
        >
          {name}
        </Text>
        {current && <Text className="text-sm text-muted-foreground">{t("overviewCurrent")}</Text>}
      </View>
      {complete ? (
        <Check size={18} strokeWidth={2.75} color={colors.success} />
      ) : (
        <Text className="text-sm text-muted-foreground">{progress}</Text>
      )}
    </Press>
  );
}
