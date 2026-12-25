import {
  formatDuration,
  formatRepRange,
  type LoadUnit,
  type PersonalRecord,
  setsByExercise,
} from "@formfuel/shared";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import Trophy from "lucide-react-native/icons/trophy";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "../press";
import { calendarDate } from "../../lib/dates";
import { type PastWorkout, useHistory } from "../../lib/progress";
import { Button } from "../button";
import { useColors } from "../colors";
import { FieldError } from "../field";
import { useWords } from "../live/words";
import { Section } from "../section";

type LoggedSet = PastWorkout["sets"][number];

/** The finished workouts, newest first (PRD §13). */
export function History({
  history,
  unit,
}: {
  history: ReturnType<typeof useHistory>;
  unit: LoadUnit;
}) {
  const t = useTranslations("ClientSessions");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { workouts, older } = history;
  if (!workouts) {
    return history.failed ? (
      <Section title={t("loadFailedTitle")} body={t("loadFailedBody")}>
        <View className="flex-row">
          <Button label={tStates("retry")} onPress={() => void history.refresh()} />
        </View>
      </Section>
    ) : (
      <ActivityIndicator
        accessibilityLabel={tStates("loading")}
        className="py-8"
        color={colors.primary}
      />
    );
  }
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
        {t("heading")}
      </Text>
      {workouts.length === 0 && (
        <Text className="text-base text-muted-foreground">{t("emptySelf")}</Text>
      )}
      {workouts.map((workout) => (
        <WorkoutCard key={workout.id} workout={workout} unit={unit} />
      ))}
      {older === "failed" && <FieldError>{t("olderFailed")}</FieldError>}
      {older && (
        <View className="flex-row">
          <Button
            variant="outline"
            disabled={older === "loading"}
            label={t(older === "loading" ? "loadingOlder" : "loadOlder")}
            onPress={() => void history.loadOlder()}
          />
        </View>
      )}
    </View>
  );
}

function WorkoutCard({ workout, unit }: { workout: PastWorkout; unit: LoadUnit }) {
  const t = useTranslations("ClientSessions");
  const format = useFormatter();
  const colors = useColors();
  const words = useWords(unit);
  const [open, setOpen] = useState(false);
  const { notes, prs, sets } = workout;
  const minutes = Math.max(
    1,
    Math.round((Date.parse(workout.completedAt) - Date.parse(workout.startedAt)) / 60_000),
  );
  const { readinessEnergy, readinessSoreness } = workout;
  const energy = readinessEnergy !== null && t("readinessEnergy", { value: readinessEnergy });
  const soreness =
    readinessSoreness !== null && t("readinessSoreness", { value: readinessSoreness });
  const readiness =
    energy && soreness ? t("readinessBoth", { energy, soreness }) : energy || soreness;
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View className="rounded-2xl border border-border bg-surface">
      <Press
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="flex-row items-center gap-3 p-4 active:opacity-80"
      >
        <View className="flex-1 gap-1">
          <Text className="text-base font-semibold text-foreground">
            {workout.title ?? t("untitled")}
          </Text>
          <Text className="text-sm text-muted-foreground">
            {t("summary", {
              date: format.dateTime(calendarDate(workout.localDate), {
                dateStyle: "medium",
                timeZone: "UTC",
              }),
              minutes,
              sets: sets.length,
              volume: words.volume(workout.volumeKg),
            })}
          </Text>
          {prs.length > 0 && (
            <View className="flex-row items-center gap-1.5">
              <Trophy size={16} color={colors.pr} />
              <Text className="text-sm font-medium text-foreground">
                {t("prCount", { count: prs.length })}
              </Text>
            </View>
          )}
        </View>
        <Chevron size={20} color={colors["muted-foreground"]} />
      </Press>
      {open && (
        <View className="gap-4 px-4 pb-4">
          {readiness && (
            <Text className="text-sm text-muted-foreground">
              {t("readiness", { parts: readiness })}
            </Text>
          )}
          {notes.map((note) => (
            <Note key={note.id} note={note} sets={sets} />
          ))}
          {prs.length > 0 && (
            <View className="gap-1">
              {prs.map((pr) => (
                <RecordLine
                  key={`${pr.exerciseId}:${pr.kind}:${pr.loadKg}`}
                  pr={pr}
                  exercise={
                    sets.find((set) => set.exerciseId === pr.exerciseId)?.exerciseName ?? ""
                  }
                  unit={unit}
                />
              ))}
            </View>
          )}
          {setsByExercise(sets).map((group) => (
            <ExerciseSets key={group[0]!.set.id} group={group} unit={unit} />
          ))}
        </View>
      )}
    </View>
  );
}

