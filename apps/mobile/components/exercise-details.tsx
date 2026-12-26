import type { ExerciseOption } from "@formfuel/shared";
import Pencil from "lucide-react-native/icons/pencil";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { deleteExercise } from "../lib/exercises";
import { Button } from "./button";
import { useExerciseWords } from "./editor/words";
import { ExerciseDemo } from "./exercise-demo";
import { FieldError } from "./field";
import { MuscleFigure } from "./muscle-figure";
import { MuscleLists } from "./muscle-zoom";
import { Sheet, SheetBody } from "./sheet";
import { SpokenText } from "./spoken-text";

/** One exercise of the library: its muscles and cues, and changing it when it is the coach's own. */
export function ExerciseDetails({
  exercise,
  onEdit,
  onDeleted,
  onClose,
}: {
  exercise: ExerciseOption;
  onEdit: () => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("Exercises");
  const words = useExerciseWords();
  const { account } = useAccount();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"deleteInUse" | "deleteFailed" | null>(null);
  const { id, name, category, equipment, primaryMuscles, secondaryMuscles, defaultCues } = exercise;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      if ((await deleteExercise(account.id, id)) === "ok") return onDeleted();
      setError("deleteInUse");
      setAsking(false);
    } catch {
      setError("deleteFailed");
    }
    setBusy(false);
  }

  return (
    <Sheet
      title={name}
      description={[
        words.category(category),
        words.equipment(equipment),
        ...(exercise.isCustom ? [t("yours")] : []),
      ].join(" · ")}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetBody>
        <ExerciseDemo exercise={exercise} />
        <View className="w-full max-w-xs self-center">
          <View className="aspect-[290/268] w-full overflow-hidden rounded-2xl border border-border bg-background">
            <MuscleFigure large primary={primaryMuscles} secondary={secondaryMuscles} />
          </View>
        </View>
        <MuscleLists primary={primaryMuscles} secondary={secondaryMuscles} />
        <Text accessibilityRole="header" className="text-sm font-semibold text-muted-foreground">
          {t("cues")}
        </Text>
        {defaultCues.length === 0 && (
          <Text className="text-base text-muted-foreground">{t("noCues")}</Text>
        )}
        {defaultCues.map((cue) => (
          <Text
            key={cue}
            className="rounded-xl border border-border px-4 py-3 text-base text-foreground"
          >
            {cue}
          </Text>
        ))}
      </SheetBody>
      {error && <FieldError>{t(error, { name })}</FieldError>}
      {exercise.isCustom &&
        (asking ? (
          <>
            <SpokenText urgent className="text-base font-medium text-foreground">
              {t("deletePrompt", { name })}
            </SpokenText>
            <View className="flex-row gap-3">
              <Button
                variant="outline"
                label={t("keep")}
                disabled={busy}
                onPress={() => {
                  setAsking(false);
                  setError(null);
                }}
              />
              <Button
                variant="danger"
                label={t(busy ? "deleting" : "delete")}
                disabled={busy}
                onPress={() => void remove()}
              />
            </View>
          </>
        ) : (
          <View className="flex-row gap-3">
            <Button
              variant="danger"
              icon={Trash2}
              label={t("delete")}
              onPress={() => {
                setError(null);
                setAsking(true);
              }}
            />
            <Button icon={Pencil} label={t("edit")} onPress={onEdit} />
          </View>
        ))}
    </Sheet>
  );
}
