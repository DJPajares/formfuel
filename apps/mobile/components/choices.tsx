import type { LucideIcon } from "lucide-react-native";
import { Text, View } from "react-native";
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
