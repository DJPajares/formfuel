import { estimateDayMinutes, type PlanDayDraft } from "@formfuel/shared";
import Plus from "lucide-react-native/icons/plus";
import { ScrollView, View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { useColors } from "../colors";
import { Press } from "../press";
import { ScrollShadow, useScrollShadow } from "../scroll-shadow";

type Props = {
  days: readonly PlanDayDraft[];
  activeId: string;
  canAdd: boolean;
  onSelect: (dayId: string) => void;
  onAdd: () => void;
};

/** The plan's workouts in order, as a list beside the open one on wide screens. */
export function WorkoutList({ days, activeId, canAdd, onSelect, onAdd }: Props) {
  const t = useTranslations("Plan");
  const format = useFormatter();
  const colors = useColors();
  return (
    <View className="gap-1">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2 px-1 pb-1.5">
        <Text accessibilityRole="header" className="text-sm font-bold text-muted-foreground">
          {t("workouts")}
        </Text>
        <Text className="text-xs text-muted-foreground">{t("workoutsOrderHint")}</Text>
      </View>
      {days.map((day, index) => {
        const on = day.clientId === activeId;
        return (
          <Press
            key={day.clientId}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(day.clientId)}
            className={`flex-row items-center gap-3 rounded-xl border px-2.5 py-2 active:opacity-80 ${
              on ? "border-primary/50 bg-card" : "border-transparent"
            }`}
          >
            <View
              className={`size-7 items-center justify-center rounded-lg ${on ? "bg-primary" : "bg-surface-raised"}`}
            >
              <Text
                className={`text-sm font-semibold ${on ? "text-primary-foreground" : "text-muted-foreground"}`}
              >
                {format.number(index + 1)}
              </Text>
            </View>
            <View className="flex-1">
              <Text numberOfLines={1} className="text-sm font-semibold text-foreground">
                {day.title || t("untitledDay")}
              </Text>
              <Text numberOfLines={1} className="text-sm text-muted-foreground">
                {day.exercises.length === 0
                  ? t("dayEmpty")
                  : t("workoutListMeta", {
                      exercises: day.exercises.length,
                      minutes: estimateDayMinutes(day.exercises),
                    })}
              </Text>
            </View>
          </Press>
        );
      })}
      {canAdd && (
        <Press
          accessibilityRole="button"
          onPress={onAdd}
          className="mt-1 h-11 flex-row items-center justify-center gap-2 rounded-xl border border-dashed border-border active:opacity-80"
        >
          <Plus size={16} color={colors["muted-foreground"]} />
          <Text className="text-sm font-semibold text-muted-foreground">{t("addWorkout")}</Text>
        </Press>
      )}
    </View>
  );
}

/** The plan's workouts as tabs above the open one, on phones and tablets. */
export function WorkoutTabs({ days, activeId, canAdd, onSelect, onAdd }: Props) {
  const t = useTranslations("Plan");
  const format = useFormatter();
  const colors = useColors();
  const shadow = useScrollShadow("horizontal");
  return (
    <View className="flex-row items-center gap-2">
      <ScrollShadow shadow={shadow} orientation="horizontal" size={24} className="flex-1">
        <ScrollView
          horizontal
          {...shadow.scrollProps}
          accessibilityRole="tablist"
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-1.5"
        >
          {days.map((day, index) => {
            const on = day.clientId === activeId;
            return (
              <Press
                key={day.clientId}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => onSelect(day.clientId)}
                className={`h-12 max-w-48 flex-row items-center gap-2 rounded-xl border px-3.5 active:opacity-80 ${
                  on ? "border-primary bg-primary/10" : "border-border bg-card"
                }`}
              >
                <Text className="text-xs font-semibold text-muted-foreground">
                  {format.number(index + 1)}
                </Text>
                <Text
                  numberOfLines={1}
                  className={`shrink text-sm font-semibold ${on ? "text-foreground" : "text-muted-foreground"}`}
                >
                  {day.title || t("untitledDay")}
                </Text>
              </Press>
            );
          })}
        </ScrollView>
      </ScrollShadow>
      {canAdd && (
        <Press
          accessibilityRole="button"
          accessibilityLabel={t("addWorkout")}
          onPress={onAdd}
          className="size-12 items-center justify-center rounded-xl border border-dashed border-border active:opacity-80"
        >
          <Plus size={20} color={colors["muted-foreground"]} />
        </Press>
      )}
    </View>
  );
}
