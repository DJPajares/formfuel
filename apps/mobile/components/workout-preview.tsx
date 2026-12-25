import {
  estimateDaySeconds,
  groupWorkoutSections,
  setsInShort,
  supersetRangeOf,
  supersetSlotsOf,
  type WorkoutDayRecord,
  type WorkoutSection,
} from "@formfuel/shared";
import { router } from "expo-router";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import BookOpen from "lucide-react-native/icons/book-open";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Play from "lucide-react-native/icons/play";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { Press } from "./press";
import { useAccount } from "../lib/account";
import { type Availability, useAvailability } from "../lib/availability";
import { workoutPath } from "../lib/dates";
import { useWorkoutDay } from "../lib/workout-days";
import { AvailableAtText } from "./available-at";
import { Button } from "./button";
import { useColors } from "./colors";
import { DemoTag } from "./exercise-demo";
import { ExerciseGuide } from "./exercise-guide";
import { FieldError } from "./field";
import { clock } from "./live/words";
import { MuscleFigure } from "./muscle-figure";
import { Sheet, SheetBody } from "./sheet";

export type PreviewedWorkout = {
  /** Null once its plan day was deleted: there are no exercises to show. */
  dayId: string | null;
  title: string;
  /** Under the title: how long it takes, or its date. */
  meta: string;
  /** From a calendar date, the workout that training it marks done (PRD §8.3). */
  scheduledId?: string | null;
};

/** A workout's exercises before starting it, from the copy saved on the phone when there is one. */
export function WorkoutPreview({
  workout: { dayId, title, meta, scheduledId },
  start,
  gone,
  onClose,
}: {
  workout: PreviewedWorkout;
  /** Null when it can't be started, such as one that is done. */
  start: { label: string; accessibilityLabel?: string } | null;
  /** What to say without a `dayId`, when it wasn't just removed. */
  gone?: string;
  onClose: () => void;
}) {
  const t = useTranslations("PlanPage");
  return (
    <Sheet title={title} description={meta} closeLabel={t("previewClose")} onClose={onClose}>
      <SheetBody>
        {dayId === null ? (
          <Text className="py-2 text-base text-muted-foreground">
            {gone ?? t("previewRemoved")}
          </Text>
        ) : (
          <Day key={dayId} dayId={dayId} />
        )}
      </SheetBody>
      {start && dayId !== null && (
        <View className="flex-row">
          <Button
            large
            icon={Play}
            label={start.label}
            accessibilityLabel={start.accessibilityLabel}
            onPress={() => {
              onClose();
              router.navigate(workoutPath(dayId, scheduledId));
            }}
          />
        </View>
      )}
    </Sheet>
  );
}

function Day({ dayId }: { dayId: string }) {
  const t = useTranslations("PlanPage");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { account } = useAccount();
  const [answer, retry] = useWorkoutDay(account.id, dayId);
  if (answer.kind === "loading") {
    return (
      <ActivityIndicator
        accessibilityLabel={tStates("loading")}
        className="py-8"
        color={colors.primary}
      />
    );
  }
  if (answer.kind === "missing") {
    return <Text className="py-2 text-base text-muted-foreground">{t("previewRemoved")}</Text>;
  }
  if (answer.kind === "failed") {
    return (
      <>
        <FieldError>{t("previewFailed")}</FieldError>
        <View className="flex-row">
          <Button variant="outline" label={tStates("retry")} onPress={retry} />
        </View>
      </>
    );
  }
  const { day } = answer;
  return (
    <>
      {day.description && (
        <Text className="text-base text-muted-foreground">{day.description}</Text>
      )}
      {day.exercises.length === 0 ? (
        <Text className="py-2 text-base text-muted-foreground">{t("previewEmpty")}</Text>
      ) : (
        <Exercises day={day} />
      )}
    </>
  );
}

/** The warm-up and cool-down start folded, so the main work leads. */
const FOLDED: readonly WorkoutSection[] = ["warmup", "cooldown"];

