import {
  DESCRIPTION_MAX,
  duplicateDayDraft,
  estimateDayMinutes,
  hardSetCount,
  PLAN_DAYS_MAX,
  type PlanDayDraft,
  restoreDay,
} from "@formfuel/shared";
import { router, useLocalSearchParams } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import Copy from "lucide-react-native/icons/copy";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { IconButton } from "../../../components/button";
import { SaveStatus, SaveWarning } from "../../../components/editor/save-status";
import { WorkoutEditor } from "../../../components/editor/workout-editor";
import { INPUT, INVALID_INPUT } from "../../../components/field";
import { usePlanEditing } from "../../../components/plans/plan-context";
import { Screen } from "../../../components/screen";
import { useUnit } from "../../../lib/exercises";

/** One workout of a plan. */
export default function PlanDayScreen() {
  const t = useTranslations("PlanWorkout");
  const tPlan = useTranslations("Plan");
  const tEditor = useTranslations("Editor");
  const { planId, dayId } = useLocalSearchParams<{ planId: string; dayId: string }>();
  const { draft, library, state, version, change, save, say } = usePlanEditing();
  const unit = useUnit();
  /** Deleted here: it still shows while the page closes. */
  const [removed, setRemoved] = useState<{ day: PlanDayDraft; index: number } | null>(null);
  const found = draft.days.findIndex((other) => other.clientId === dayId);
  const { day, index } = removed ?? { day: draft.days[found], index: found };

  const leave = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: "/plans/[planId]", params: { planId } });
  const back = <IconButton icon={ChevronLeft} label={t("back")} onPress={leave} />;
  if (!day) {
    return (
      <Screen>
        <View className="flex-row">{back}</View>
        <Text className="text-base text-muted-foreground">{t("missing")}</Text>
      </Screen>
    );
  }

  const title = day.title.trim() || tPlan("untitledDay");
  const changeDay = (updater: (day: PlanDayDraft) => PlanDayDraft) =>
    change((plan) => ({
      ...plan,
      days: plan.days.map((other) => (other.clientId === dayId ? updater(other) : other)),
    }));

  function duplicate(source: PlanDayDraft) {
    const copy = duplicateDayDraft(source, tPlan("copyTitle", { title }).slice(0, 120));
    change((plan) => restoreDay(plan, copy, index + 1));
    say({ text: t("copied", { title: copy.title }) });
    leave();
  }

  function remove(gone: PlanDayDraft) {
    setRemoved({ day: gone, index });
    change((plan) => ({
      ...plan,
      days: plan.days.filter((other) => other.clientId !== gone.clientId),
    }));
    say({
      text: t("deleted", { title }),
      undo: () => {
        change((plan) => restoreDay(plan, gone, index));
        say({ text: t("putBack", { title }) });
      },
    });
    leave();
  }

  return (
    <WorkoutEditor
      key={version}
      header={
        <>
          <View className="flex-row items-center gap-2">
            {back}
            <View className="flex-1">
              <Text accessibilityRole="header" className="text-lg font-bold text-foreground">
                {t("position", {
                  position: index + 1,
                  total: Math.max(index + 1, draft.days.length),
                })}
              </Text>
              <SaveStatus state={state} />
            </View>
            <IconButton
              icon={Copy}
              label={t("duplicate")}
              disabled={draft.days.length >= PLAN_DAYS_MAX}
              onPress={() => duplicate(day)}
            />
            <IconButton icon={Trash2} label={t("delete")} onPress={() => remove(day)} />
          </View>
          <View className="gap-2">
            <TextInput
              accessibilityLabel={t("titleLabel")}
              placeholder={t("titleLabel")}
              value={day.title}
              maxLength={120}
              returnKeyType="done"
              onChangeText={(text) => changeDay((last) => ({ ...last, title: text }))}
              className={`${day.title.trim() ? INPUT : INVALID_INPUT} py-3 text-xl font-bold`}
            />
            <TextInput
              accessibilityLabel={t("descriptionLabel")}
              placeholder={t("descriptionLabel")}
              value={day.description}
              maxLength={DESCRIPTION_MAX}
              multiline
              onChangeText={(text) => changeDay((last) => ({ ...last, description: text }))}
              className={`${INPUT} py-3`}
            />
            <Text className="text-sm text-muted-foreground">
              {tEditor("stats", {
                exercises: day.exercises.length,
                sets: hardSetCount(day.exercises),
                minutes: estimateDayMinutes(day.exercises),
              })}
            </Text>
          </View>
        </>
      }
      warning={<SaveWarning state={state} onRetry={() => void save()} />}
      exercises={day.exercises}
      library={library}
      unit={unit}
      clientId={null}
      update={(updater) => changeDay((last) => ({ ...last, exercises: updater(last.exercises) }))}
    />
  );
}
