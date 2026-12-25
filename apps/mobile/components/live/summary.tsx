import {
  categoriesOf,
  type LoadUnit,
  type PersonalRecord,
  sessionComparison,
  sessionVolumeKg,
  setsBefore,
  withCategories,
  type WorkoutDayRecord,
} from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import MessageSquarePlus from "lucide-react-native/icons/message-square-plus";
import Sparkles from "lucide-react-native/icons/sparkles";
import Trophy from "lucide-react-native/icons/trophy";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { workouts } from "../../lib/db";
import type { Workout } from "../../lib/workouts";
import { Button } from "../button";
import { useColors } from "../colors";
import { Count, Enter, PopIn } from "../motion";
import { Screen } from "../screen";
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
  const colors = useColors();
  const words = useWords(unit);
  const { session, sets, place } = workout;
  const [noteOpen, setNoteOpen] = useState(false);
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

  return (
    <>
      <Screen
        footer={
          <View className="flex-row">
            <Button large label={t("summaryDone")} onPress={onDone} />
          </View>
        }
      >
        <View className="gap-2">
          <PopIn>
            <View className="size-12 items-center justify-center rounded-full border border-success/50">
              <Check size={24} strokeWidth={2.75} color={colors.success} />
            </View>
          </PopIn>
          {place.milestone && (
            <View className="flex-row items-center gap-1.5 self-start rounded-full bg-pr/15 px-3 py-1">
              <Sparkles size={16} color={colors.pr} />
              <Text className="text-sm font-semibold text-pr">
                {t("summaryMilestoneBadge", { count: place.milestone })}
              </Text>
            </View>
          )}
          <Text accessibilityRole="header" className="text-3xl font-bold text-foreground">
            {t("summaryTitle")}
          </Text>
          <Text className="text-base text-muted-foreground">{day.title}</Text>
        </View>

        <Enter
          delay={80}
          className="items-center gap-1.5 rounded-2xl border-2 border-primary/40 bg-surface p-5"
        >
          <Text className="text-sm font-semibold text-primary">{t("summaryVolumeLabel")}</Text>
          <Count
            start={0}
            value={volumeKg}
            format={words.volume}
            className="text-4xl font-bold text-foreground"
          />
          {comparison && comparison.previousVolumeKg > 0 && (
            <Text
              className={`text-center text-sm font-semibold ${
                comparison.volumeDeltaKg > 0 ? "text-success" : "text-muted-foreground"
              }`}
            >
              {comparison.volumeDeltaKg > 0
                ? t("summaryVolumeUp", {
                    delta: words.volume(comparison.volumeDeltaKg),
                    percent: words.number(comparison.volumeDeltaPercent ?? 0),
                  })
                : t(
                    comparison.volumeDeltaKg === 0
                      ? "summaryVolumeMatched"
                      : "summaryVolumeLighter",
                  )}
            </Text>
          )}
          <Text className="text-sm text-muted-foreground">{t("summaryVolumeNote")}</Text>
          {comparison && comparison.progressedExercises > 0 && (
            <Text className="text-center text-sm font-medium text-foreground">
              {t("summaryProgressed", {
                progressed: comparison.progressedExercises,
                total: comparison.comparedExercises,
              })}
            </Text>
          )}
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
            label={t("summarySets")}
            value={t("summarySetsValue", { done: sets.length, total: planned })}
          />
          <Stat
            label={t("summaryPrsStat")}
            value={place.prs ? words.number(records.length) : t("summaryPrsUnavailable")}
          />
        </Enter>

        {/* For the coach: anything the sets don't say (PRD §15). */}
        <View className="flex-row">
          <Button
            variant="outline"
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
          {[...new Set(records.map((record) => record.exerciseId))].map((id) => (
            <View key={id} className="gap-3 rounded-2xl border-2 border-pr/50 bg-surface p-4">
              <Text className="text-base font-semibold text-foreground">
                {names.get(id) ?? t("untitled")}
              </Text>
              {records
                .filter((record) => record.exerciseId === id)
                .map((record) => (
                  <Record key={`${record.kind}:${record.loadKg}`} record={record} unit={unit} />
                ))}
            </View>
          ))}
        </Enter>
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
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View accessible className="flex-1 gap-1 rounded-2xl border border-border bg-surface p-3.5">
      <Text className="text-sm font-semibold text-muted-foreground">{label}</Text>
      <Text className="text-xl font-bold text-foreground">{value}</Text>
    </View>
  );
}

function Record({ record, unit }: { record: PersonalRecord; unit: LoadUnit }) {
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
        <Text className="text-sm text-muted-foreground">
          {t("prPrevious", { value: amount(record.previous) })}
        </Text>
      </View>
    </View>
  );
}
