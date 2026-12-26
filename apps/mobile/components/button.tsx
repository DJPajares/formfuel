import type { LucideIcon } from "lucide-react-native";
import { Text } from "./text";
import { Press } from "./press";
import { type Color, useColors } from "./colors";

const VARIANTS = {
  primary: { box: "bg-primary", text: "text-primary-foreground", icon: "primary-foreground" },
  secondary: {
    box: "bg-secondary",
    text: "text-secondary-foreground",
    icon: "secondary-foreground",
  },
  /** Secondary on a raised surface. */
  card: { box: "bg-card", text: "text-card-foreground", icon: "foreground" },
  outline: {
    box: "border border-border bg-background dark:border-input dark:bg-input/30",
    text: "text-foreground",
    icon: "foreground",
  },
  /** The main action where another card already has a filled one. */
  soft: { box: "border border-primary/30 bg-primary/15", text: "text-primary", icon: "primary" },
  ghost: { box: "", text: "text-foreground", icon: "foreground" },
  quiet: { box: "", text: "text-primary", icon: "primary" },
  quietDanger: { box: "", text: "text-danger", icon: "danger" },
  /** Its label stays neutral: red on the tint is too faint to read. */
  danger: { box: "bg-danger/15", text: "text-foreground", icon: "danger" },
  /** Beside the page's own actions: there when it is needed. */
  muted: { box: "", text: "text-muted-foreground", icon: "muted-foreground" },
  /** On a warning. */
  warning: { box: "bg-warning", text: "text-background", icon: "background" },
} as const;

type Props = {
  label: string;
  accessibilityLabel?: string;
  variant?: keyof typeof VARIANTS;
  icon?: LucideIcon;
  iconColor?: Color;
  /** Its icon filled in, for one that plays or starts. */
  solid?: boolean;
  /** An icon after the label, for a step on. */
  iconAfter?: LucideIcon;
  /** The main action in a workout: taller, for one thumb. */
  large?: boolean;
  /** What a workout is all about, such as logging the set: the largest there is. */
  huge?: boolean;
  /** The one action of a card a page leads with. */
  hero?: boolean;
  /** Over the page, not in it: with a shadow. */
  floating?: boolean;
  /** It opens a page and does nothing else. */
  link?: boolean;
  /** A quieter action in a card. */
  small?: boolean;
  /**
   * As wide as its label, for a button beside a text or a field. Otherwise it takes its share of a
   * row, and a row that has no width of its own then pushes what is beside it to nothing.
   */
  fit?: boolean;
  /** For one that shows and hides something. */
  expanded?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

export function Button({
  label,
  accessibilityLabel,
  variant = "primary",
  icon: Icon,
  iconColor,
  solid = false,
  iconAfter: After,
  large = false,
  huge = false,
  hero = false,
  floating = false,
  link = false,
  small = false,
  fit = false,
  expanded,
  disabled = false,
  onPress,
}: Props) {
  const colors = useColors();
  const style = VARIANTS[variant];
  return (
    <Press
      // Made anew, or its share of a row would start from its label's width (see global.css).
      key={fit ? "fit" : "share"}
      accessibilityRole={link ? "link" : "button"}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-2 active:opacity-80 ${
        fit ? "" : "flex-1"
      } ${huge ? "min-h-16 px-4 py-2" : hero ? "min-h-14 px-6 py-2" : large ? "min-h-14 px-4 py-2" : small ? "min-h-11 px-4 py-2" : "min-h-12 px-4 py-2.5"} rounded-full ${style.box} ${floating ? "shadow-lg" : ""} ${disabled ? "opacity-50" : ""}`}
    >
      {Icon && (
        <Icon
          size={small ? 16 : huge ? 24 : 20}
          color={colors[iconColor ?? style.icon]}
          fill={solid ? colors[style.icon] : "none"}
          style={{ flexShrink: 0 }}
        />
      )}
      <Text
        className={`shrink text-center font-semibold ${small ? "text-sm" : hero || huge ? "text-lg" : "text-base"} ${style.text}`}
      >
        {label}
      </Text>
      {After && <After size={18} color={colors[style.icon]} style={{ flexShrink: 0 }} />}
    </Press>
  );
}

/** A button with only an icon. */
export function IconButton({
  label,
  icon: Icon,
  variant = "ghost",
  solid = false,
  quiet = false,
  wide = false,
  large = false,
  huge = false,
  disabled = false,
  onPress,
}: Omit<
  Props,
  | "accessibilityLabel"
  | "icon"
  | "iconColor"
  | "iconAfter"
  | "fit"
  | "small"
  | "hero"
  | "floating"
  | "link"
  | "expanded"
> & {
  icon: LucideIcon;
  quiet?: boolean;
  /** Takes its share of a row. */
  wide?: boolean;
}) {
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
        wide ? "h-12 flex-1" : huge ? "size-16" : large ? "size-14" : "size-12"
      } rounded-full ${style.box} ${disabled ? "opacity-40" : ""}`}
    >
      <Icon
        size={quiet ? 16 : huge ? 26 : 22}
        color={colors[quiet ? "muted-foreground" : style.icon]}
        fill={solid ? colors[style.icon] : "none"}
      />
    </Press>
  );
}
