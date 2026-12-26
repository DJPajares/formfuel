import { type GymRecord, isMuscle, statusAt, type SwapOption } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { type Availability, sortByGym } from "../../lib/availability";
import type { LiveExercise } from "../../lib/live-model";
import { AvailableAtText } from "../available-at";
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
  /** Null goes back to the plan's exercise. */
  onPick: (option: SwapOption | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Live");
  const tMuscle = useTranslations("Muscles");
  const tAvailable = useTranslations("AvailableAt");
  const colors = useColors();
  const { planned, swap } = exercise;
  const statusOf = (id: string) => statusAt(availability?.of(id), gym?.id ?? null);
  return (
    <Sheet
      title={t("swapTitle", { name: planned.name })}
      description={t("swapDescription")}
      closeLabel={t("swapClose")}
      onClose={onClose}
    >
      <SheetBody>
        {swap && (
          <Press
            accessibilityRole="button"
            onPress={() => onPick(null)}
            className="min-h-14 justify-center rounded-3xl bg-surface px-4 py-3 active:opacity-80"
          >
            <Text className="text-base font-medium text-foreground">
              {t("swapBack", { name: planned.name })}
            </Text>
          </Press>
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
              onPress={() => onPick(option)}
              className={`min-h-14 flex-row items-center gap-3 rounded-3xl p-2.5 pr-4 active:opacity-80 ${
                picked ? "bg-primary/15" : "bg-surface"
              }`}
            >
              <MuscleThumb exercise={option} />
              <View className="flex-1 gap-0.5">
                <Text
                  className={`text-base font-semibold ${picked ? "text-primary" : "text-foreground"}`}
                >
                  {option.name}
                </Text>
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
              {picked && <Check size={20} color={colors.primary} style={{ flexShrink: 0 }} />}
            </Press>
          );
        })}
      </SheetBody>
    </Sheet>
  );
}
