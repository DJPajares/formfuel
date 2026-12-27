import {
  formatDuration,
  formatRepRange,
  isUpFromLast,
  type LoadBasis,
  type LoadUnit,
  SET_LIMITS,
  type SetType,
  type SetValues,
  stepDurationSeconds,
  stepLoadKg,
  toDisplayLoad,
} from "@formfuel/shared";
import ArrowLeftRight from "lucide-react-native/icons/arrow-left-right";
import Check from "lucide-react-native/icons/check";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import TrendingUp from "lucide-react-native/icons/trending-up";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { useTranslations } from "use-intl";
import type { LiveExercise, LiveSet } from "../../lib/live-model";
import { NARROW_WIDTH, SIDEBAR_WIDTH } from "../breakpoints";
import { Button, IconButton } from "../button";
import { useColors } from "../colors";
import { PopIn } from "../motion";
import { Press } from "../press";
import { SpokenText } from "../spoken-text";
import { Text } from "../text";
import { SetTimer } from "./set-timer";
import { useWords, type Words } from "./words";

/** Each set type's color, always beside its name. */
const DOT: Record<SetType, string> = {
  warmup: "bg-set-warmup",
  working: "bg-set-working",
  drop: "bg-set-drop",
};

const tabular = { fontVariant: ["tabular-nums" as const] };

/** From here more sets fit in a row. */
const WIDE = 640;
/** Below this "Warm-up" doesn't fit a quarter of the phone. */
const SMALL = 360;

/** Columns that keep every set in view; fewer on a phone when a set's text is long. */
function columnsFor(count: number, long: boolean, width: number): number {
  if (count <= 3) return Math.max(1, count);
  if (count === 5 || count === 6) return width >= SIDEBAR_WIDTH && !long ? 6 : 3;
  if (long && width < WIDE) return count === 4 ? 2 : 3;
  return 4;
}

type Shown = {
  exercise: LiveExercise;
  set: LiveSet;
  unit: LoadUnit;
  /** A line about it, such as the exercise it was done as before a swap. */
  note: string | null;
};

/** An exercise's sets side by side: what is logged, the one up now, and what is left. */
export function SetStrip({
  exercise,
  unit,
  activeKey,
  noteOf,
  onSelect,
}: {
  exercise: LiveExercise;
  unit: LoadUnit;
  /** The set shown below. */
  activeKey: string | undefined;
  noteOf: (set: LiveSet) => string | null;
  onSelect: (set: LiveSet) => void;
}) {
  const t = useTranslations("Live");
  const { width, fontScale } = useWindowDimensions();
  const { sets } = exercise;
  // A name or a value too wide for a quarter of a phone ("Drop set 3", "102.5 × 10"). Decided once
  // for the exercise, so stepping a value never moves its own buttons; the text shrinks to fit.
  const [wide] = useState(() =>
    sets.some(
      ({ planned, values }) =>
        planned.setType === "drop" ||
        `${Math.trunc(toDisplayLoad(values.loadKg, unit))}${values.reps}`.length > 4,
    ),
  );
  const long = wide || width < SMALL || fontScale > 1.15;
  const columns = columnsFor(sets.length, long, width);
  const rows = Array.from({ length: Math.ceil(sets.length / columns) }, (_, row) =>
    sets.slice(row * columns, (row + 1) * columns),
  );
  return (
    <View accessibilityLabel={t("sets", { name: exercise.name })} className="gap-2">
      {rows.map((row, i) => (
        <View key={i} className="flex-row gap-2">
          {row.map((set) => (
            <SetChip
              key={set.key}
              exercise={exercise}
              set={set}
              unit={unit}
              note={noteOf(set)}
              active={set.key === activeKey}
              onSelect={() => onSelect(set)}
            />
          ))}
          {/* The last row's sets are as wide as the others. */}
          {Array.from({ length: columns - row.length }, (_, empty) => (
            <View key={`empty${empty}`} className="flex-1" />
          ))}
        </View>
      ))}
    </View>
  );
}

