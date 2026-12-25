import { ScrollView } from "react-native";
import { Text } from "./text";
import { Press } from "./press";

/** Options in one line that scrolls sideways, one of them on. */
export function ChipRow<T extends string | null>({
  label,
  options,
  value,
  soft = false,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  /** Quieter, for a second row under another one. */
  soft?: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <ScrollView
      horizontal
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      // To the edges of a phone, with its first option in line with the page.
      className="-mx-4 grow-0 md:mx-0"
      contentContainerClassName="gap-1.5 px-4 md:px-0"
    >
      {options.map(({ value: option, label: name }) => {
        const on = option === value;
        const box = !on
          ? "border-border bg-background dark:border-input dark:bg-input/30"
          : soft
            ? "border-primary/40 bg-primary/15"
            : "border-primary bg-primary";
        const text = !on
          ? soft
            ? "text-muted-foreground"
            : "text-foreground"
          : soft
            ? "text-primary"
            : "text-primary-foreground";
        return (
          <Press
            key={option ?? ""}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(option)}
            className={`h-11 justify-center rounded-full border px-4 active:opacity-80 ${box}`}
          >
            <Text className={`text-sm font-semibold ${text}`}>{name}</Text>
          </Press>
        );
      })}
    </ScrollView>
  );
}
