import {
  formatDuration,
  formatRepRange,
  isMuscle,
  type LoadUnit,
  type PersonalRecord,
  setsByExercise,
  type ShareWorkoutData,
} from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import CornerDownRight from "lucide-react-native/icons/corner-down-right";
import Share2 from "lucide-react-native/icons/share-2";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import Trophy from "lucide-react-native/icons/trophy";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "../press";
import { calendarDate } from "../../lib/dates";
import { type OneWorkout, type PastWorkout, useHistory } from "../../lib/progress";
import { Button, IconButton } from "../button";
import type { NoteReview } from "../clients/note-reply";
import { useColors } from "../colors";
import { FieldError } from "../field";
import { Grid } from "../grid";
import { useWords } from "../live/words";
import { GroupLabel } from "../page-title";
import { Section } from "../section";
import { ShareStudioSheet } from "../share-studio";
import { SUMMARY_CARD } from "../summary";

type LoggedSet = PastWorkout["sets"][number];

/** The finished workouts, newest first (PRD §13). */
export function History({
  history,
  unit,
  self = false,
  review,
}: {
  history: ReturnType<typeof useHistory>;
  unit: LoadUnit;
  /** True when viewing the signed-in user's own workout history. */
  self?: boolean;
  /** For their coach, who can answer the notes. */
  review?: NoteReview;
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
      <GroupLabel>{t("heading")}</GroupLabel>
      {workouts.length === 0 && (
        <Text className="mx-1 text-base text-muted-foreground">{t("emptySelf")}</Text>
      )}
      <Grid tablet={1} desktop={2}>
        {workouts.map((workout) => (
          <WorkoutCard key={workout.id} workout={workout} unit={unit} self={self} review={review} />
        ))}
      </Grid>
      {older === "failed" && <FieldError>{t("olderFailed")}</FieldError>}
      {older && (
        <View className="flex-row justify-center">
          <Button
            small
            fit
            variant="secondary"
            disabled={older === "loading"}
            label={t(older === "loading" ? "loadingOlder" : "loadOlder")}
            onPress={() => void history.loadOlder()}
          />
        </View>
      )}
    </View>
  );
}

