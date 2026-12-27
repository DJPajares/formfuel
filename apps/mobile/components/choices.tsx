import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";
import { Text } from "./text";
import { Press } from "./press";
import { useColors } from "./colors";

/** A row of options, one of which is on. */
export function Choices<T extends string | number>({
  strong = false,
  raised = false,
  filled = false,
  label,
  options,
  value,
  onChange,
}: {
  /** Filled, with the one that is on in the main color. */
  strong?: boolean;
  /** On a sheet, whose own color is the usual one of a strong option that is off. */
  raised?: boolean;
  /** Without outlines: the one that is on is the only light or dark one. */
  filled?: boolean;
  label: string;
  options: readonly {
    value: T;
    label: string;
    accessibilityLabel?: string;
    icon?: LucideIcon;
    detail?: string;
  }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row gap-2">
      {options.map(({ value: option, label: name, accessibilityLabel, icon: Icon, detail }) => {
        const on = option === value;
        if (filled) {
          return (
            <Press
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={[accessibilityLabel ?? name, detail].filter(Boolean).join(", ")}
              accessibilityState={{ checked: on }}
              onPress={() => onChange(option)}
              className={`flex-1 items-center justify-center gap-1 rounded-2xl px-2 active:opacity-80 ${
                detail ? "min-h-20 py-3" : "min-h-14 py-2"
              } ${on ? "bg-foreground" : "bg-surface-raised"}`}
            >
              <View className="flex-row items-center gap-1.5">
                {Icon && <Icon size={16} color={colors[on ? "background" : "muted-foreground"]} />}
                <Text
                  className={`shrink text-center font-semibold ${detail ? "text-sm" : "text-base"} ${
                    on ? "text-background" : "text-muted-foreground"
                  }`}
                >
                  {name}
                </Text>
              </View>
              {detail && (
                <Text className={`text-sm ${on ? "text-background" : "text-muted-foreground"}`}>
                  {detail}
                </Text>
              )}
            </Press>
          );
        }
        return (
          <Press
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={accessibilityLabel ?? name}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(option)}
            className={`min-h-12 flex-1 flex-row items-center justify-center gap-2 px-2 py-2 active:opacity-80 ${
              strong
                ? `rounded-2xl ${on ? "bg-primary" : raised ? "bg-card" : "bg-surface-raised"}`
                : `rounded-xl border ${on ? "border-primary bg-primary/15" : "border-border"}`
            }`}
          >
            {Icon && <Icon size={18} color={on ? colors.primary : colors["muted-foreground"]} />}
            <Text
              className={`shrink text-center text-base font-semibold ${
                on && strong
                  ? "text-primary-foreground"
                  : on || strong
                    ? "text-foreground"
                    : "text-muted-foreground"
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

/** A few options in one rounded bar: a setting, or the `tabs` of a sheet. */
export function Segments<T extends string>({
  tabs = false,
  label,
  options,
  value,
  onChange,
}: {
  tabs?: boolean;
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className={`flex-row gap-1 ${
        tabs ? "" : "rounded-full border border-border bg-background p-1"
      }`}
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
            className={`flex-1 items-center justify-center active:opacity-80 ${
              tabs
                ? `min-h-12 rounded-lg px-1 ${on ? "bg-background" : ""}`
                : `min-h-11 rounded-full px-2 ${on ? "bg-primary" : ""}`
            }`}
          >
            <Text
              numberOfLines={1}
              className={`${tabs ? "text-sm font-medium" : "text-base font-semibold"} ${
                !on ? "text-muted-foreground" : tabs ? "text-foreground" : "text-primary-foreground"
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
