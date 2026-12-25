import type { LucideIcon } from "lucide-react-native";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useColors } from "../colors";
import { Press } from "../press";

/** One area of a client's page: its headline, and the way into the rest of it. */
export function HubCard({
  icon: Icon,
  title,
  onPress,
  children,
}: {
  icon?: LucideIcon;
  title: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="link"
      onPress={onPress}
      className="grow gap-3 rounded-2xl border border-border bg-card p-5 active:opacity-80"
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="shrink flex-row items-center gap-2">
          {Icon && <Icon size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />}
          <Text className="shrink text-sm font-semibold tracking-wider text-muted-foreground uppercase">
            {title}
          </Text>
        </View>
        <ArrowRight size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
      </View>
      {children}
    </Press>
  );
}
