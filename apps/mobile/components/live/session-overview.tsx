import {
  type GymRecord,
  type PreviousSet,
  sectionDurations,
  workoutSectionsOf,
} from "@formfuel/shared";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Check from "lucide-react-native/icons/check";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import type { Availability } from "../../lib/availability";
import type { LiveExercise } from "../../lib/live-model";
import { useBeside } from "../breakpoints";
import { Button } from "../button";
import { useColors } from "../colors";
import { ExerciseGuide } from "../exercise-guide";
import { ExerciseRows, type RowExercise } from "../exercise-rows";
import { BackRow } from "../page-title";
import { Text } from "../text";
import { minutesOf, SectionDot } from "./section-info";

/** What is done today, with the exercises swapped in. */
const asDone = ({ planned, ...now }: LiveExercise): RowExercise => ({
  ...planned,
  exerciseId: now.id,
  name: now.name,
  primaryMuscles: [...now.primaryMuscles],
  secondaryMuscles: [...now.secondaryMuscles],
  cues: [...now.cues],
  videoUrl: now.videoUrl,
  animationClip: now.animationClip,
});

/**
 * The workout at a glance, by section, and how to do each exercise: in place of the list on a phone,
 * and beside it from tablets up.
 */
export function SessionOverview({
  description,
  exercises,
  previousSets,
  started,
  focus,
  selected,
  availability,
  gym,
  beforeStart,
  onSelect,
  onTop,
  onGo,
}: {
  /** What the coach says about the workout. */
  description: string | null;
  exercises: readonly LiveExercise[];
  previousSets: readonly PreviousSet[];
  started: boolean;
  focus: number;
  /** The exercise open in the guide, or null for the list alone on a phone. */
  selected: number | null;
  availability: Availability | undefined;
  /** The gym the client trains at now, if known. */
  gym: GymRecord | null;
  /** The optional questions, under the title. */
  beforeStart: ReactNode;
  onSelect: (index: number | null) => void;
  /** Scrolls up to where the guide starts. */
  onTop: () => void;
  /** To an exercise's sets. */
  onGo: (index: number) => void;
}) {
  const t = useTranslations("Live");
  const tGuide = useTranslations("WorkoutGuide");
  const beside = useBeside();
  const rows = exercises.map(asDone);
  const isNew = rows.map(
    ({ exerciseId }) => !previousSets.some((set) => set.exerciseId === exerciseId),
  );
  const done = exercises.reduce((sum, { doneCount }) => sum + doneCount, 0);
  const shown = selected ?? focus;
  const step = (index: number | null) => {
    onSelect(index);
    onTop();
  };
  const guide = (
    <ExerciseGuide
      live
      exercises={rows}
      index={shown}
      previousSets={previousSets}
      isNew={isNew[shown]!}
      availability={availability}
      onIndex={step}
      onDone={() => step(null)}
      action={
        beside && (
          <Button
            round
            variant="soft"
            iconAfter={shown === focus && done > 0 ? undefined : ArrowRight}
            label={t(shown === focus && done > 0 ? "overviewBackToSets" : "overviewGoToExercise")}
            onPress={() => onGo(shown)}
          />
        )
      }
    />
  );
  if (!beside && selected !== null) {
    return (
      <View className="gap-4">
        <BackRow label={tGuide("back", { title: t("overviewTitle") })} onPress={() => step(null)} />
        {guide}
      </View>
    );
  }
  const list = (
    <View className="gap-3">
      <Text className="text-sm text-muted-foreground">{t("overviewHint")}</Text>
      <ExerciseRows
        exercises={rows}
        isNew={isNew}
        availability={availability}
        gym={gym}
        shown={shown}
        doneCounts={exercises.map(({ doneCount }) => doneCount)}
        focus={started ? focus : null}
        onOpen={(index) => (beside ? onSelect(index) : step(index))}
      />
    </View>
  );
  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text className="text-sm font-semibold tracking-wider text-primary uppercase">
          {t("overviewMeta", {
            done,
            total: exercises.reduce((sum, { sets }) => sum + sets.length, 0),
            minutes: minutesOf(exercises.map(({ planned }) => planned)),
          })}
        </Text>
        <Text accessibilityRole="header" className="text-xl font-bold text-foreground md:text-2xl">
          {t("overviewTitle")}
        </Text>
      </View>
      {beforeStart}
      {description && (
        <Text className="text-base text-muted-foreground md:text-sm">{description}</Text>
      )}
      <Breakdown exercises={exercises} />
      {beside ? (
        <View className="flex-row gap-6">
          <View className="w-72 lg:w-96">{list}</View>
          <View className="flex-1 border-l border-border pl-6">{guide}</View>
        </View>
      ) : (
        list
      )}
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
            className="flex-row items-center justify-between gap-2 rounded-xl border border-border bg-surface-raised px-3 py-2.5 sm:flex-share sm:flex-col sm:items-stretch sm:gap-1"
          >
            <View className="shrink flex-row items-center gap-2">
              <SectionDot section={section} />
              <Text numberOfLines={1} className="shrink text-sm font-semibold text-foreground">
                {tSection(section)}
              </Text>
            </View>
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-sm font-bold text-foreground">{time}</Text>
              <View className="flex-row items-center gap-1">
                {done === total && <Check size={14} strokeWidth={2.75} color={colors.success} />}
                <Text
                  className={`text-sm font-medium ${done === total ? "text-success" : "text-muted-foreground"}`}
                >
                  {t("overviewSectionProgress", { done, total })}
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}
