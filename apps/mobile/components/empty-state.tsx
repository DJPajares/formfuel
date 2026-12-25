import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useColors } from "./colors";

/** Nothing here yet: says what this place is for and offers the next action. */
export function EmptyState({
  icon: Icon,
  title,
  body,
  children,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View className="items-center gap-3 px-4 py-12">
      <View className="size-12 items-center justify-center rounded-full bg-surface-raised">
        <Icon size={24} color={colors["muted-foreground"]} />
      </View>
      <Text
        accessibilityRole="header"
        className="text-center text-lg font-semibold text-foreground"
      >
        {title}
      </Text>
      <Text className="max-w-prose text-center text-base text-muted-foreground md:text-sm">
        {body}
      </Text>
      {children}
    </View>
  );
}
