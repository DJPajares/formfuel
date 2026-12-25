import X from "lucide-react-native/icons/x";
import { View } from "react-native";
import { TextInput } from "../text";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "../button";
import { INPUT } from "../field";

/** Form cues to edit, and a field that adds one. */
export function CueFields({
  cues,
  onChange,
  typed,
  onType,
  max,
  maxLength,
}: {
  cues: readonly string[];
  onChange: (cues: string[]) => void;
  /** What is in the last field, not added yet. */
  typed: string;
  onType: (typed: string) => void;
  /** How many there can be. */
  max: number;
  maxLength: number;
}) {
  const t = useTranslations("Editor");
  function add() {
    if (!typed.trim()) return;
    onChange([...cues, typed.trim()]);
    onType("");
  }
  return (
    <>
      {cues.map((text, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- cues are plain text in a fixed order
        <View key={index} className="flex-row items-center gap-1">
          <TextInput
            accessibilityLabel={t("cueLabel", { number: index + 1 })}
            value={text}
            multiline
            maxLength={maxLength}
            onChangeText={(next) =>
              onChange(cues.map((cue, i) => (i === index ? next.replaceAll("\n", " ") : cue)))
            }
            className={`${INPUT} flex-1 py-3`}
          />
          <IconButton
            icon={X}
            label={t("removeCue", { number: index + 1 })}
            onPress={() => onChange(cues.filter((_, i) => i !== index))}
          />
        </View>
      ))}
      {cues.length < max && (
        <View className="flex-row items-center gap-2">
          <TextInput
            accessibilityLabel={t("addCue")}
            placeholder={t("addCue")}
            value={typed}
            maxLength={maxLength}
            returnKeyType="done"
            submitBehavior="submit"
            onChangeText={onType}
            onSubmitEditing={add}
            className={`${INPUT} flex-1`}
          />
          <Button fit variant="outline" label={t("add")} disabled={!typed.trim()} onPress={add} />
        </View>
      )}
    </>
  );
}