export function WorkoutCard({
  workout,
  unit,
  self = false,
  review,
  alone = false,
}: {
  workout: OneWorkout;
  unit: LoadUnit;
  /** True when viewing the signed-in user's own workout history. */
  self?: boolean;
  review?: NoteReview;
  /** The only workout on its page: everything shows. */
  alone?: boolean;
}) {
  const t = useTranslations("ClientSessions");
  const tShare = useTranslations("ShareStudio");
  const format = useFormatter();
  const colors = useColors();
  const words = useWords(unit);
  const [toggled, setToggled] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const open = alone || toggled;
  const { notes, prs, sets } = workout;
  const { completedAt } = workout;
  const { readinessEnergy, readinessSoreness } = workout;
  const energy = readinessEnergy !== null && t("readinessEnergy", { value: readinessEnergy });
  const soreness =
    readinessSoreness !== null && t("readinessSoreness", { value: readinessSoreness });
  const readiness =
    energy && soreness ? t("readinessBoth", { energy, soreness }) : energy || soreness;
  const title = workout.title ?? t("untitled");
  const date = format.dateTime(calendarDate(workout.localDate), {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const durationMinutes =
    completedAt === null
      ? null
      : Math.max(1, Math.round((Date.parse(completedAt) - Date.parse(workout.startedAt)) / 60_000));
  const totals = { date, sets: sets.length, volume: words.volume(workout.volumeKg) };
  const toggle = t(open ? "hideSets" : "showSets");
  const Chevron = open ? ChevronUp : ChevronDown;

  const sharePayload: ShareWorkoutData | null =
    self && !review && durationMinutes !== null
      ? {
          kind: "workout",
          title,
          localDate: workout.localDate,
          durationMinutes,
          setsCompleted: sets.length,
          volumeKg: workout.volumeKg,
          unit,
          primaryMuscles: (workout.primaryMuscles ?? []).filter(isMuscle),
          secondaryMuscles: (workout.secondaryMuscles ?? []).filter(isMuscle),
          exercises: setsByExercise(sets).map((group) => {
            const top = group
              .filter(({ set }) => set.setType !== "warmup")
              .reduce<{ loadKg: number; reps: number } | null>(
                (best, { set }) =>
                  !best ||
                  set.loadKg > best.loadKg ||
                  (set.loadKg === best.loadKg && set.reps > best.reps)
                    ? { loadKg: set.loadKg, reps: set.reps }
                    : best,
                null,
              );
            return {
              name: group[0]?.set.exerciseName ?? "",
              sets: group.length,
              topSetLabel:
                top && top.loadKg > 0 && top.reps > 0
                  ? tShare("prSet", { load: words.load(top.loadKg), reps: top.reps })
                  : undefined,
            };
          }),
          prs: prs.map((r) => ({
            exerciseName: sets.find((set) => set.exerciseId === r.exerciseId)?.exerciseName ?? "",
            detail:
              r.kind === "e1rm"
                ? words.load(r.value)
                : r.kind === "load"
                  ? tShare("prSet", { load: words.load(r.loadKg), reps: r.reps })
                  : tShare("prRepsValue", { reps: r.value }),
          })),
        }
      : null;

  return (
    <View className={`gap-3 ${SUMMARY_CARD}`}>
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1 gap-1">
          <Text
            accessibilityRole="header"
            className="text-lg font-semibold tracking-tight text-card-foreground"
          >
            {title}
          </Text>
          <Text className="text-base text-muted-foreground md:text-sm">
            {durationMinutes === null
              ? t("summaryUnfinished", totals)
              : t("summary", { ...totals, minutes: durationMinutes })}
          </Text>
        </View>
        {sharePayload && (
          <IconButton icon={Share2} label={tShare("button")} onPress={() => setShareOpen(true)} />
        )}
      </View>
      {shareOpen && sharePayload && (
        <ShareStudioSheet payload={sharePayload} onClose={() => setShareOpen(false)} />
      )}
      {readiness && (
        <Text className="text-base text-muted-foreground md:text-sm">
          {t("readiness", { parts: readiness })}
        </Text>
      )}
      {notes.map((note) => (
        <Note key={note.id} note={note} sets={sets} review={review} />
      ))}
      {prs.length > 0 && (
        <View className="flex-row items-center gap-1.5">
          <Trophy size={16} color={colors.pr} />
          <Text className="text-sm font-medium text-card-foreground">
            {t("prCount", { count: prs.length })}
          </Text>
        </View>
      )}
      {!alone && (
        <Press
          accessibilityRole="button"
          accessibilityLabel={[toggle, title, date].join(", ")}
          accessibilityState={{ expanded: open }}
          onPress={() => setToggled(!open)}
          className="-mb-2 -ml-2 h-11 flex-row items-center gap-1 self-start rounded-full px-3 active:opacity-80"
        >
          <Text className="text-sm font-medium text-card-foreground">{toggle}</Text>
          <Chevron size={16} color={colors.foreground} />
        </Press>
      )}
      {open && (
        <View className="gap-4">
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
function Note({
  note,
  sets,
  review,
}: {
  note: PastWorkout["notes"][number];
  sets: readonly LoggedSet[];
  review: NoteReview | undefined;
}) {
  const t = useTranslations("ClientSessions");
  const colors = useColors();
  const pain = note.kind === "pain";
  const unread = pain && !(review?.reviewed.get(note.id) ?? note.acknowledgedAt !== null);
  // A copy saved by an earlier version has none.
  const replies: PastWorkout["notes"][number]["replies"] = note.replies ?? [];
  const changed = review?.replies.get(note.id);
  const own = changed === undefined ? (replies[0] ?? null) : changed;
  const about =
    note.exercisePosition === null
      ? t("noteWholeWorkout")
      : (note.subjectName ??
        sets.find((set) => set.exercisePosition === note.exercisePosition)?.exerciseName ??
        t("unknownExercise"));
  return (
    <View className={`gap-1 rounded-2xl p-3.5 ${unread ? "bg-danger/15" : "bg-surface-raised"}`}>
      <View accessible className="gap-1">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          {pain && (
            <>
              <TriangleAlert size={16} color={colors[unread ? "danger" : "muted-foreground"]} />
              <Text
                className={`text-sm font-medium ${unread ? "text-danger" : "text-muted-foreground"}`}
              >
                {t("painFlag")}
              </Text>
            </>
          )}
          <Text className="text-sm text-muted-foreground">{about}</Text>
          {pain && !unread && (
            <View className="flex-row items-center gap-1">
              <Check size={16} color={colors["muted-foreground"]} />
              <Text className="text-sm text-muted-foreground">{t("acknowledged")}</Text>
            </View>
          )}
        </View>
        <Text className="text-base text-foreground">{note.body}</Text>
      </View>
      {review ? (
        <>
          {own && <Reply who={t("youReplied")} body={own.body} />}
          <Press
            accessibilityRole="button"
            accessibilityLabel={t(own ? "changeReplyTo" : "replyTo", { about })}
            onPress={() =>
              review.openFor({ id: note.id, kind: note.kind, body: note.body, reply: own })
            }
            className="-mb-2 -ml-2 h-12 justify-center self-start rounded-full px-3 active:opacity-80"
          >
            <Text className="text-base font-medium text-foreground">
              {t(own ? "changeReply" : "reply")}
            </Text>
          </Press>
        </>
      ) : (
        replies.map((reply) => (
          <Reply
            key={reply.id}
            who={t("replyFrom", { name: reply.coachName || t("yourCoach") })}
            body={reply.body}
          />
        ))
      )}
    </View>
  );
}

function Reply({ who, body }: { who: string; body: string }) {
  const colors = useColors();
  return (
    <View accessible className="mt-1.5 flex-row gap-2">
      <View className="pt-0.5">
        <CornerDownRight size={16} color={colors["muted-foreground"]} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-sm text-muted-foreground">{who}</Text>
        <Text className="text-base text-foreground">{body}</Text>
      </View>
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
      <View>
        {group.map(({ set, number }, i) => (
          <View
            key={set.id}
            accessible
            className={`gap-0.5 py-2 ${i > 0 ? "border-t border-border" : ""}`}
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
