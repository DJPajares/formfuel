import { isMuscle, type SwapOption } from "@formfuel/shared";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import type { LiveExercise } from "../../lib/live-model";
import { Button } from "../button";
import { Sheet, SheetBody } from "../sheet";

/** Picks an exercise to do instead of the planned one, for this workout only (PRD §9.1). */
export function SwapSheet({
  exercise,
  onPick,
  onClose,
}: {
  exercise: LiveExercise;
  /** Null goes back to the plan's exercise. */
  onPick: (option: SwapOption | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Live");
  const tMuscle = useTranslations("Muscles");
  const { planned, swap } = exercise;
  return (
    <Sheet
      title={t("swapTitle", { name: planned.name })}
      description={t("swapDescription")}
      closeLabel={t("swapClose")}
      onClose={onClose}
    >
      <SheetBody>
        {swap && (
          <View className="flex-row">
            <Button
              variant="secondary"
              label={t("swapBack", { name: planned.name })}
              onPress={() => onPick(null)}
            />
          </View>
        )}
        {planned.alternatives.length === 0 && (
          <Text className="py-4 text-base text-muted-foreground">{t("swapNone")}</Text>
        )}
        {planned.alternatives.map((option) => {
          const picked = option.id === swap?.id;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected: picked }}
              onPress={() => onPick(option)}
              className={`min-h-14 justify-center gap-0.5 rounded-xl border px-4 py-3 active:opacity-80 ${
                picked ? "border-primary bg-primary/10" : "border-border"
              }`}
            >
              <Text className="text-base font-semibold text-foreground">{option.name}</Text>
              <Text className="text-sm text-muted-foreground">
                {option.primaryMuscles
                  .map((muscle) => (isMuscle(muscle) ? tMuscle(muscle) : muscle))
                  .join(", ")}
              </Text>
            </Pressable>
          );
        })}
      </SheetBody>
    </Sheet>
  );
}
