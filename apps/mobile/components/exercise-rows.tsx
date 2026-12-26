import {
  type GymRecord,
  groupWorkoutSections,
  setsInShort,
  statusAt,
  supersetRangeOf,
  supersetSlotsOf,
  type WorkoutDayRecord,
  type WorkoutSection,
} from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import MapPin from "lucide-react-native/icons/map-pin";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import type { Availability } from "../lib/availability";
import { AvailableAtText } from "./available-at";
import { useBeside } from "./breakpoints";
import { useColors } from "./colors";
import { DemoTag } from "./exercise-demo";
import { SectionHeading } from "./live/section-info";
import { clock } from "./live/words";
import { MuscleFigure } from "./muscle-figure";
import { Press } from "./press";
import { Text } from "./text";

export type RowExercise = WorkoutDayRecord["exercises"][number];

/**
 * A workout's exercises, before it and during it: by section, each superset in a block of its own.
 * A tap opens one in the guide, which is beside the list from tablets up.
 */
export function ExerciseRows({
  exercises,
  isNew,
  availability,
  gym,
  shown,
  doneCounts,
  focus = null,
  folded = [],
  onFold,
  onOpen,
}: {
  exercises: readonly RowExercise[];
  /** Which ones the client has never logged, in the same order. */
  isNew: readonly boolean[];
  availability: Availability | undefined;
  /**
   * In a workout: the gym the client trains at, or null when that isn't known. Rows then only say
   * what isn't there. Without it they say where each exercise can be done.
   */
  gym?: GymRecord | null;
  /** The one in the guide. */
  shown: number;
  /** Sets done of each, once the workout is open. */
  doneCounts?: readonly number[];
  /** The one being done, or null before the start. */
  focus?: number | null;
  folded?: readonly WorkoutSection[];
  onFold?: (section: WorkoutSection) => void;
  onOpen: (index: number) => void;
}) {
  const tLive = useTranslations("Live");
  const slots = supersetSlotsOf(exercises);
  const groups = groupWorkoutSections(exercises);
  const tagOf = (index: number) =>
    supersetRangeOf(exercises, index) ? (slots[index]?.tag ?? null) : null;

  const rows = (start: number, count: number) => {
    const row = (index: number) => (
      <Row
        key={exercises[index]!.position}
        exercise={exercises[index]!}
        number={index - start + 1}
        tag={tagOf(index)}
        isNew={isNew[index] ?? false}
        doneCount={doneCounts?.[index] ?? 0}
        current={index === focus}
        shown={index === shown}
        availability={availability}
        gym={gym}
        onPress={() => onOpen(index)}
      />
    );
    const blocks: ReactNode[] = [];
    for (let index = start; index < start + count; index++) {
      const range = supersetRangeOf(exercises, index);
      if (!range) {
        blocks.push(row(index));
        continue;
      }
      const members: ReactNode[] = [];
      const from = index;
      const last = Math.min(range.end, start + count - 1);
      for (; index <= last; index++) members.push(row(index));
      index = last;
      const { restSeconds, activeRest } = exercises[range.end]!;
      blocks.push(
        <View
          key={`superset${from}`}
          className="gap-2 rounded-2xl border border-dashed border-primary/40 p-2"
        >
          <View className="px-1 pt-0.5">
            <Text className="text-sm font-bold text-foreground">
              {tLive("supersetTitle", { letter: slots[from]?.letter ?? "" })}
            </Text>
            <Text className="text-sm text-muted-foreground">
              {restSeconds > 0
                ? tLive(activeRest ? "supersetHintRestActive" : "supersetHintRest", {
                    time: clock(restSeconds),
                  })
                : tLive("supersetHintNoRest")}
            </Text>
          </View>
          {members}
        </View>,
      );
    }
    return blocks;
  };

  const gap = gym === undefined ? "gap-2.5" : "gap-2";
  if (groups.length === 1) return <View className={gap}>{rows(0, exercises.length)}</View>;
  return groups.map(({ section, start, items }) => {
    const open = !folded.includes(section);
    return (
      <View key={start} className="gap-2">
        <SectionHeading
          section={section}
          items={items}
          open={open}
          names={items
            .map(({ name }, offset) => {
              const tag = tagOf(start + offset);
              return tag ? tLive("taggedSet", { tag, set: name }) : name;
            })
            .join(", ")}
          onToggle={onFold && (() => onFold(section))}
        />
        {open && <View className={gap}>{rows(start, items.length)}</View>}
      </View>
    );
  });
}

