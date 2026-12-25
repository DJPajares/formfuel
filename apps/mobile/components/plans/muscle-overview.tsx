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
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "../button";
import { Section } from "../section";
import { usePlanEditing } from "./plan-context";

/** Bars fill to this many sets a week. */
const WEEK_SCALE = 24;

/** Hard sets per muscle group, each week or across a plan too long for one (PRD §6.1). */
export function MuscleOverview() {
  const { draft } = usePlanEditing();
  const t = useTranslations("Plan");
  const tGroup = useTranslations("MuscleGroups");
  const weekly = setsCoverOneWeek(draft.days.length, draft.weeklyTarget);
  const sets = muscleSetsOf(draft);
  const scale = weekly
    ? WEEK_SCALE
    : Math.max(WEEK_SCALE, ...MUSCLE_GROUPS.map((group) => sets[group]));
  return (
    <Section
      title={t(weekly ? "weekHeading" : "planHeading")}
      body={t(weekly ? "weekExplain" : "planExplain", WEEKLY_SETS_BAND)}
    >
      {MUSCLE_GROUPS.map((group) => {
        const state = weekly ? weeklySetsState(sets[group]) : "sets";
        const low = state === "low";
        return (
          <View key={group} accessible className="flex-row items-center gap-3">
            <Text className="w-24 text-base text-card-foreground">{tGroup(group)}</Text>
            <View className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-raised">
              <View
                className={`h-full rounded-full ${low ? "bg-warning" : "bg-primary"}`}
                style={{ width: `${Math.min(100, (sets[group] / scale) * 100)}%` }}
              />
            </View>
            <Text
              className={`w-20 text-right text-sm ${low ? "text-warning" : "text-muted-foreground"}`}
            >
              {t(state, { sets: sets[group] })}
            </Text>
          </View>
        );
      })}
      {weekly && <LightGroupTip />}
    </Section>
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

/** An exercise for the lightest muscle group, added with a tap to the shortest workout. */
function LightGroupTip() {
  const t = useTranslations("Plan");
  const tGroup = useTranslations("MuscleGroups");
  const { draft, library, change, say } = usePlanEditing();
  const group = lightestMuscleGroup(muscleSetsOf(draft));
  const [day] = draft.days
    .filter(({ exercises }) => exercises.length < WORKOUT_LIMITS.exercises)
    .toSorted((a, b) => estimateDayMinutes(a.exercises) - estimateDayMinutes(b.exercises));
  const pick = group && day && suggestedExerciseFor(group, library.exercises, day.exercises);
  if (!pick || !day) return null;
  const names = { exercise: pick.name, day: day.title.trim() || t("untitledDay") };

  const add = () => {
    const entry = newExerciseEntry(pick);
    const { clientId: dayId } = day;
    // Into its section, not after the cool-down.
    change((plan) => withExercises(plan, dayId, (list) => insertExercises(list, [entry])));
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
      <Text className="text-base text-card-foreground">
        {t("tip", { group: tGroup(group), ...names })}
      </Text>
      <View className="flex-row">
        <Button icon={Plus} label={t("tipAdd", names)} onPress={add} />
      </View>
    </View>
  );
}
