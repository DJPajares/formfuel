import type { LucideIcon } from "lucide-react-native";
import { Text } from "react-native";
import { Press } from "./press";
import { useColors } from "./colors";

const VARIANTS = {
  primary: { box: "bg-primary", text: "text-primary-foreground", icon: "primary-foreground" },
  secondary: {
    box: "bg-secondary",
    text: "text-secondary-foreground",
    icon: "secondary-foreground",
  },
  outline: { box: "border border-border bg-surface", text: "text-foreground", icon: "foreground" },
  ghost: { box: "", text: "text-foreground", icon: "foreground" },
  danger: { box: "border border-danger/50", text: "text-danger", icon: "danger" },
} as const;

type Props = {
  label: string;
  accessibilityLabel?: string;
  variant?: keyof typeof VARIANTS;
  icon?: LucideIcon;
  /** The main action in a workout: taller, for one thumb. */
  large?: boolean;
  /**
   * As wide as its label, for a button beside a text or a field. Otherwise it takes its share of a
   * row, and a row that has no width of its own then pushes what is beside it to nothing.
   */
  fit?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

export function Button({
  label,
  accessibilityLabel,
  variant = "primary",
  icon: Icon,
  large = false,
  fit = false,
  disabled = false,
  onPress,
}: Props) {
  const colors = useColors();
  const style = VARIANTS[variant];
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-2 px-3 active:opacity-80 ${
        fit ? "" : "flex-1"
      } ${
        large ? "min-h-14 rounded-2xl py-2" : "min-h-12 rounded-xl py-3"
      } ${style.box} ${disabled ? "opacity-50" : ""}`}
    >
      {Icon && <Icon size={20} color={colors[style.icon]} style={{ flexShrink: 0 }} />}
      <Text
        className={`shrink text-center text-base ${large ? "font-bold" : "font-semibold"} ${style.text}`}
      >
        {label}
      </Text>
    </Press>
  );
}

/** A round or square button with only an icon. */
export function IconButton({
  label,
  icon: Icon,
  variant = "ghost",
  large = false,
  disabled = false,
  onPress,
}: Omit<Props, "accessibilityLabel" | "icon" | "fit"> & { icon: LucideIcon }) {
  const colors = useColors();
  const style = VARIANTS[variant];
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`items-center justify-center active:opacity-80 ${
        large ? "h-14 w-12 rounded-2xl" : "size-12 rounded-full"
      } ${style.box} ${disabled ? "opacity-40" : ""}`}
    >
      <Icon size={22} color={colors[style.icon]} />
    </Press>
  );
}
