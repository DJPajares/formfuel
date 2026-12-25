import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";
import { Text } from "./text";
import { Press } from "./press";
import { useColors } from "./colors";

/** A row of options, one of which is on. */
export function Choices<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string; accessibilityLabel?: string; icon?: LucideIcon }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row gap-2">
      {options.map(({ value: option, label: name, accessibilityLabel, icon: Icon }) => {
        const on = option === value;
        return (
          <Press
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={accessibilityLabel ?? name}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(option)}
            className={`min-h-12 flex-1 flex-row items-center justify-center gap-2 rounded-xl border px-2 py-2 active:opacity-80 ${
              on ? "border-primary bg-primary/15" : "border-border"
            }`}
          >
            {Icon && <Icon size={18} color={on ? colors.primary : colors["muted-foreground"]} />}
            <Text
              className={`shrink text-center text-base font-semibold ${
                on ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              {name}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

/** A setting with a few options in one rounded bar. */
export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="flex-row gap-1 rounded-full border border-border bg-background p-1"
    >
      {options.map(({ value: option, label: name }) => {
        const on = option === value;
        return (
          <Press
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(option)}
            className={`min-h-11 flex-1 items-center justify-center rounded-full px-2 active:opacity-80 ${
              on ? "bg-primary" : ""
            }`}
          >
            <Text
              numberOfLines={1}
              className={`text-base font-semibold ${
                on ? "text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              {name}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}
