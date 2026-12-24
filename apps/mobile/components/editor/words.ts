import {
  type ExerciseOption,
  formatDuration,
  formatRepRange,
  isEquipment,
  isExerciseCategory,
  isMuscle,
  type LoadUnit,
  type PlanExerciseDraft,
  type QuickAddInput,
  type RestMode,
  toDisplayLoad,
} from "@formfuel/shared";
import { useMemo } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate } from "../../lib/dates";
import type { LastTime } from "../../lib/exercises";

/** How exercises, muscles and equipment read. */
export function useExerciseWords() {
  const tMuscle = useTranslations("Muscles");
  const tEquipment = useTranslations("Equipment");
  const tCategory = useTranslations("ExerciseCategories");
  return useMemo(() => {
    const words = {
      muscle: (id: string) => (isMuscle(id) ? tMuscle(id) : id),
      equipment: (id: string) => (isEquipment(id) ? tEquipment(id) : id),
      category: (id: string) => tCategory(isExerciseCategory(id) ? id : "strength"),
    };
    return {
      ...words,
      muscles: (ids: readonly string[]) => ids.map(words.muscle).join(", "),
      /** "Strength · Chest, Triceps · Barbell" */
      about: (exercise: ExerciseOption) =>
        [
          words.category(exercise.category),
          exercise.primaryMuscles.map(words.muscle).join(", "),
          words.equipment(exercise.equipment),
        ].join(" · "),
    };
  }, [tMuscle, tEquipment, tCategory]);
}

/** How a planned exercise reads in short. */
export function usePlanWords() {
  const t = useTranslations("Editor");
  const format = useFormatter();
  /** "90 s", "2 min" or "2:30". */
  const rest = (seconds: number) => {
    if (seconds < 120) return t("restSeconds", { seconds });
    const minutes = Math.floor(seconds / 60);
    const left = seconds % 60;
    return left === 0
      ? t("restMinutes", { minutes })
      : t("restMinSec", { minutes, seconds: format.number(left, { minimumIntegerDigits: 2 }) });
  };
  return {
    rest,
    /** "4 × 6–8", then its effort, rest and other sets. */
    prescription: (item: PlanExerciseDraft, restMode: RestMode) => {
      const working = item.sets.filter((s) => s.setType === "working");
      const main = working.length > 0 ? working : item.sets;
      const first = main[0];
      const timed = first?.targetDurationSeconds != null;
      const extra = (type: "warmup" | "drop") => item.sets.filter((s) => s.setType === type).length;
      return {
        scheme: first
          ? t("scheme", {
              count: main.length,
              reps: timed
                ? formatDuration(first.targetDurationSeconds!)
                : formatRepRange(first.repMin, first.repMax),
            })
          : t("noSets"),
        detail: [
          !timed && first?.targetRir != null && t("rir", { rir: first.targetRir }),
          restMode === "none"
            ? t("noRest")
            : item.restSeconds > 0 &&
              t(item.activeRest ? "restActive" : "rest", { rest: rest(item.restSeconds) }),
          working.length > 0 && extra("warmup") > 0 && t("warmups", { count: extra("warmup") }),
          extra("drop") > 0 && t("drops", { count: extra("drop") }),
        ]
          .filter(Boolean)
          .join(" · "),
      };
    },
    /** The sets typed next to an exercise's name, or null. */
    typed: ({ sets, repMin, repMax, rir }: QuickAddInput) =>
      [
        sets !== null &&
          repMin !== null &&
          repMax !== null &&
          t("scheme", { count: sets, reps: formatRepRange(repMin, repMax) }),
        rir !== null && t("rir", { rir }),
      ]
        .filter(Boolean)
        .join(", ") || null,
  };
}

const same = (values: readonly (number | null)[]) => new Set(values).size === 1;

/** "3 × 10 @ 26 kg on 26 Nov", or each set when they differ. */
export function useLastTimeWords(unit: LoadUnit) {
  const t = useTranslations("Editor");
  const format = useFormatter();
  return (last: LastTime) => {
    const working = last.sets.filter((s) => s.setType === "working");
    const sets = working.length > 0 ? working : last.sets;
    const timed = sets.every((s) => s.durationSeconds != null);
    const at = (reps: string, loadKg: number) =>
      loadKg === 0
        ? reps
        : t("lastAt", {
            reps,
            load: format.number(toDisplayLoad(loadKg, unit), { maximumFractionDigits: 2 }),
            unit,
          });
    const amount = (s: (typeof sets)[number]) =>
      timed ? formatDuration(s.durationSeconds ?? 0) : String(s.reps);
    const first = sets[0]!;
    const amounts = same(sets.map((s) => (timed ? s.durationSeconds : s.reps)))
      ? t("scheme", { count: sets.length, reps: amount(first) })
      : sets.map(amount).join(", ");
    return t("lastTime", {
      sets: timed
        ? amounts
        : same(sets.map((s) => s.loadKg))
          ? at(amounts, first.loadKg)
          : sets.map((s) => at(String(s.reps), s.loadKg)).join(", "),
      date: format.dateTime(calendarDate(last.localDate), {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
    });
  };
}
