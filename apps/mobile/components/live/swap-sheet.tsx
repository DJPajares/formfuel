import { isMuscle, type SwapOption } from "@formfuel/shared";
import X from "lucide-react-native/icons/x";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import type { LiveExercise } from "../../lib/live-model";
import { Button, IconButton } from "../button";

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
  const insets = useSafeAreaInsets();
  const { planned, swap } = exercise;
  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View className="flex-1 items-center justify-end bg-black/60 md:justify-center">
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={onClose}
          className="absolute inset-0"
        />
        <View
          className="max-h-[85%] w-full max-w-xl gap-3 rounded-t-3xl bg-surface p-4 md:rounded-3xl"
          style={{ paddingBottom: insets.bottom + 16 }}
        >
          <View className="flex-row items-start gap-2">
            <View className="flex-1 gap-1">
              <Text accessibilityRole="header" className="text-xl font-bold text-foreground">
                {t("swapTitle", { name: planned.name })}
              </Text>
              <Text className="text-sm text-muted-foreground">{t("swapDescription")}</Text>
            </View>
            <IconButton icon={X} label={t("swapClose")} onPress={onClose} />
          </View>
          <ScrollView contentContainerClassName="gap-2">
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
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
