import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";
import { Text } from "./text";
import { type Color, useColors } from "./colors";

const TONES = {
  primary: { box: "bg-primary/15", text: "text-primary", icon: "primary" },
  success: { box: "bg-success/15", text: "text-success", icon: "success" },
  warning: { box: "bg-warning/15", text: "text-warning", icon: "warning" },
  coach: { box: "bg-coach/15", text: "text-coach", icon: "coach" },
  danger: { box: "bg-danger/15", text: "text-danger", icon: "danger" },
  pr: { box: "bg-pr/15", text: "text-pr", icon: "pr" },
  quiet: { box: "bg-surface-raised", text: "text-muted-foreground", icon: "muted-foreground" },
} as const satisfies Record<string, { box: string; text: string; icon: Color }>;

/** A short state or label in its color. */
export function Pill({
  label,
  tone = "primary",
  icon: Icon,
  small = false,
}: {
  label: string;
  tone?: keyof typeof TONES;
  icon?: LucideIcon;
  /** Beside a line of text. */
  small?: boolean;
}) {
  const colors = useColors();
  const style = TONES[tone];
  return (
    <View
      className={`shrink flex-row items-center self-start rounded-full ${style.box} ${
        small ? "gap-1 px-2.5 py-0.5" : "gap-1.5 px-3 py-1"
      }`}
    >
      {Icon && <Icon size={small ? 14 : 16} color={colors[style.icon]} style={{ flexShrink: 0 }} />}
      <Text className={`shrink text-sm font-semibold ${style.text}`}>{label}</Text>
    </View>
  );
}
