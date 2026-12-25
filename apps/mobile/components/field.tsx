import { Text, TextInput, type TextInputProps, View } from "react-native";
import { SpokenText } from "./spoken-text";

// With a line height, iOS draws typed text below the middle of the field; 0 there means none.
export const INPUT =
  "min-h-12 rounded-xl border border-input px-4 text-base text-foreground ios:leading-[0px] placeholder:text-muted-foreground";

/** A text input under its label. */
export function Field({
  label,
  invalid = false,
  ...input
}: { label: string; invalid?: boolean } & TextInputProps) {
  return (
    <View className="flex-1 gap-2">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        className={`${INPUT} ${invalid ? "border-danger" : ""}`}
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
