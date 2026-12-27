import { groupWorkoutSections, type WorkoutDayRecord, type WorkoutSection } from "@formfuel/shared";
import { router } from "expo-router";
import BookOpen from "lucide-react-native/icons/book-open";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Play from "lucide-react-native/icons/play";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { useAvailability } from "../lib/availability";
import { workoutPath } from "../lib/dates";
import { useWorkoutDay } from "../lib/workout-days";
import { useBeside } from "./breakpoints";
import { Button } from "./button";
import { useColors } from "./colors";
import { ExerciseGuide } from "./exercise-guide";
import { ExerciseRows } from "./exercise-rows";
import { FieldError } from "./field";
import { Sheet, SheetBody } from "./sheet";
import { Text } from "./text";

export type PreviewedWorkout = {
  /** Null once its plan day was deleted: there are no exercises to show. */
  dayId: string | null;
  title: string;
  /** Over the title: how long it takes, or its date. */
  meta: string;
  /** From a calendar date, the workout that training it marks done (PRD §8.3). */
  scheduledId?: string | null;
};

/**
 * A workout's exercises before starting it, from the copy saved on the phone when there is one. An
 * exercise opens in a guide: in place of the list on a phone, and beside it from tablets up.
 */
export function WorkoutPreview({
  workout: { dayId, title, meta, scheduledId },
  start,
  gone,
  move = false,
  onClose,
}: {
  workout: PreviewedWorkout;
  /** Null when it can't be started, such as one that is done. */
  start: { label: string; accessibilityLabel?: string } | null;
  /** What to say without a `dayId`, when it wasn't just removed. */
  gone?: string;
  /** For one that can go to another day: opens `days`, which then take the place of the list. */
  move?: false | { onOpen: () => void; onBack: () => void; days: ReactNode };
  onClose: () => void;
}) {
  const t = useTranslations("PlanPage");
  const tGuide = useTranslations("WorkoutGuide");
  const beside = useBeside();
  /** The exercise open in the guide. */
  const [guide, setGuide] = useState<number | null>(null);
  const days = move && move.days;
  const reading = guide !== null && !beside && !days;
  return (
    <Sheet
      side={dayId !== null}
      tall={reading}
      kicker={meta}
      title={title}
      back={
        reading
          ? { label: tGuide("back", { title }), onPress: () => setGuide(null) }
          : days && move
            ? { label: t("backFromMove", { title }), onPress: move.onBack }
            : null
      }
      closeLabel={t("previewClose")}
      onClose={onClose}
    >
      {dayId === null ? (
        <SheetBody>
          <Text className="py-2 text-base text-muted-foreground">
            {gone ?? t("previewRemoved")}
          </Text>
        </SheetBody>
      ) : days ? (
        days
      ) : (
        <Day key={dayId} dayId={dayId} guide={guide} onGuide={setGuide} />
      )}
      {/* On a phone the guide has its own Previous and Next at the bottom. */}
      {start && dayId !== null && !reading && !days && (
        <View className="flex-row gap-3">
          {move && (
            <Button
              fit
              variant="card"
              icon={CalendarDays}
              label={t("move")}
              onPress={move.onOpen}
            />
          )}
          <Button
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

type Guided = { guide: number | null; onGuide: (index: number | null) => void };

function Day({ dayId, ...guided }: { dayId: string } & Guided) {
  const t = useTranslations("PlanPage");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { account } = useAccount();
  const [answer, retry] = useWorkoutDay(account.id, dayId);
  if (answer.kind === "ready" && answer.day.exercises.length > 0) {
    return <Exercises day={answer.day} {...guided} />;
  }
  return (
    <SheetBody>
      {answer.kind === "loading" ? (
        <ActivityIndicator
          accessibilityLabel={tStates("loading")}
          className="py-8"
          color={colors.primary}
        />
      ) : answer.kind === "failed" ? (
        <>
          <FieldError>{t("previewFailed")}</FieldError>
          <View className="flex-row">
            <Button variant="outline" label={tStates("retry")} onPress={retry} />
          </View>
        </>
      ) : (
        <>
          {answer.kind === "ready" && answer.day.description && (
            <Text className="text-base text-muted-foreground">{answer.day.description}</Text>
          )}
          <Text className="py-2 text-base text-muted-foreground">
            {t(answer.kind === "ready" ? "previewEmpty" : "previewRemoved")}
          </Text>
        </>
      )}
    </SheetBody>
  );
}

/** The warm-up and cool-down start folded, so the main work leads. */
const FOLDED: readonly WorkoutSection[] = ["warmup", "cooldown"];

function Exercises({
  day: { exercises, previousSets, description },
  guide,
  onGuide,
}: { day: WorkoutDayRecord } & Guided) {
  const t = useTranslations("WorkoutGuide");
  const colors = useColors();
  const beside = useBeside();
  const availability = useAvailability();
  const [folded, setFolded] = useState(FOLDED);
  const isNew = exercises.map(
    ({ exerciseId }) => !previousSets.some((set) => set.exerciseId === exerciseId),
  );
  const newCount = isNew.filter(Boolean).length;
  const lead = `${t("newCount", { count: newCount })} `;
  const groups = groupWorkoutSections(exercises);
  // Beside the list the guide starts on the first exercise shown, not on a folded one.
  const first =
    groups.length > 1 ? (groups.find(({ section }) => !folded.includes(section))?.start ?? 0) : 0;
  const shown = guide ?? first;
  /** Its section opens too, so its row is there to come back to. */
  const open = (index: number) => {
    const section = groups.filter(({ start }) => start <= index).at(-1)?.section;
    setFolded((all) => all.filter((one) => one !== section));
    onGuide(index);
  };

  const list = (
    <>
      {description && (
        <Text className="text-base text-muted-foreground md:text-sm">{description}</Text>
      )}
      <View className="gap-3 py-1.5">
        <View className="flex-row gap-2.5 px-3.5">
          <BookOpen size={20} color={colors.primary} style={{ flexShrink: 0 }} />
          <Text className="flex-1 text-base text-muted-foreground md:text-sm">
            {newCount > 0 && <Text className="font-semibold text-foreground">{lead}</Text>}
            {t(newCount > 0 ? "newHint" : "learnHint")}
          </Text>
        </View>
        {!beside && (
          <View className="flex-row">
            <Button
              variant="soft"
              iconAfter={ChevronRight}
              label={t("learn")}
              onPress={() => open(0)}
            />
          </View>
        )}
      </View>
      <ExerciseRows
        exercises={exercises}
        isNew={isNew}
        availability={availability}
        shown={shown}
        folded={folded}
        onFold={(section) =>
          setFolded((all) =>
            all.includes(section) ? all.filter((one) => one !== section) : [...all, section],
          )
        }
        onOpen={open}
      />
    </>
  );
  // Starts at the top for each exercise.
  const page = (
    <SheetBody key={`guide${shown}`} fill>
      <ExerciseGuide
        exercises={exercises}
        index={shown}
        previousSets={previousSets}
        isNew={isNew[shown]!}
        availability={availability}
        onIndex={open}
        onDone={() => onGuide(null)}
      />
    </SheetBody>
  );
  if (!beside) return guide === null ? <SheetBody key="list">{list}</SheetBody> : page;
  return (
    <View className="flex-1 flex-row gap-6">
      <View className="w-72 lg:w-80">
        <SheetBody fill>{list}</SheetBody>
      </View>
      <View className="flex-1 border-l border-border pl-6">{page}</View>
    </View>
  );
}
