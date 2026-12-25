import type { ComponentProps } from "react";
import { View } from "react-native";
import { Text, TextInput } from "./text";
import { SpokenText } from "./spoken-text";

// With a line height, iOS draws typed text below the middle of the field; 0 there means none.
const BOX =
  "min-h-12 rounded-xl border px-4 dark:bg-input/30 text-base text-foreground ios:leading-[0px]";
export const INPUT = `${BOX} border-input`;
export const INVALID_INPUT = `${BOX} border-danger`;

/** A text input under its label. */
export function Field({
  label,
  invalid = false,
  ...input
}: { label: string; invalid?: boolean } & ComponentProps<typeof TextInput>) {
  return (
    <View className="flex-1 gap-2">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        className={invalid ? INVALID_INPUT : INPUT}
        {...input}
      />
    </View>
  );
}

export function FieldError({ children }: { children: string }) {
  return (
    <SpokenText urgent className="text-sm text-danger">
      {children}
    </SpokenText>
  );
}
