import { Text, TextInput, type TextInputProps, View } from "react-native";

export const INPUT =
  "min-h-12 rounded-xl border border-input px-4 text-base text-foreground placeholder:text-muted-foreground";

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
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      className="text-sm text-danger"
    >
      {children}
    </Text>
  );
}
