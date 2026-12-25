import { router } from "expo-router";
import Bell from "lucide-react-native/icons/bell";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "./press";
import { ViewSwitch } from "./view-switch";
import { useAccount } from "../lib/account";
import { useColors } from "./colors";

/** The top of a tab, with the notifications and the other view beside it. */
export function TabHeading({ children }: { children: ReactNode }) {
  const t = useTranslations("Inbox");
  const format = useFormatter();
  const colors = useColors();
  const { canSwitch, inbox } = useAccount();
  const { unread } = inbox;
  return (
    <View className="flex-row items-start gap-2">
      <View className="flex-1 gap-1">{children}</View>
      <Press
        accessibilityRole="link"
        accessibilityLabel={t("open", { count: unread })}
        onPress={() => router.navigate("/notifications")}
        className="size-12 items-center justify-center rounded-full active:opacity-80"
      >
        <Bell size={24} color={colors.foreground} />
        {unread > 0 && (
          <View className="absolute right-0 top-0 min-h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1">
            <Text className="text-sm font-bold text-primary-foreground">
              {unread > 9 ? t("badgeMany") : format.number(unread)}
            </Text>
          </View>
        )}
      </Press>
      {canSwitch && <ViewSwitch />}
    </View>
  );
}
