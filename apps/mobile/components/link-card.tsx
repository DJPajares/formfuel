import type { LucideIcon } from "lucide-react-native";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import { View } from "react-native";
import { Text } from "./text";
import { useColors } from "./colors";
import { Press } from "./press";

/** Opens a page of its own. */
export function LinkCard({
  icon: Icon,
  title,
  body,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="link"
      onPress={onPress}
      className="min-h-16 flex-row items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 active:opacity-80"
    >
      <View className="size-10 items-center justify-center rounded-full bg-primary/15">
        <Icon size={20} color={colors.primary} />
      </View>
      <View className="flex-1">
        <Text className="text-base font-semibold text-card-foreground">{title}</Text>
        <Text className="text-sm text-muted-foreground">{body}</Text>
      </View>
      <ArrowRight size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
    </Press>
  );
}
