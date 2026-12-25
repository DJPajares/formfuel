import {
  formatDuration,
  formatRepRange,
  isUpFromLast,
  type LoadUnit,
  SET_LIMITS,
  type SetType,
  type SetValues,
  stepDurationSeconds,
  stepLoadKg,
  toDisplayLoad,
} from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import TrendingUp from "lucide-react-native/icons/trending-up";
import { View } from "react-native";
import { Text } from "../text";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { Enter, PopIn } from "../motion";
import { Press } from "../press";
import type { LiveExercise, LiveSet } from "../../lib/live-model";
import { Button, IconButton } from "../button";
import { useColors } from "../colors";
import { SpokenText } from "../spoken-text";
import { SetTimer } from "./set-timer";
import { useWords, type Words } from "./words";

const DOT: Record<SetType, string> = {
  warmup: "bg-set-warmup",
  working: "bg-set-working",
  drop: "bg-set-drop",
};
const TYPE_TEXT: Record<SetType, string> = {
  warmup: "text-set-warmup",
  working: "text-set-working",
  drop: "text-set-drop",
};

type Props = {
  exercise: LiveExercise;
  set: LiveSet;
  unit: LoadUnit;
  /** A line about it, such as the exercise it was done as before a swap. */
  note: string | null;
};

/** A planned set: one line, or open with steppers when it is the one to do or to change. */
export function SetCard({
  active,
  onSelect,
  ...set
}: Props & {
  active: boolean;
  onSelect: () => void;
  onChange: (values: SetValues) => void;
  onUndo: () => void;
  onTimerStart: () => void;
  /** Logs it as done, once its timer is up. */
  onLog: () => void;
}) {
  // Its tick only pops when the set was open a moment ago, not on each visit to the exercise.
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);
  return active ? (
    <Enter y={12}>
      <OpenSet {...set} />
    </Enter>
  ) : (
    <SetLine {...set} justDone={opened} onSelect={onSelect} />
  );
}

function SetLine({
  exercise,
  set,
  unit,
  note,
  justDone,
  onSelect,
}: Props & { justDone: boolean; onSelect: () => void }) {
  const t = useTranslations("Live");
  const colors = useColors();
  const words = useWords(unit);
  const { done, planned } = set;
  const name = words.setName(set);
  const reading = words.reading(exercise.mode, set.values);
  const up = done && isUpFromLast(exercise.mode, planned.setType, set.values, set.previous);
  const check = (
    <View className="size-7 items-center justify-center rounded-full border border-success/50">
      <Check size={16} strokeWidth={2.75} color={colors.success} />
    </View>
  );
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={t(done ? "editSet" : "upcomingSet", { name, reading })}
      onPress={onSelect}
      className="min-h-14 flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3 active:opacity-80"
    >
      {done ? (
        justDone ? (
          <PopIn>{check}</PopIn>
        ) : (
          check
        )
      ) : (
        <View className="size-7 items-center justify-center">
          <View className={`size-2.5 rounded-full ${DOT[planned.setType]}`} />
        </View>
      )}
      <View className="flex-1">
        <Text className="text-base font-semibold text-foreground">{name}</Text>
        {(note ?? !done) && (
          <Text numberOfLines={1} className="text-sm text-muted-foreground">
            {note ?? <Target exercise={exercise} set={set} />}
          </Text>
        )}
      </View>
      {up && <Up label={t("upBadge")} />}
      <Text
        className={`text-base font-semibold ${done ? "text-foreground" : "text-muted-foreground"}`}
      >
        {reading}
      </Text>
    </Press>
  );
}

/** The plan's target: a rep range or a time. */
function Target({ exercise, set }: { exercise: LiveExercise; set: LiveSet }) {
  const t = useTranslations("Live");
  const { planned } = set;
  return exercise.mode === "duration"
    ? formatDuration(planned.targetDurationSeconds ?? 30)
    : t("targetReps", { reps: formatRepRange(planned.repMin, planned.repMax) });
}

function Up({ label }: { label: string }) {
  const colors = useColors();
  return (
    <View className="flex-row items-center gap-1 rounded-full border border-success/50 px-2 py-0.5">
      <TrendingUp size={14} color={colors.success} />
      <Text className="text-sm font-semibold text-success">{label}</Text>
    </View>
  );
}

