import {
  categoriesOf,
  isMuscle,
  type LoadUnit,
  type Muscle,
  type PersonalRecord,
  sessionComparison,
  sessionVolumeKg,
  setsBefore,
  type ShareWorkoutData,
  withCategories,
  type WorkoutDayRecord,
} from "@formfuel/shared";
import MessageSquarePlus from "lucide-react-native/icons/message-square-plus";
import Share2 from "lucide-react-native/icons/share-2";
import Sparkles from "lucide-react-native/icons/sparkles";
import TrendingUp from "lucide-react-native/icons/trending-up";
import Trophy from "lucide-react-native/icons/trophy";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { workouts } from "../../lib/db";
import type { Workout } from "../../lib/workouts";
import { useBeside } from "../breakpoints";
import { Button } from "../button";
import { useColors } from "../colors";
import { Grid } from "../grid";
import { Count, Enter } from "../motion";
import { Screen } from "../screen";
import { ShareStudioSheet } from "../share-studio";
import { Ring, SUMMARY_CARD } from "../summary";
import { EMPTY_NOTE, NoteSheet } from "./note-sheet";
import { useWords } from "./words";

/** What a finished workout came to (PRD §9.1, §11). Read from the phone, so it shows offline. */
export function Summary({
  clientId,
  unit,
  day,
  workout,
  onDone,
}: {
  clientId: string;
  unit: LoadUnit;
  day: WorkoutDayRecord;
  workout: Workout;
  onDone: () => void;
}) {
  const t = useTranslations("Live");
  const tShare = useTranslations("ShareStudio");
  const colors = useColors();
  const beside = useBeside();
  const words = useWords(unit);
  const { session, sets, place } = workout;
  const [noteOpen, setNoteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_NOTE);
  const notes = workout.notes.filter((note) => note.subjectPosition === null);

  const { volumeKg, comparison } = useMemo(() => {
    const categories = categoriesOf(day.exercises, sets);
    const current = withCategories(sets, categories);
    const before = setsBefore(
      [
        ...day.previousSets,
        ...workouts.previousSets(clientId, [...new Set(sets.map((set) => set.exerciseId))]),
      ],
      session,
    );
    return {
      volumeKg: sessionVolumeKg(current),
      comparison: sessionComparison({
        currentSets: current,
        previousSets: withCategories(before, categories),
      }),
    };
  }, [clientId, day, session, sets]);

  const planned = day.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
  const minutes = Math.max(
    1,
    Math.round(
      (Date.parse(session.completedAt ?? session.updatedAt) - Date.parse(session.startedAt)) /
        60_000,
    ),
  );
  const records = place.prs ?? [];
  const names = new Map([
    ...day.exercises.flatMap((ex) => ex.alternatives.map((alt) => [alt.id, alt.name] as const)),
    ...Object.values(place.swaps).flatMap((swap) => (swap ? [[swap.id, swap.name] as const] : [])),
    ...day.exercises.map((ex) => [ex.exerciseId, ex.name] as const),
  ]);

  const sameSet = (record: PersonalRecord) =>
    records.some(
      (other) =>
        other.kind === "load" &&
        other.exerciseId === record.exerciseId &&
        other.loadKg === record.loadKg &&
        other.reps === record.reps,
    );

  const workedIds = new Set(sets.map((s) => s.exerciseId));
  const matchedExercises = day.exercises.filter((ex) => workedIds.has(ex.exerciseId));
  const muscleSource = matchedExercises.length > 0 ? matchedExercises : day.exercises;
  const primarySet = new Set<Muscle>();
  const secondarySet = new Set<Muscle>();
  for (const ex of muscleSource) {
    for (const muscle of ex.primaryMuscles) if (isMuscle(muscle)) primarySet.add(muscle);
    for (const muscle of ex.secondaryMuscles ?? []) if (isMuscle(muscle)) secondarySet.add(muscle);
  }
  for (const muscle of primarySet) secondarySet.delete(muscle);

  const exerciseGroups = new Map<
    string,
    { name: string; sets: number; topLoadKg: number; topReps: number }
  >();
  for (const s of sets) {
    const existing = exerciseGroups.get(s.exerciseId) ?? {
      name: names.get(s.exerciseId) ?? t("untitled"),
      sets: 0,
      topLoadKg: 0,
      topReps: 0,
    };
    existing.sets += 1;
    if (
      s.setType !== "warmup" &&
      (s.loadKg > existing.topLoadKg ||
        (s.loadKg === existing.topLoadKg && s.reps > existing.topReps))
    ) {
      existing.topLoadKg = s.loadKg;
      existing.topReps = s.reps;
    }
    exerciseGroups.set(s.exerciseId, existing);
  }

  const sharePayload: ShareWorkoutData = {
    kind: "workout",
    title: day.title,
    localDate: session.localDate,
    durationMinutes: minutes,
    setsCompleted: sets.length,
    volumeKg,
    unit,
    primaryMuscles: [...primarySet],
    secondaryMuscles: [...secondarySet],
    exercises: [...exerciseGroups.values()].map((g) => ({
      name: g.name,
      sets: g.sets,
      topSetLabel:
        g.topLoadKg > 0 && g.topReps > 0
          ? tShare("prSet", { load: words.load(g.topLoadKg), reps: g.topReps })
          : undefined,
    })),
    prs: records.map((r) => ({
      exerciseName: names.get(r.exerciseId) ?? t("untitled"),
      detail:
        r.kind === "load"
          ? tShare("prSet", { load: words.load(r.loadKg), reps: r.reps })
          : r.kind === "e1rm"
            ? words.load(r.value)
            : t("prRepsValue", { reps: r.value }),
    })),
    milestone: place.milestone ?? null,
  };

  return (
    <>
      <Screen
        narrow
        footer={
          <View className="flex-row">
            <Button huge label={t("summaryDone")} onPress={onDone} />
          </View>
        }
      >
        <View className="w-full max-w-3xl gap-4 self-center">
          <View className="gap-1 pb-2">
            <Text
              accessibilityRole="header"
              className="text-4xl leading-tight font-bold tracking-tight text-foreground"
            >
              {t("summaryTitle")}
            </Text>
            <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
              <Text className="shrink text-base text-muted-foreground">{day.title}</Text>
              {place.milestone && (
                <View className="flex-row items-center gap-1.5">
                  <Sparkles size={16} color={colors.pr} />
                  <Text className="shrink text-base font-semibold text-pr">
                    {t("summaryMilestoneBadge", { count: place.milestone })}
                  </Text>
                </View>
              )}
            </View>
          </View>

          <Enter
            delay={80}
            className={`flex-row flex-wrap items-center gap-x-6 gap-y-4 md:p-6 ${SUMMARY_CARD}`}
          >
            <View
              accessible
              accessibilityLabel={`${words.number(sets.length)} ${t("summarySetsOf", { total: planned })}`}
            >
              <Ring
                size={120}
                tone="success"
                value={planned > 0 ? sets.length / planned : 0}
                label={words.number(sets.length)}
                under={t("summarySetsOf", { total: planned })}
              />
            </View>
            <View className="min-w-40 flex-1 gap-1">
              <Count
                start={0}
                value={volumeKg}
                format={words.volume}
                className="text-4xl leading-10 font-bold tracking-tight text-card-foreground md:text-5xl md:leading-[1.1]"
              />
              <Text className="text-base text-muted-foreground">{t("summaryVolumeLabel")}</Text>
              {comparison && comparison.previousVolumeKg > 0 && (
                <Text
                  className={`text-base ${
                    comparison.volumeDeltaKg > 0
                      ? "font-semibold text-success"
                      : "text-muted-foreground"
                  }`}
                >
                  {comparison.volumeDeltaKg > 0
                    ? comparison.volumeDeltaPercent !== null
                      ? t("summaryVolumeUp", {
                          delta: words.volume(comparison.volumeDeltaKg),
                          percent: words.number(comparison.volumeDeltaPercent),
                        })
                      : t("summaryVolumeUpNoPercent", {
                          delta: words.volume(comparison.volumeDeltaKg),
                        })
                    : t(
                        comparison.volumeDeltaKg === 0
                          ? "summaryVolumeMatched"
                          : "summaryVolumeLighter",
                      )}
                </Text>
              )}
              {comparison && comparison.progressedExercises > 0 && (
                <View className="flex-row items-start gap-1.5">
                  <TrendingUp
                    size={16}
                    color={colors.success}
                    style={{ flexShrink: 0, marginTop: 4 }}
                  />
                  <Text className="shrink text-base text-card-foreground">
                    {t("summaryProgressed", {
                      progressed: comparison.progressedExercises,
                      total: comparison.comparedExercises,
                    })}
                  </Text>
                </View>
              )}
            </View>
          </Enter>

          <Enter delay={160} className="flex-row gap-3">
            <Stat
              label={t("summaryDuration")}
              value={
                minutes < 60
                  ? t("durationMinutes", { minutes })
                  : t("durationHours", { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
              }
            />
            <Stat
              best={records.length > 0}
              label={t("summaryPrsStat")}
              value={place.prs ? words.number(records.length) : t("summaryPrsUnavailable")}
            />
          </Enter>

          {/* For the coach, plus one-tap social sharing. */}
          <View className="flex-row gap-2.5">
            <Button
              fit={beside}
              variant="secondary"
              icon={Share2}
              label={tShare("button")}
              onPress={() => setShareOpen(true)}
            />
            <Button
              fit={beside}
              variant="secondary"
              icon={MessageSquarePlus}
              label={t("sessionNoteButton", { count: notes.length })}
              onPress={() => setNoteOpen(true)}
            />
          </View>

          <Enter delay={240} className="gap-3">
            <View className="flex-row items-center gap-2">
              <Trophy size={20} color={colors.pr} />
              <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
                {t("prsTitle")}
              </Text>
            </View>
            {records.length === 0 && (
              <Text className="text-base text-muted-foreground">
                {t(place.prs ? "prsNone" : "prsUnavailable")}
              </Text>
            )}
            <Grid>
              {[...new Set(records.map((record) => record.exerciseId))].map((id) => (
                <View key={id} className={`grow gap-2 ${SUMMARY_CARD}`}>
                  <Text className="text-base font-semibold text-card-foreground">
                    {names.get(id) ?? t("untitled")}
                  </Text>
                  {records
                    .filter((record) => record.exerciseId === id)
                    .map((record) => (
                      <Record
                        key={`${record.kind}:${record.loadKg}`}
                        record={record}
                        // The set is named once when it also set the heaviest load.
                        named={record.kind === "e1rm" && !sameSet(record)}
                        unit={unit}
                      />
                    ))}
                </View>
              ))}
            </Grid>
          </Enter>
        </View>
      </Screen>
      {noteOpen && (
        <NoteSheet
          clientId={clientId}
          sessionId={session.id}
          position={null}
          name={day.title}
          notes={notes}
          draft={draft}
          onDraft={setDraft}
          onClose={() => setNoteOpen(false)}
        />
      )}
      {shareOpen && <ShareStudioSheet payload={sharePayload} onClose={() => setShareOpen(false)} />}
    </>
  );
}

function Stat({ label, value, best = false }: { label: string; value: string; best?: boolean }) {
  return (
    <View accessible className={`flex-1 gap-1 ${SUMMARY_CARD}`}>
      <Text className={`text-base ${best ? "text-pr" : "text-muted-foreground"}`}>{label}</Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        className={`text-3xl leading-9 font-bold tracking-tight ${best ? "text-pr" : "text-card-foreground"}`}
      >
        {value}
      </Text>
    </View>
  );
}

function Record({
  record,
  named,
  unit,
}: {
  record: PersonalRecord;
  /** With the set it came from. */
  named: boolean;
  unit: LoadUnit;
}) {
  const t = useTranslations("Live");
  const words = useWords(unit);
  const { kind, loadKg, reps } = record;
  const amount = (value: number) =>
    kind === "reps" ? t("prRepsValue", { reps: value }) : words.load(value);
  const label = {
    load: t("prLoad"),
    e1rm: t("prE1rm"),
    reps: loadKg === 0 ? t("prRepsBodyweight") : t("prReps", { load: words.load(loadKg) }),
  }[kind];
  return (
    <View accessible className="flex-row items-start gap-4">
      <Text className="flex-1 text-base text-foreground">{label}</Text>
      <View className="items-end">
        <Text className="text-base font-semibold text-pr">
          {kind === "load" ? t("prSet", { load: words.load(loadKg), reps }) : amount(record.value)}
        </Text>
        {named && (
          <Text className="text-base text-muted-foreground">
            {t("prSet", { load: words.load(loadKg), reps })}
          </Text>
        )}
        <Text className="text-base text-muted-foreground">
          {t("prPrevious", { value: amount(record.previous) })}
        </Text>
      </View>
    </View>
  );
}
