import Play from "lucide-react-native/icons/play";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import type { LiveExercise } from "../../lib/live-model";
import { Button } from "../button";
import { MuscleZoom } from "../muscle-zoom";
import { Sheet, SheetBody } from "../sheet";
import { Text } from "../text";

/** How to do the exercise, on a phone: its muscles, every cue and its demo (PRD §7, §9.1). */
export function CuesSheet({
  exercise: { name, cues, primaryMuscles, secondaryMuscles },
  onPlay,
  onClose,
}: {
  exercise: LiveExercise;
  /** Closes this and plays the demo in the exercise's place. Null without a demo. */
  onPlay: (() => void) | null;
  onClose: () => void;
}) {
  const t = useTranslations("Live");
  const tDemo = useTranslations("ExerciseDemo");
  return (
    <Sheet
      title={name}
      description={t("formCuesDescription")}
      closeLabel={t("cuesClose")}
      onClose={onClose}
    >
      <SheetBody>
        <MuscleZoom
          large
          name={name}
          primary={primaryMuscles}
          secondary={secondaryMuscles}
          className="aspect-[4/3] w-full rounded-3xl bg-surface p-2"
        />
        {cues.map((cue, i) => (
          <View
            key={`${i}:${cue}`}
            accessible
            className="flex-row gap-2.5 rounded-2xl bg-surface p-3.5"
          >
            <Text className="text-base font-semibold text-primary">{i + 1}</Text>
            <Text className="flex-1 text-base text-foreground">{cue}</Text>
          </View>
        ))}
      </SheetBody>
      {onPlay && (
        <View className="flex-row">
          <Button
            solid
            icon={Play}
            label={tDemo("play")}
            accessibilityLabel={tDemo("playFor", { name })}
            onPress={onPlay}
          />
        </View>
      )}
    </Sheet>
  );
}