function Exercises({ day: { exercises, previousSets } }: { day: WorkoutDayRecord }) {
  const t = useTranslations("PlanPage");
  const tLive = useTranslations("Live");
  const tGuide = useTranslations("WorkoutGuide");
  const availability = useAvailability();
  const colors = useColors();
  const [folded, setFolded] = useState(FOLDED);
  /** The exercise open in the guide. */
  const [guide, setGuide] = useState<number | null>(null);
  const isNew = exercises.map(
    (exercise) => !previousSets.some((set) => set.exerciseId === exercise.exerciseId),
  );
  const newCount = isNew.filter(Boolean).length;
  const slots = supersetSlotsOf(exercises);
  const groups = groupWorkoutSections(exercises);
  const sections = groups.map(({ section, start, items }) => {
    const open = groups.length === 1 || !folded.includes(section);
    return (
      <View key={start} className="gap-2">
        {groups.length > 1 && (
          <SectionToggle
            section={section}
            open={open}
            count={items.length}
            minutes={Math.max(1, Math.round(estimateDaySeconds(items) / 60))}
            onPress={() =>
              setFolded(open ? [...folded, section] : folded.filter((one) => one !== section))
            }
          />
        )}
        {open &&
          items.map((exercise, offset) => {
            const index = start + offset;
            const range = supersetRangeOf(exercises, index);
            const slot = range && slots[index];
            const sets = setsInShort(exercise.sets);
            const rest =
              exercise.restSeconds > 0 &&
              t(exercise.activeRest ? "restShortActive" : "restShort", {
                time: clock(exercise.restSeconds),
              });
            const row = (
              <Row
                exercise={exercise}
                title={
                  slot
                    ? tLive("taggedSet", { tag: slot.tag, set: exercise.name })
                    : t("exerciseRow", { index: offset + 1, name: exercise.name })
                }
                // In a superset the rest comes after the round.
                detail={[sets && t("setsShort", sets), !slot && rest].filter(Boolean).join(" · ")}
                isNew={isNew[index]!}
                availability={availability}
                onPress={() => setGuide(index)}
              />
            );
            if (!slot) return <View key={exercise.position}>{row}</View>;
            const { restSeconds, activeRest } = exercises[range.end]!;
            return (
              <View key={exercise.position} className="gap-2 border-l-4 border-primary pl-3">
                {slot.first && (
                  <View>
                    <Text className="text-base font-bold text-primary">
                      {tLive("supersetTitle", { letter: slot.letter })}
                    </Text>
                    <Text className="text-sm text-muted-foreground">
                      {restSeconds > 0
                        ? tLive(activeRest ? "supersetHintRestActive" : "supersetHintRest", {
                            time: clock(restSeconds),
                          })
                        : tLive("supersetHintNoRest")}
                    </Text>
                  </View>
                )}
                {row}
              </View>
            );
          })}
      </View>
    );
  });
  return (
    <>
      <View className="flex-row gap-3 rounded-2xl bg-secondary p-4">
        <BookOpen size={20} color={colors.primary} />
        <View className="flex-1 gap-0.5">
          {newCount > 0 && (
            <Text className="text-base font-semibold text-secondary-foreground">
              {tGuide("newCount", { count: newCount })}
            </Text>
          )}
          <Text className="text-sm text-secondary-foreground">
            {tGuide(newCount > 0 ? "newHint" : "learnHint")}
          </Text>
        </View>
      </View>
      <View className="flex-row">
        <Button variant="outline" label={tGuide("learn")} onPress={() => setGuide(0)} />
      </View>
      {sections}
      {guide !== null && (
        <ExerciseGuide
          exercises={exercises}
          index={guide}
          previousSets={previousSets}
          availability={availability}
          onIndex={setGuide}
          onClose={() => setGuide(null)}
        />
      )}
    </>
  );
}

function SectionToggle({
  section,
  open,
  count,
  minutes,
  onPress,
}: {
  section: WorkoutSection;
  open: boolean;
  count: number;
  minutes: number;
  onPress: () => void;
}) {
  const t = useTranslations("WorkoutSections");
  const tEditor = useTranslations("Editor");
  const colors = useColors();
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 active:opacity-80"
    >
      <View className="flex-1">
        <Text className="text-base font-semibold text-foreground">{t(section)}</Text>
        <Text className="text-sm text-muted-foreground">
          {tEditor("sectionMeta", { count, minutes })}
        </Text>
      </View>
      <Icon size={20} color={colors["muted-foreground"]} />
    </Press>
  );
}

function Row({
  exercise,
  title,
  detail,
  isNew,
  availability,
  onPress,
}: {
  exercise: WorkoutDayRecord["exercises"][number];
  title: string;
  detail: string;
  isNew: boolean;
  availability: Availability | undefined;
  onPress: () => void;
}) {
  const t = useTranslations("PlanPage");
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-20 flex-row items-center gap-3 rounded-xl border border-border p-2.5 active:opacity-80"
    >
      <View className="h-15 w-20 overflow-hidden rounded-xl bg-background">
        <MuscleFigure primary={exercise.primaryMuscles} secondary={exercise.secondaryMuscles} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground">{title}</Text>
        <Text className="text-sm text-muted-foreground">{detail}</Text>
        <View className="flex-row flex-wrap items-center gap-x-3">
          {isNew && <Text className="text-sm font-semibold text-primary">{t("newToYou")}</Text>}
          <DemoTag exercise={exercise} />
        </View>
        <AvailableAtText availability={availability} exerciseId={exercise.exerciseId} />
      </View>
      <ChevronRight size={20} color={colors["muted-foreground"]} />
    </Press>
  );
}
