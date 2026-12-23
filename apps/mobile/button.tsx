import { Pressable, Text } from "react-native";

type Props = {
  label: string;
  accessibilityLabel?: string;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  onPress: () => void;
};

export function Button({
  label,
  accessibilityLabel,
  variant = "primary",
  disabled = false,
  onPress,
}: Props) {
  const primary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-12 flex-1 items-center justify-center rounded-xl px-4 py-3 active:opacity-80 ${
        primary ? "bg-primary" : "bg-secondary"
      } ${disabled ? "opacity-50" : ""}`}
    >
      <Text
        className={`text-center text-base font-semibold ${
          primary ? "text-primary-foreground" : "text-secondary-foreground"
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
