import Check from "lucide-react-native/icons/check";
import { View } from "react-native";
import { Text } from "./text";
import { useColors } from "./colors";
import { Press } from "./press";

type Option<T> = { value: T; label: string; accessibilityLabel?: string };

function Chip({
  label,
  accessibilityLabel,
  multi = false,
  on,
  onPress,
}: Omit<Option<unknown>, "value"> & {
  /** Others can be on at the same time. */
  multi?: boolean;
  on: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole={multi ? "checkbox" : "radio"}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      className={`min-h-12 min-w-12 flex-row items-center justify-center gap-1.5 rounded-full border px-4 active:opacity-80 ${
        !on
          ? "border-border bg-background dark:border-input dark:bg-input/30"
          : multi
            ? "border-primary bg-primary/15"
            : "border-primary bg-primary"
      }`}
    >
      {multi && on && <Check size={16} color={colors.primary} />}
      <Text
        className={`text-sm font-semibold ${on && !multi ? "text-primary-foreground" : "text-foreground"}`}
      >
        {label}
      </Text>
    </Press>
  );
}

/** Short options that wrap onto as many lines as they need, at most one of them on. */
export function Chips<T extends string | number | null>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option<T>[];
  /** Undefined when none is on. */
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="flex-row flex-wrap gap-2"
    >
      {options.map(({ value: option, ...chip }) => (
        <Chip
          key={String(option)}
          {...chip}
          on={option === value}
          onPress={() => onChange(option)}
        />
      ))}
    </View>
  );
}

/** Like `Chips`, with any number of them on. */
export function MultiChips<T extends string>({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: readonly Option<T>[];
  values: readonly T[];
  onChange: (values: T[]) => void;
}) {
  return (
    <View accessibilityLabel={label} className="flex-row flex-wrap gap-2">
      {options.map(({ value, ...chip }) => {
        const on = values.includes(value);
        return (
          <Chip
            key={value}
            {...chip}
            multi
            on={on}
            onPress={() => onChange(on ? values.filter((v) => v !== value) : [...values, value])}
          />
        );
      })}
    </View>
  );
}
