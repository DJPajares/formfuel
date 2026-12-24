import {
  MUSCLE_GROUPS,
  muscleSetsOf,
  type PlanDraft,
  setsCoverOneWeek,
  WEEKLY_SETS_BAND,
  weeklySetsState,
} from "@formfuel/shared";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Section } from "../section";

/** Bars fill to this many sets a week. */
const WEEK_SCALE = 24;

/** Hard sets per muscle group, each week or across a plan too long for one (PRD §6.1). */
export function MuscleOverview({ draft }: { draft: PlanDraft }) {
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
    </Section>
  );
}
