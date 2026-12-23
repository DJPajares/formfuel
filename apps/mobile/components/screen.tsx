import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "./colors";

/** A scrolling screen inside the phone's safe area, with a readable width on tablets. */
export function Screen({
  children,
  refreshing,
  onRefresh,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  return (
    <View
      className="flex-1 bg-background"
      style={{ paddingTop: insets.top, paddingRight: insets.right }}
    >
      <ScrollView
        className="flex-1"
        contentContainerClassName="w-full max-w-5xl gap-4 self-center px-4 pt-4 pb-8 md:px-8"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh && (
            <RefreshControl
              refreshing={refreshing ?? false}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors["surface-raised"]}
            />
          )
        }
      >
        {children}
      </ScrollView>
    </View>
  );
}