function OpenSet({
  exercise,
  set,
  unit,
  note,
  onChange,
  onUndo,
  onTimerStart,
  onLog,
}: Props & {
  onChange: (values: SetValues) => void;
  onUndo: () => void;
  onTimerStart: () => void;
  /** Logs it as done, once its timer is up. */
  onLog: () => void;
}) {
  const t = useTranslations("Live");
  const words = useWords(unit);
  const { planned, values, previous, done } = set;
  const { mode, loadBasis } = exercise;
  const name = words.setName(set);
  const seconds = values.durationSeconds ?? 30;
  const last = previous && vsLast(t, words, exercise, set, previous, unit);
  return (
    <View
      className={`gap-3.5 rounded-2xl border-2 bg-surface p-4 ${
        done ? "border-success/50" : "border-primary/60"
      }`}
    >
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        <View className="flex-row items-center gap-1.5">
          <View className={`size-2.5 rounded-full ${DOT[planned.setType]}`} />
          <Text className={`text-base font-bold ${TYPE_TEXT[planned.setType]}`}>{name}</Text>
        </View>
        <Text className="text-sm font-medium text-muted-foreground">
          <Target exercise={exercise} set={set} />
        </Text>
        {mode === "reps_load" && planned.targetRir !== null && (
          <Text className="text-sm font-medium text-muted-foreground">
            {t("targetRir", { rir: planned.targetRir })}
          </Text>
        )}
        {isUpFromLast(mode, planned.setType, values, previous) && <Up label={t("beatingLast")} />}
      </View>

      <View className="flex-row gap-3">
        {mode === "duration" && (
          <Stepper
            heading={t("durationHeading")}
            label={t("durationLabel", { name })}
            value={formatDuration(seconds)}
            canLower={seconds > 5}
            canRaise={seconds < SET_LIMITS.durationMax}
            onStep={(step) =>
              onChange({ ...values, durationSeconds: stepDurationSeconds(seconds, step) })
            }
          />
        )}
        {mode === "reps_load" && (
          <Stepper
            heading={t(`loadHeading_${loadBasis}`, { unit })}
            label={t(`loadLabel_${loadBasis}`, { name })}
            value={words.number(toDisplayLoad(values.loadKg, unit))}
            canLower={values.loadKg > 0}
            canRaise={values.loadKg < SET_LIMITS.loadKgMax}
            onStep={(step) =>
              onChange({
                ...values,
                loadKg: Math.min(SET_LIMITS.loadKgMax, stepLoadKg(values.loadKg, unit, step)),
              })
            }
          />
        )}
        {mode !== "duration" && (
          <Stepper
            heading={t("repsHeading")}
            label={t("repsLabel", { name })}
            value={words.number(values.reps)}
            canLower={values.reps > 0}
            canRaise={values.reps < SET_LIMITS.repsMax}
            onStep={(step) => onChange({ ...values, reps: values.reps + step })}
          />
        )}
      </View>
      {mode === "duration" && !done && (
        <SetTimer
          key={seconds}
          seconds={seconds}
          exerciseName={exercise.name}
          setName={name}
          onStart={onTimerStart}
          onLog={onLog}
        />
      )}

      {last && <Text className="text-sm text-muted-foreground">{last}</Text>}
      {note && <Text className="text-sm font-medium text-foreground">{note}</Text>}
      {done && (
        <View className="flex-row">
          <Button
            variant="outline"
            icon={RotateCcw}
            label={t("undoSetCta", { name })}
            onPress={onUndo}
          />
        </View>
      )}
    </View>
  );
}

/** "+2.5 kg vs last", by load first and reps when the load is the same. */
function vsLast(
  t: ReturnType<typeof useTranslations<"Live">>,
  words: Words,
  { mode }: LiveExercise,
  { values }: LiveSet,
  previous: SetValues,
  unit: LoadUnit,
): string | null {
  if (mode === "duration") return null;
  const load = toDisplayLoad(values.loadKg, unit) - toDisplayLoad(previous.loadKg, unit);
  if (mode === "reps_load" && load !== 0) {
    // The difference is already in the person's unit.
    const delta = words.inUnit(Math.abs(load));
    return t(load > 0 ? "vsLastPlus" : "vsLastMinus", { delta });
  }
  const reps = values.reps - previous.reps;
  if (reps !== 0)
    return t(reps > 0 ? "vsLastRepsPlus" : "vsLastRepsMinus", { reps: Math.abs(reps) });
  return mode === "reps"
    ? null
    : t("vsLastMatched", { load: words.load(previous.loadKg), reps: previous.reps });
}

function Stepper({
  heading,
  label,
  value,
  canLower,
  canRaise,
  onStep,
}: {
  heading: string;
  label: string;
  value: string;
  canLower: boolean;
  canRaise: boolean;
  onStep: (direction: 1 | -1) => void;
}) {
  const t = useTranslations("Live");
  return (
    <View className="flex-1 items-center gap-2 rounded-xl border border-border bg-surface-raised/60 p-2.5">
      <Text className="text-center text-sm font-medium text-muted-foreground">{heading}</Text>
      <SpokenText
        accessibilityLabel={`${label}: ${value}`}
        className="text-4xl font-bold text-foreground"
      >
        {value}
      </SpokenText>
      <View className="flex-row gap-2">
        <Step icon={Minus} label={t("decrease", { label })} on={canLower} go={() => onStep(-1)} />
        <Step icon={Plus} label={t("increase", { label })} on={canRaise} go={() => onStep(1)} />
      </View>
    </View>
  );
}

function Step({
  icon,
  label,
  on,
  go,
}: {
  icon: typeof Plus;
  label: string;
  on: boolean;
  go: () => void;
}) {
  return (
    <IconButton large variant="outline" icon={icon} label={label} disabled={!on} onPress={go} />
  );
}
