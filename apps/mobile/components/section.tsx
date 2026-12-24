import type { ReactNode } from "react";
import { Text, View } from "react-native";

export function Section({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <Text accessibilityRole="header" className="text-lg font-semibold text-card-foreground">
        {title}
      </Text>
      {body && <Text className="text-sm text-muted-foreground">{body}</Text>}
      {children}
    </View>
  );
}
