import type { LucideIcon } from "lucide-react-native";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { type KeyboardTypeOptions, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { useColors } from "../colors";

/** A value to type, between a − and a + for one thumb. */
export function StepField({
  heading,
  label,
  value,
  keyboard,
  canLower = true,
  canRaise = true,
  onText,
  onStep,
}: {
  heading: string;
  /** What it is, for a screen reader. */
  label: string;
  value: string;
  keyboard: KeyboardTypeOptions;
  canLower?: boolean;
  canRaise?: boolean;
  /** As typed so far; `done` once they leave the field. Returns the value it now stands for. */
  onText: (text: string, done: boolean) => string;
  onStep: (direction: -1 | 1) => void;
}) {
  const t = useTranslations("Editor");
  // What is being typed stays as it is; the clean value shows once they are done. When the value
  // changes otherwise meanwhile, such as from a preset, that wins over what was typed.
  const [typed, setTyped] = useState<{ text: string; value: string } | null>(null);
  const text = typed?.value === value ? typed.text : null;
  const step = (direction: -1 | 1) => () => {
    setTyped(null);
    onStep(direction);
  };
  return (
    <View className="flex-1 gap-1">
      <Text className="text-sm font-medium text-muted-foreground">{heading}</Text>
      <View className="flex-row items-center rounded-xl border border-input bg-background">
        <Step icon={Minus} label={t("stepDown", { label })} on={canLower} go={step(-1)} />
        <TextInput
          accessibilityLabel={label}
          value={text ?? value}
          placeholder="–"
          keyboardType={keyboard}
          returnKeyType="done"
          selectTextOnFocus
          onChangeText={(raw) => {
            setTyped({ text: raw, value: onText(raw, false) });
          }}
          onBlur={() => {
            if (text !== null) onText(text, true);
            setTyped(null);
          }}
          className="min-h-12 min-w-0 flex-1 p-0 text-center text-lg font-bold text-foreground ios:leading-[0px] placeholder:text-muted-foreground"
        />
        <Step icon={Plus} label={t("stepUp", { label })} on={canRaise} go={step(1)} />
      </View>
    </View>
  );
}

function Step({
  icon: Icon,
  label,
  on,
  go,
}: {
  icon: LucideIcon;
  label: string;
  on: boolean;
  go: () => void;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !on }}
      disabled={!on}
      onPress={go}
      className={`size-12 items-center justify-center active:opacity-80 ${on ? "" : "opacity-40"}`}
    >
      <Icon size={20} color={colors.foreground} />
    </Press>
  );
}
