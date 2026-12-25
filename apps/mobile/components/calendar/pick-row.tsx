import type { LucideIcon } from "lucide-react-native";
import { Text } from "react-native";
import { Press } from "../press";
import { useColors } from "../colors";

/** One thing to pick from a list, with a short detail at its end. */
export function PickRow({
  icon: Icon,
  title,
  detail,
  accessibilityLabel,
  expanded,
  disabled = false,
  onPress,
}: {
  icon?: LucideIcon;
  title: string;
  detail?: string;
  accessibilityLabel?: string;
  /** Set when it opens what is under it instead of picking. */
  expanded?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-12 flex-row items-center gap-3 rounded-xl border border-border px-4 py-2 active:opacity-80 ${
        expanded ? "bg-secondary" : ""
      } ${disabled ? "opacity-50" : ""}`}
    >
      {Icon && <Icon size={18} color={colors["muted-foreground"]} />}
      <Text className="flex-1 text-base font-semibold text-foreground">{title}</Text>
      {detail && <Text className="shrink-0 text-sm text-muted-foreground">{detail}</Text>}
    </Press>
  );
}
