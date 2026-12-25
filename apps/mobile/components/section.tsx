import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "./text";

/** A part of a page without a card: its content has cards of its own. */
export function Part({
  title,
  body,
  beside,
  children,
}: {
  title: string;
  body?: string;
  /** At the end of the title's line. */
  beside?: string | null;
  children?: ReactNode;
}) {
  return (
    <View className="gap-3">
      <View className="gap-1">
        <View className="flex-row flex-wrap items-baseline justify-between gap-2">
          <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
            {title}
          </Text>
          {beside && <Text className="text-sm text-muted-foreground">{beside}</Text>}
        </View>
        {body && <Text className="text-sm text-muted-foreground">{body}</Text>}
      </View>
      {children}
    </View>
  );
}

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
    <View className="gap-3 rounded-2xl border border-border bg-card p-5">
      <Text accessibilityRole="header" className="text-lg font-semibold text-card-foreground">
        {title}
      </Text>
      {body && <Text className="text-sm text-muted-foreground">{body}</Text>}
      {children}
    </View>
  );
}
