import {
  estimateDayMinutes,
  insertExercises,
  lightestMuscleGroup,
  MUSCLE_GROUPS,
  muscleSetsOf,
  newExerciseEntry,
  type PlanDraft,
  type PlanExerciseDraft,
  setsCoverOneWeek,
  suggestedExerciseFor,
  WEEKLY_SETS_BAND,
  weeklySetsState,
  WORKOUT_LIMITS,
} from "@formfuel/shared";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Fill } from "../motion";
import { Button } from "../button";
import { Press } from "../press";
import { Sheet, SheetBody } from "../sheet";
import { usePlanEditing } from "./plan-context";

/** Bars fill to this many sets a week. */
const WEEK_SCALE = 24;
/** And to this many minutes. */
const MINUTES_SCALE = 90;

function useMuscleSets() {
  const { draft } = usePlanEditing();
  const weekly = setsCoverOneWeek(draft.days.length, draft.weeklyTarget);
  const sets = muscleSetsOf(draft);
  const most = Math.max(WEEK_SCALE, ...MUSCLE_GROUPS.map((group) => sets[group]));
  return { draft, weekly, sets, scale: weekly ? WEEK_SCALE : most };
}

/** Hard sets per muscle group, each week or across a plan too long for one (PRD §6.1). */
export function MuscleOverview({
  dayId,
  onAdded,
}: {
  /** The open workout, which the suggested exercise goes into. */
  dayId: string;
  onAdded?: () => void;
}) {
  const t = useTranslations("Plan");
  const tGroup = useTranslations("MuscleGroups");
  const { draft, weekly, sets, scale } = useMuscleSets();
  const { days, weeklyTarget } = draft;
  return (
    <>
      <View className="gap-3.5 rounded-3xl border border-border bg-card p-5">
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
          <Text accessibilityRole="header" className="text-base font-bold text-card-foreground">
            {t(weekly ? "weekHeading" : "planHeading")}
          </Text>
          <Text className="text-xs text-muted-foreground">
            {!weekly
              ? t("planBasis", { count: days.length })
              : weeklyTarget === null
                ? t("weekBasisPass")
                : t("weekBasisTarget", { count: weeklyTarget })}
          </Text>
        </View>
        {MUSCLE_GROUPS.map((group) => {
          const state = weekly ? weeklySetsState(sets[group]) : "sets";
          return (
            <Bar
              key={group}
              name={tGroup(group)}
              share={sets[group] / scale}
              low={state === "low"}
              value={t(state, { sets: sets[group] })}
            />
          );
        })}
        <Text className="text-sm text-muted-foreground">
          {t(weekly ? "weekExplain" : "planExplain", WEEKLY_SETS_BAND)}
        </Text>
        {weekly && hasExercises(draft) && <LightGroupTip dayId={dayId} onAdded={onAdded} />}
      </View>
      <View className="gap-3 rounded-3xl border border-border bg-card p-5">
        <Text accessibilityRole="header" className="text-base font-bold text-card-foreground">
          {t("sessionLengthHeading")}
        </Text>
        {days.map((day) => {
          const minutes = estimateDayMinutes(day.exercises);
          return (
            <Bar
              key={day.clientId}
              name={day.title.trim() || t("untitledDay")}
              share={minutes / MINUTES_SCALE}
              value={t("durationShort", { minutes })}
            />
          );
        })}
      </View>
    </>
  );
}

function Bar({
  name,
  share,
  low = false,
  value,
}: {
  name: string;
  share: number;
  low?: boolean;
  value: string;
}) {
  return (
    <View accessible className="flex-row items-center gap-2.5">
      <Text numberOfLines={1} className="w-22 text-sm font-semibold text-card-foreground">
        {name}
      </Text>
      <View className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-raised">
        <Fill share={Math.min(1, share)} className={low ? "bg-warning" : "bg-primary"} />
      </View>
      <Text className={`w-18 text-right text-xs ${low ? "text-warning" : "text-muted-foreground"}`}>
        {value}
      </Text>
    </View>
  );
}

const hasExercises = ({ days }: PlanDraft) => days.some(({ exercises }) => exercises.length > 0);

