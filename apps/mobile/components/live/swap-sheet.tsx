import { type GymRecord, isMuscle, statusAt, type SwapOption } from "@formfuel/shared";
import { useState } from "react";
import { Switch, View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { type Availability, sortByGym } from "../../lib/availability";
import type { LiveExercise } from "../../lib/live-model";
import { AvailableAtText } from "../available-at";
import { Button } from "../button";
import { useColors } from "../colors";
import { MuscleThumb } from "../muscle-figure";
import { Sheet, SheetBody } from "../sheet";

/** Picks an exercise to do instead of the planned one, for this workout only (PRD §9.1). */
export function SwapSheet({
  exercise,
  availability,
  gym,
  onPick,
  onClose,
}: {
  exercise: LiveExercise;
  availability: Availability | undefined;
  /** Where the client trains now, when that is known. */
  gym: GymRecord | null;
  /**
   * Null goes back to the plan's exercise. `notHere`: remember that the exercise swapped out isn't
   * at this gym.
   */
  onPick: (option: SwapOption | null, notHere: boolean) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Live");
  const tMuscle = useTranslations("Muscles");
  const tAvailable = useTranslations("AvailableAt");
  const colors = useColors();
  const { planned, swap } = exercise;
  const statusOf = (id: string) => statusAt(availability?.of(id), gym?.id ?? null);
  const asks = gym !== null && planned.alternatives.length > 0 && statusOf(exercise.id) !== "no";
  const [notHere, setNotHere] = useState(true);
  return (
    <Sheet
      title={t("swapTitle", { name: planned.name })}
      description={t("swapDescription")}
      closeLabel={t("swapClose")}
      onClose={onClose}
    >
      <SheetBody>
        {/* First, so it is seen before an exercise is tapped. */}
        {asks && (
          <View className="min-h-14 flex-row items-center gap-3 rounded-xl bg-secondary px-4 py-2">
            <Text className="flex-1 text-base text-secondary-foreground">
              {tAvailable("rememberNotHere", { name: exercise.name, gym: gym.name })}
            </Text>
            <Switch
              accessibilityLabel={tAvailable("rememberNotHere", {
                name: exercise.name,
                gym: gym.name,
              })}
              value={notHere}
              onValueChange={setNotHere}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.foreground}
            />
          </View>
        )}
        {swap && (
          <View className="flex-row">
            <Button
              variant="secondary"
              label={t("swapBack", { name: planned.name })}
              onPress={() => onPick(null, false)}
            />
          </View>
        )}
        {planned.alternatives.length === 0 && (
          <Text className="py-4 text-base text-muted-foreground">{t("swapNone")}</Text>
        )}
        {sortByGym(planned.alternatives, availability, gym).map((option) => {
          const picked = option.id === swap?.id;
          const status = statusOf(option.id);
          return (
            <Press
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected: picked }}
              onPress={() => onPick(option, asks && notHere)}
              className={`min-h-14 flex-row items-center gap-3 rounded-xl border px-3 py-2 active:opacity-80 ${
                picked ? "border-primary bg-primary/10" : "border-border"
              }`}
            >
              <MuscleThumb exercise={option} />
              <View className="flex-1 gap-0.5">
                <Text className="text-base font-semibold text-foreground">{option.name}</Text>
                <Text className="text-sm text-muted-foreground">
                  {option.primaryMuscles
                    .map((muscle) => (isMuscle(muscle) ? tMuscle(muscle) : muscle))
                    .join(", ")}
                </Text>
                {gym && status !== "unknown" ? (
                  <Text className={`text-sm ${status === "yes" ? "text-primary" : "text-warning"}`}>
                    {tAvailable(status === "yes" ? "availableHere" : "notHere", { gym: gym.name })}
                  </Text>
                ) : (
                  <AvailableAtText availability={availability} exerciseId={option.id} />
                )}
              </View>
            </Press>
          );
        })}
      </SheetBody>
    </Sheet>
  );
}
