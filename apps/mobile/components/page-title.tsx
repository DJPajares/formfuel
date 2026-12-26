import { type Href, router } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useColors } from "./colors";
import { Press } from "./press";

/** The way back to the page above this one, for a page that no tab opens. */
export function BackLink({
  label,
  to,
  look = "chevron",
}: {
  label: string;
  to: Href;
  /** An arrow above a page about a client; a button above the calendar. */
  look?: "chevron" | "arrow" | "button";
}) {
  const colors = useColors();
  const Icon = look === "chevron" ? ChevronLeft : ArrowLeft;
  const button = look === "button";
  return (
    <Press
      accessibilityRole="link"
      onPress={() => (router.canGoBack() ? router.back() : router.replace(to))}
      className={`h-11 flex-row items-center gap-1.5 self-start active:opacity-80 ${
        button ? "rounded-full bg-surface-raised px-3.5" : "-mt-1 -mb-3 pr-3"
      }`}
    >
      <Icon size={16} color={colors[button ? "foreground" : "muted-foreground"]} />
      <Text
        className={`text-sm ${button ? "font-semibold text-foreground" : "font-medium text-muted-foreground"}`}
      >
        {label}
      </Text>
    </Press>
  );
}

/** Back from a page inside another one, such as an exercise in a list of them. */
export function BackRow({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-1 self-start active:opacity-80"
    >
      <ChevronLeft size={20} color={colors.foreground} style={{ flexShrink: 0 }} />
      <Text numberOfLines={1} className="shrink text-base font-medium text-foreground">
        {label}
      </Text>
    </Press>
  );
}

/** The top of a page: its title, with an optional line under it and an action beside it. */
export function PageTitle({
  title,
  description,
  strong = false,
  icon: Icon,
  children,
}: {
  title: string;
  description?: string;
  /** Heavier, on a page about a client. */
  strong?: boolean;
  icon?: LucideIcon;
  /** Beside the title. */
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-1 gap-1">
        <View className="flex-row items-center gap-2">
          {Icon && <Icon size={24} color={colors.primary} style={{ flexShrink: 0 }} />}
          <Text
            accessibilityRole="header"
            className={`shrink text-2xl tracking-tight text-foreground ${
              strong ? "font-extrabold" : "font-semibold md:text-3xl"
            }`}
          >
            {title}
          </Text>
        </View>
        {description && <Text className="text-base text-muted-foreground">{description}</Text>}
      </View>
      {children}
    </View>
  );
}

/** A quiet label above a group of cards. */
export function GroupLabel({ children }: { children: string }) {
  return (
    <Text
      accessibilityRole="header"
      className="mx-1 shrink text-sm font-semibold tracking-wider text-muted-foreground uppercase"
    >
      {children}
    </Text>
  );
}

/** A small action beside a label, such as to the page with all of it. */
export function TextLink({
  icon: Icon,
  label,
  accessibilityLabel = label,
  onPress,
}: {
  icon?: LucideIcon;
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className="-my-2 h-11 flex-row items-center gap-1.5 px-3 active:opacity-80"
    >
      {Icon && <Icon size={16} color={colors.primary} />}
      <Text className="text-sm font-semibold text-primary">{label}</Text>
    </Press>
  );
}