/** One set in the strip. A tap shows it below, ready to log or change. */
function SetChip({
  exercise: { mode },
  set,
  unit,
  note,
  active,
  onSelect,
}: Shown & { active: boolean; onSelect: () => void }) {
  const t = useTranslations("Live");
  const colors = useColors();
  const words = useWords(unit);
  const { planned, values, previous } = set;
  const done = set.done !== null;
  // Its check only pops when the set gets done here, not on each visit to the exercise.
  const [wasDone] = useState(done);
  const up = done && isUpFromLast(mode, planned.setType, values, previous);
  const name = words.setName(set);
  const text = active ? "text-background" : done ? "text-foreground" : "text-muted-foreground";
  const icon = colors[active ? "background" : "success"];
  const check = <Check size={12} strokeWidth={3.5} color={icon} />;
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={[
        t(done ? "editSet" : "upcomingSet", { name, reading: words.reading(mode, values) }),
        note,
        up && t("beatingLast"),
      ]
        .filter(Boolean)
        .join(". ")}
      onPress={onSelect}
      className={`min-h-14 flex-1 items-center justify-center gap-0.5 rounded-2xl px-0.5 py-2 active:opacity-80 ${
        active ? "bg-foreground" : done ? "bg-success/15" : "bg-surface"
      }`}
    >
      <View className="max-w-full flex-row items-center gap-0.5">
        {!done ? (
          <View className={`mr-0.5 size-1.5 shrink-0 rounded-full ${DOT[planned.setType]}`} />
        ) : wasDone ? (
          check
        ) : (
          <PopIn>{check}</PopIn>
        )}
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          className={`shrink text-sm leading-tight tracking-tight ${text}`}
        >
          {name}
        </Text>
      </View>
      <View className="max-w-full flex-row items-center gap-1">
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={tabular}
          className={`shrink text-base leading-tight font-semibold ${text}`}
        >
          {mode === "duration" || mode === "reps" || values.loadKg <= 0
            ? words.reading(mode, values)
            : // The unit shows on the panel below; the chip stays short.
              t("setChipValue", {
                load: words.number(toDisplayLoad(values.loadKg, unit)),
                reps: values.reps,
              })}
        </Text>
        {up && <TrendingUp size={14} color={icon} style={{ flexShrink: 0 }} />}
        {note && (
          <ArrowLeftRight
            size={14}
            color={colors[active ? "background" : "foreground"]}
            style={{ flexShrink: 0 }}
          />
        )}
      </View>
    </Press>
  );
}

/** The set shown: its values, large enough to read from a bench, and how they compare. */
export function SetPanel({
  exercise,
  set,
  loadBasis,
  unit,
  note,
  onChange,
  onUndo,
  onTimerStart,
  onLog,
}: Shown & {
  loadBasis: LoadBasis;
  onChange: (values: SetValues) => void;
  onUndo: () => void;
  onTimerStart: () => void;
  /** Logs it as done, once its timer is up. */
  onLog: () => void;
}) {
  const t = useTranslations("Live");
  const words = useWords(unit);
  const colors = useColors();
  const { planned, values, previous } = set;
  const { mode } = exercise;
  const done = set.done !== null;
  const name = words.setName(set);
  const seconds = values.durationSeconds ?? 30;
  const reason = done || !previous || mode !== "reps_load" ? null : set.start.reason;
  const loadCaption = t(`loadCaption_${loadBasis}`, { unit });
  // The plan's load isn't meant for an exercise done in its place.
  const swapped = (set.done?.exerciseId ?? exercise.id) !== exercise.planned.exerciseId;
  const targetLoadKg = swapped ? null : planned.targetLoadKg;
  const last = previous && !reason && vsLast(t, words, exercise, set, previous, unit);
  const up = isUpFromLast(mode, planned.setType, values, previous);
  const range = formatRepRange(planned.repMin, planned.repMax);
  return (
    <View accessibilityLabel={name} className="gap-5">
      {mode === "duration" ? (
        <>
          <Stepper
            caption={t("durationCaption", {
              duration: formatDuration(planned.targetDurationSeconds ?? 30),
            })}
            label={t("durationLabel", { name })}
            value={formatDuration(seconds)}
            canLower={seconds > 5}
            canRaise={seconds < SET_LIMITS.durationMax}
            onStep={(step) =>
              onChange({ ...values, durationSeconds: stepDurationSeconds(seconds, step) })
            }
          />
          {!done && (
            <SetTimer
              key={seconds}
              seconds={seconds}
              exerciseName={exercise.name}
              setName={name}
              onStart={onTimerStart}
              onLog={onLog}
            />
          )}
        </>
      ) : (
        <View className="gap-5 xl:flex-row xl:gap-10">
          {mode === "reps_load" && (
            <View className="xl:flex-share">
              <Stepper
                caption={
                  targetLoadKg === null
                    ? loadCaption
                    : t("loadCaptionTarget", {
                        caption: loadCaption,
                        load: words.number(toDisplayLoad(targetLoadKg, unit)),
                      })
                }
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
            </View>
          )}
          <View className="xl:flex-share">
            <Stepper
              caption={
                mode === "reps_load" && planned.targetRir !== null
                  ? t("repsCaptionRir", { reps: range, rir: planned.targetRir })
                  : t("repsCaption", { reps: range })
              }
              label={t("repsLabel", { name })}
              value={words.number(values.reps)}
              canLower={values.reps > 0}
              canRaise={values.reps < SET_LIMITS.repsMax}
              onStep={(step) => onChange({ ...values, reps: values.reps + step })}
            />
          </View>
        </View>
      )}

      {reason && previous && (
        <StartReason set={set} previous={previous} words={words} onChange={onChange} />
      )}

      {(last || note || done) && (
        <View className="flex-row flex-wrap items-center justify-center gap-x-4 gap-y-1">
          {last && (
            <View className="flex-row items-center gap-1.5">
              {up && <TrendingUp size={16} color={colors.success} style={{ flexShrink: 0 }} />}
              <Text
                style={tabular}
                className={`shrink text-base ${
                  up ? "font-semibold text-success" : "text-muted-foreground"
                }`}
              >
                {last}
              </Text>
            </View>
          )}
          {note && (
            <Text className="text-center text-base font-medium text-foreground">{note}</Text>
          )}
          {done && (
            <Button
              fit
              variant="secondary"
              icon={RotateCcw}
              label={t("undoSetCta", { name })}
              onPress={onUndo}
            />
          )}
        </View>
      )}
    </View>
  );
}