function Row({
  exercise,
  number,
  tag,
  isNew,
  doneCount,
  current,
  shown,
  availability,
  gym,
  onPress,
}: {
  exercise: RowExercise;
  number: number;
  /** Its place in a superset, such as A1. */
  tag: string | null;
  isNew: boolean;
  doneCount: number;
  current: boolean;
  shown: boolean;
  availability: Availability | undefined;
  gym: GymRecord | null | undefined;
  onPress: () => void;
}) {
  const t = useTranslations("PlanPage");
  const tLive = useTranslations("Live");
  const tAvailable = useTranslations("AvailableAt");
  const colors = useColors();
  const beside = useBeside();
  const total = exercise.sets.length;
  const complete = total > 0 && doneCount >= total;
  const sets = setsInShort(exercise.sets);
  // In a superset the rest comes after the round.
  const rest =
    exercise.restSeconds > 0 &&
    !tag &&
    t(exercise.activeRest ? "restShortActive" : "restShort", { time: clock(exercise.restSeconds) });
  const amount =
    doneCount > 0
      ? tLive("overviewSetsProgress", { done: doneCount, total })
      : sets && t("setsShort", sets);
  /** In a workout it is a plain row on the page. */
  const live = gym !== undefined;
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: beside && shown }}
      onPress={onPress}
      className={`min-h-14 flex-row items-center gap-3 active:opacity-80 ${
        live
          ? `rounded-[22px] p-2 ${beside && shown ? "bg-surface-raised" : current ? "bg-surface" : ""}`
          : `rounded-xl border p-2.5 ${beside && shown ? "border-primary bg-surface-raised" : "border-border bg-surface"}`
      }`}
    >
      <View
        className={`h-14 w-18 overflow-hidden bg-background ${live ? "rounded-2xl" : "rounded-lg md:h-12 md:w-16"}`}
      >
        <MuscleFigure primary={exercise.primaryMuscles} secondary={exercise.secondaryMuscles} />
      </View>
      <View className="flex-1 gap-0.5">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          {tag && <SupersetTag tag={tag} />}
          <Text
            className={`shrink text-base font-semibold text-foreground${live ? "" : " md:text-sm"}`}
          >
            {t("exerciseRow", { index: number, name: exercise.name })}
          </Text>
          {current && (
            <Text className="text-sm font-semibold text-primary">{tLive("overviewCurrent")}</Text>
          )}
          {isNew && !current && !complete && <NewBadge />}
        </View>
        <View className="flex-row flex-wrap items-center gap-x-2.5">
          {amount && <Text className="text-sm text-muted-foreground">{amount}</Text>}
          {rest && <Text className="text-sm text-muted-foreground">{rest}</Text>}
          <DemoTag exercise={exercise} />
        </View>
        {gym === undefined ? (
          <AvailableAtText availability={availability} exerciseId={exercise.exerciseId} />
        ) : (
          gym &&
          statusAt(availability?.of(exercise.exerciseId), gym.id) === "no" && (
            <View className="flex-row items-center gap-1.5">
              <MapPin size={16} color={colors.warning} style={{ flexShrink: 0 }} />
              <Text className="shrink text-sm font-semibold text-warning">
                {tAvailable("notHere", { gym: gym.name })}
              </Text>
            </View>
          )
        )}
      </View>
      {complete ? (
        <View accessible accessibilityLabel={tLive("overviewDone")} className="mr-1 shrink-0">
          <Check size={20} strokeWidth={2.75} color={colors.success} />
        </View>
      ) : (
        !beside && (
          <ChevronRight size={20} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
        )
      )}
    </Press>
  );
}

function SupersetTag({ tag }: { tag: string }) {
  return (
    <View className="rounded-full bg-primary/15 px-2">
      <Text className="text-sm font-bold text-primary">{tag}</Text>
    </View>
  );
}

/** Marks an exercise the client has never logged. */
export function NewBadge() {
  const t = useTranslations("WorkoutGuide");
  return (
    <View className="rounded-full bg-primary px-2">
      <Text className="text-sm font-semibold text-primary-foreground">{t("newBadge")}</Text>
    </View>
  );
}
