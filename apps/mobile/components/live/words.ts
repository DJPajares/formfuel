import {
  formatDuration,
  KG_PER_LB,
  type LoadUnit,
  type SetValues,
  toDisplayLoad,
  type TrackingMode,
} from "@formfuel/shared";
import { useFormatter, useTranslations } from "use-intl";
import type { LiveExercise, LiveSet } from "../../lib/live-model";

const pad = (value: number) => String(value).padStart(2, "0");

/** "1:30" for 90 seconds, "1:05:00" from an hour. */
export function clock(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}`
    : `${minutes}:${pad(seconds % 60)}`;
}

/** How sets, loads and volumes read in the person's unit. Loads stay kilograms until here. */
export function useWords(unit: LoadUnit) {
  const t = useTranslations("Live");
  const tUnits = useTranslations("Units");
  const format = useFormatter();

  const number = (value: number) => format.number(value, { maximumFractionDigits: 1 });
  const inUnit = (value: number) => tUnits(unit, { value: number(value) });
  const load = (kg: number) => inUnit(toDisplayLoad(kg, unit));
  const setName = (set: LiveSet) =>
    set.planned.setType === "warmup"
      ? t("warmup")
      : t(set.planned.setType === "drop" ? "dropSet" : "setNumber", { number: set.number ?? 0 });
  return {
    number,
    /** An amount that is already in the person's unit. */
    inUnit,
    load,
    volume: (kg: number) => inUnit(Math.round(unit === "kg" ? kg : kg / KG_PER_LB)),
    setName,
    /** The set's name with its superset tag in front: "A1 · Set 2". */
    taggedSet: (exercise: LiveExercise, set: LiveSet) =>
      exercise.tag ? t("taggedSet", { tag: exercise.tag, set: setName(set) }) : setName(set),
    /** A time, reps only, or load × reps, by how the exercise is tracked. */
    reading: (mode: TrackingMode, values: SetValues) =>
      mode === "duration"
        ? formatDuration(values.durationSeconds ?? 0)
        : mode === "reps" || values.loadKg <= 0
          ? t("prRepsValue", { reps: values.reps })
          : t("prSet", { load: load(values.loadKg), reps: values.reps }),
  };
}
export type Words = ReturnType<typeof useWords>;
