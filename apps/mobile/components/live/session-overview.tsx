import { type GymRecord, groupWorkoutSections, type PreviousSet } from "@formfuel/shared";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import type { Availability } from "../../lib/availability";
import type { LiveExercise } from "../../lib/live-model";
import { useBeside } from "../breakpoints";
import { Button } from "../button";
import { ExerciseGuide } from "../exercise-guide";
import { ExerciseRows, type RowExercise } from "../exercise-rows";
import { Fill } from "../motion";
import { BackRow } from "../page-title";
import { SUMMARY_CARD } from "../summary";
import { Text } from "../text";
import { minutesOf, SECTION_DOT } from "./section-info";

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
  title,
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
  /** The workout's name. */
  title: string;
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
  const { done } = setsOf(exercises);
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
            variant="secondary"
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
        <BackRow label={tGuide("back", { title: title })} onPress={() => step(null)} />
        {guide}
      </View>
    );
  }
  const list = (
    <View className="gap-3">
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
      <Text
        accessibilityRole="header"
        className="text-3xl leading-tight font-bold tracking-tight text-foreground"
      >
        {title}
      </Text>
      <WorkoutProgress exercises={exercises} />
      {beforeStart}
      {description && (
        <Text className="max-w-prose text-base text-muted-foreground md:text-sm">
          {description}
        </Text>
      )}
      {beside ? (
        <View className="flex-row gap-6">
          <View className="w-80 lg:w-96">{list}</View>
          <View className="flex-1 border-l border-border pl-6">{guide}</View>
        </View>
      ) : (
        list
      )}
    </View>
  );
}

const tabular = { fontVariant: ["tabular-nums" as const] };

const setsOf = (items: readonly LiveExercise[]) => ({
  done: items.reduce((sum, { doneCount }) => sum + doneCount, 0),
  total: items.reduce((sum, { sets }) => sum + sets.length, 0),
});

const smallUnit = (chunks: ReactNode) => (
  <Text className="text-base font-normal tracking-normal text-muted-foreground">{chunks}</Text>
);

/** How long the workout takes and how far along it is: one bar, split by section. */
function WorkoutProgress({ exercises }: { exercises: readonly LiveExercise[] }) {
  const t = useTranslations("Live");
  const planned = exercises.map((exercise) => exercise.planned);
  const groups = groupWorkoutSections(planned);
  return (
    <View accessible className={`gap-3.5 ${SUMMARY_CARD}`}>
      <View className="flex-row flex-wrap items-end justify-between gap-x-3">
        <Text
          style={tabular}
          className="text-4xl leading-10 font-bold tracking-tight text-card-foreground"
        >
          {t.rich("overviewMinutes", {
            minutes: minutesOf(planned),
            unit: smallUnit,
          })}
        </Text>
        <Text style={tabular} className="shrink text-base leading-8 text-muted-foreground">
          {t("progress", setsOf(exercises))}
        </Text>
      </View>
      <View className="flex-row gap-1">
        {groups.map(({ section, start, items }) => {
          const { done, total } = setsOf(exercises.slice(start, start + items.length));
          return (
            <View
              key={start}
              className="h-2.5 overflow-hidden rounded-full bg-surface-raised"
              style={{ flexGrow: minutesOf(items), flexBasis: 0 }}
            >
              <Fill
                share={done / Math.max(1, total)}
                className={groups.length > 1 ? SECTION_DOT[section] : "bg-primary"}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}
