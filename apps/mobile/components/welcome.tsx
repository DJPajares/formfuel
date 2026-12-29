import { router } from "expo-router";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useState } from "react";
import { Alert, View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { Press } from "./press";
import { useAccount } from "../lib/account";
import { useProgress } from "../lib/progress";
import { signOut } from "../lib/supabase";
import { useBeside } from "./breakpoints";
import { Button } from "./button";
import { useColors } from "./colors";
import { DeleteAccountSheet } from "./delete-account";
import { Screen } from "./screen";

/**
 * For a client without a coach (PRD §3.6): a new account, or one whose coaching ended. They enter
 * their coach's code, and can still look back at the workouts they logged.
 */
export function Welcome() {
  const t = useTranslations("Welcome");
  const tAccount = useTranslations("Account");
  const tDelete = useTranslations("DeleteAccount");
  const colors = useColors();
  const beside = useBeside();
  const { account } = useAccount();
  const progress = useProgress({ accountId: account.id, clientId: account.id });
  const [deleting, setDeleting] = useState(false);

  return (
    <Screen>
      <View className="w-full max-w-2xl gap-6 self-center pt-6">
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
            {t("title")}
          </Text>
          <Text className="text-base text-muted-foreground">{t("intro")}</Text>
        </View>
        <View className="gap-2.5">
          <View className="flex-row">
            <Button
              link
              fit={beside}
              label={t("enterCode")}
              onPress={() => router.navigate("/invite")}
            />
          </View>
          <Text className="text-base text-muted-foreground md:text-sm">{t("enterCodeHint")}</Text>
        </View>
        {(progress.data?.totalWorkouts ?? 0) > 0 && (
          <Press
            accessibilityRole="link"
            onPress={() => router.navigate("/progress")}
            className="min-h-16 flex-row items-center gap-3 rounded-4xl bg-card p-4 active:opacity-80"
          >
            <View className="flex-1">
              <Text className="text-base font-semibold text-card-foreground">{t("history")}</Text>
              <Text className="text-base text-muted-foreground md:text-sm">{t("historyHint")}</Text>
            </View>
            <ChevronRight size={20} color={colors["muted-foreground"]} />
          </Press>
        )}
        <Text className="text-base text-muted-foreground md:text-sm">{t("coachNote")}</Text>
        <View className="gap-1 md:flex-row">
          <View className="flex-row">
            <Button
              variant="ghost"
              fit={beside}
              label={t("useAnother")}
              onPress={() => void signOut().catch(() => Alert.alert(tAccount("signOutFailed")))}
            />
          </View>
          <View className="flex-row">
            <Button
              variant="ghost"
              fit={beside}
              label={tDelete("open")}
              onPress={() => setDeleting(true)}
            />
          </View>
        </View>
      </View>
      {deleting && <DeleteAccountSheet onClose={() => setDeleting(false)} />}
    </Screen>
  );
}