/** What was written during the workout. A pain flag says so in words, not only in color. */
function Note({ note, sets }: { note: PastWorkout["notes"][number]; sets: readonly LoggedSet[] }) {
  const t = useTranslations("ClientSessions");
  const colors = useColors();
  const pain = note.kind === "pain";
  const about =
    note.exercisePosition === null
      ? t("noteWholeWorkout")
      : (note.subjectName ??
        sets.find((set) => set.exercisePosition === note.exercisePosition)?.exerciseName ??
        t("unknownExercise"));
  return (
    <View
      accessible
      className={`gap-1 rounded-xl border p-3 ${
        pain && !note.acknowledgedAt ? "border-danger" : "border-border"
      }`}
    >
      <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
        {pain && (
          <>
            <TriangleAlert size={16} color={colors.danger} />
            <Text className="text-sm font-medium text-danger">{t("painFlag")}</Text>
          </>
        )}
        <Text className="text-sm text-muted-foreground">{about}</Text>
        {pain && note.acknowledgedAt && (
          <Text className="text-sm text-muted-foreground">{t("acknowledged")}</Text>
        )}
      </View>
      <Text className="text-base text-foreground">{note.body}</Text>
    </View>
  );
}

function RecordLine({
  pr,
  exercise,
  unit,
}: {
  pr: PersonalRecord;
  exercise: string;
  unit: LoadUnit;
}) {
  const t = useTranslations("ClientSessions");
  const words = useWords(unit);
  const line = {
    load: t("prLoad", { exercise, value: words.load(pr.value) }),
    e1rm: t("prE1rm", { exercise, value: words.load(pr.value) }),
    reps:
      pr.loadKg === 0
        ? t("prRepsBodyweight", { exercise, reps: pr.reps })
        : t("prReps", { exercise, reps: pr.reps, load: words.load(pr.loadKg) }),
  }[pr.kind];
  const previous =
    pr.kind === "reps"
      ? t("prPreviousReps", { reps: pr.previous })
      : t("prPrevious", { value: words.load(pr.previous) });
  return <Text className="text-base text-foreground">{t("prLine", { line, previous })}</Text>;
}

/** One exercise's sets, each logged value above what was planned. */
function ExerciseSets({
  group,
  unit,
}: {
  group: ReturnType<typeof setsByExercise<LoggedSet>>[number];
  unit: LoadUnit;
}) {
  const t = useTranslations("ClientSessions");
  const words = useWords(unit);
  const head = group[0]!.set;

  const target = (set: LoggedSet) => {
    if (set.prescribedDurationSeconds !== null) {
      return t("targetDuration", { duration: formatDuration(set.prescribedDurationSeconds) });
    }
    if (set.prescribedRepMin === null || set.prescribedRepMax === null) return t("noTarget");
    const reps = formatRepRange(set.prescribedRepMin, set.prescribedRepMax);
    const base =
      set.prescribedLoadKg === null
        ? t("target", { reps })
        : t("targetLoad", { reps, load: words.load(set.prescribedLoadKg) });
    return set.prescribedRir === null
      ? base
      : t("targetWithRir", { target: base, rir: set.prescribedRir });
  };

  return (
    <View className="gap-2">
      <View>
        <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
          {head.exerciseName}
        </Text>
        {head.swappedFromName && (
          <Text className="text-sm text-muted-foreground">
            {t("swappedFrom", { name: head.swappedFromName })}
          </Text>
        )}
      </View>
      <View className="rounded-xl border border-border">
        {group.map(({ set, number }, i) => (
          <View
            key={set.id}
            accessible
            className={`gap-0.5 px-3 py-2 ${i > 0 ? "border-t border-border" : ""}`}
          >
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
              <Text className="text-sm text-muted-foreground">
                {number === null
                  ? t("warmup")
                  : t(set.setType === "drop" ? "dropSet" : "setNumber", { number })}
              </Text>
              <Text className="text-base font-medium text-foreground">
                {set.durationSeconds !== null
                  ? formatDuration(set.durationSeconds)
                  : set.loadKg > 0
                    ? t("logged", { reps: set.reps, load: words.load(set.loadKg) })
                    : t("loggedReps", { reps: set.reps })}
              </Text>
            </View>
            <Text className="text-sm text-muted-foreground">{target(set)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