/**
 * Why the set starts from another load than last time (PRD §9.1), with one tap to last time's load
 * and back. It never logs or changes anything by itself.
 */
function StartReason({
  set: { start, values },
  previous,
  words,
  onChange,
}: {
  set: LiveSet;
  previous: SetValues;
  words: Words;
  onChange: (values: SetValues) => void;
}) {
  const t = useTranslations("Live");
  const target = start.reason === "target";
  const other = words.load(values.loadKg) === words.load(previous.loadKg) ? start.values : previous;
  return (
    <View className="w-full max-w-md flex-row items-center gap-2 self-center rounded-[22px] bg-surface py-2 pr-2 pl-4">
      <View className="flex-share">
        <Text style={tabular} className="text-base leading-snug font-semibold text-foreground">
          {target ? t("startTarget", { load: words.load(start.values.loadKg) }) : t("startStepUp")}
        </Text>
        <Text style={tabular} className="text-sm leading-snug text-muted-foreground">
          {target
            ? t("startTargetLast", { load: words.load(previous.loadKg), reps: previous.reps })
            : t("startStepUpWhy")}
        </Text>
      </View>
      <Button
        fit
        variant="secondary"
        label={t("startUse", { load: words.load(other.loadKg) })}
        onPress={() => onChange({ reps: other.reps, loadKg: other.loadKg })}
      />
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
  // As they are shown, so two loads that read the same are the same.
  const shown = (kg: number) => Math.round(toDisplayLoad(kg, unit) * 10);
  const load = (shown(values.loadKg) - shown(previous.loadKg)) / 10;
  if (mode === "reps_load" && load !== 0) {
    // The difference is already in the person's unit.
    const delta = words.inUnit(Math.abs(load));
    return t(load > 0 ? "vsLastPlus" : "vsLastMinus", { delta });
  }
  const reps = values.reps - previous.reps;
  if (reps !== 0)
    return t(reps > 0 ? "vsLastRepsPlus" : "vsLastRepsMinus", { reps: Math.abs(reps) });
  return mode === "reps" ? null : t("vsLastSame");
}

/**
 * The line height of a value, whatever its size, so nothing moves as it gets a digit more. Not the
 * height of a box around it: when a line is taller than its box, Android shrinks the text to the
 * smallest size there is.
 */
const VALUE_LINE = 84;

/** One value to set: a very large number between round minus and plus buttons. */
function Stepper({
  caption,
  label,
  value,
  canLower,
  canRaise,
  onStep,
}: {
  caption: string;
  label: string;
  value: string;
  canLower: boolean;
  canRaise: boolean;
  onStep: (direction: 1 | -1) => void;
}) {
  const t = useTranslations("Live");
  const { width } = useWindowDimensions();
  const narrow = width < NARROW_WIDTH;
  const size =
    value.length > 4
      ? Math.min(60, width * 0.15)
      : value.length > 3
        ? Math.min(72, width * 0.18)
        : Math.min(88, width * 0.24);
  return (
    <View className={`flex-row items-start justify-between ${narrow ? "gap-1" : "gap-2"}`}>
      <View className="mt-2.5">
        <IconButton
          huge
          variant="secondary"
          icon={Minus}
          label={t("decrease", { label })}
          disabled={!canLower}
          onPress={() => onStep(-1)}
        />
      </View>
      <View className="flex-1 items-center gap-1">
        <View className="w-full items-center">
          <SpokenText
            accessibilityLabel={`${label}: ${value}`}
            numberOfLines={1}
            adjustsFontSizeToFit
            // Sized by the screen, not by the text setting: it is as big as it can be.
            allowFontScaling={false}
            style={[tabular, { fontSize: size, lineHeight: VALUE_LINE }]}
            className="text-center font-bold tracking-tighter text-foreground"
          >
            {value}
          </SpokenText>
        </View>
        <Text className="text-center text-base leading-tight text-muted-foreground">{caption}</Text>
      </View>
      <View className="mt-2.5">
        <IconButton
          huge
          variant="secondary"
          icon={Plus}
          label={t("increase", { label })}
          disabled={!canRaise}
          onPress={() => onStep(1)}
        />
      </View>
    </View>
  );
}