/** The same numbers as small upright bars, where there is no room beside the workout. */
export function MuscleStrip({ dayId }: { dayId: string }) {
  const t = useTranslations("Plan");
  const tGroup = useTranslations("MuscleGroups");
  const { draft, weekly, sets, scale } = useMuscleSets();
  const [open, setOpen] = useState(false);
  const judged = weekly && hasExercises(draft);
  const light = judged ? lightestMuscleGroup(sets) : null;
  const high = MUSCLE_GROUPS.find((group) => weeklySetsState(sets[group]) === "high");
  const summary = !hasExercises(draft)
    ? t(weekly ? "weekStripEmpty" : "planStripEmpty")
    : !weekly
      ? t("planStripHint")
      : light
        ? t("weekStripLight", { group: tGroup(light) })
        : high
          ? t("weekStripHigh", { group: tGroup(high) })
          : t("weekStripBalanced");
  return (
    <>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${t(weekly ? "weekStripHeading" : "planStripHeading")}: ${summary}`}
        onPress={() => setOpen(true)}
        className="flex-row items-end gap-2 rounded-2xl border border-border bg-card p-3 active:opacity-80"
      >
        <View className="mr-1 w-20 self-center md:w-36">
          <Text className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
            {t(weekly ? "weekStripHeading" : "planStripHeading")}
          </Text>
          <Text className={`text-sm font-semibold ${light ? "text-warning" : "text-foreground"}`}>
            {summary}
          </Text>
        </View>
        {MUSCLE_GROUPS.map((group) => {
          const low = judged && weeklySetsState(sets[group]) === "low";
          return (
            <View key={group} className="flex-1 items-center gap-1">
              <View className="h-8 w-full max-w-6 justify-end overflow-hidden rounded-md bg-surface-raised">
                <View
                  className={`rounded-md ${low ? "bg-warning" : "bg-primary"}`}
                  style={{ height: `${Math.min(100, (sets[group] / scale) * 100)}%` }}
                />
              </View>
              {/* Too narrow for larger text; the panel it opens has the names in full. */}
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.1}
                className="text-[9px] text-muted-foreground"
              >
                {tGroup(`${group}Short`)}
              </Text>
            </View>
          );
        })}
      </Press>
      {open && (
        <Sheet
          title={t(weekly ? "weekStripHeading" : "planStripHeading")}
          closeLabel={t("closeWeekSheet")}
          onClose={() => setOpen(false)}
        >
          <SheetBody>
            <MuscleOverview dayId={dayId} onAdded={() => setOpen(false)} />
          </SheetBody>
        </Sheet>
      )}
    </>
  );
}

const withExercises = (
  plan: PlanDraft,
  dayId: string,
  update: (exercises: PlanExerciseDraft[]) => PlanExerciseDraft[],
): PlanDraft => ({
  ...plan,
  days: plan.days.map((day) =>
    day.clientId === dayId ? { ...day, exercises: update(day.exercises) } : day,
  ),
});

/** An exercise for the lightest muscle group, added to the open workout with a tap. */
function LightGroupTip({ dayId, onAdded }: { dayId: string; onAdded?: () => void }) {
  const t = useTranslations("Plan");
  const tGroup = useTranslations("MuscleGroups");
  const { draft, library, change, say } = usePlanEditing();
  const group = lightestMuscleGroup(muscleSetsOf(draft));
  const day = draft.days.find(({ clientId }) => clientId === dayId);
  const room = day && day.exercises.length < WORKOUT_LIMITS.exercises;
  const pick = group && room && suggestedExerciseFor(group, library.exercises, day.exercises);
  if (!pick || !day) return null;
  const names = { exercise: pick.name, day: day.title.trim() || t("untitledDay") };

  const add = () => {
    const entry = newExerciseEntry(pick);
    // Into its section, not after the cool-down.
    change((plan) => withExercises(plan, dayId, (list) => insertExercises(list, [entry])));
    onAdded?.();
    say({
      text: t("tipAdded", names),
      undo: () => {
        change((plan) =>
          withExercises(plan, dayId, (list) => list.filter(({ id }) => id !== entry.id)),
        );
        say(null);
      },
    });
  };

  return (
    <View className="gap-3 rounded-xl bg-primary/10 p-3">
      <Text className="text-base text-card-foreground md:text-sm">
        {t("tip", { group: tGroup(group), ...names })}
      </Text>
      <View className="flex-row">
        <Button small icon={Plus} label={t("tipAdd", names)} onPress={add} />
      </View>
    </View>
  );
}
