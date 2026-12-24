import { useRouter } from "expo-router";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useColors } from "../components/colors";
import { RestTrial } from "../components/rest-trial";
import { Screen } from "../components/screen";
import { SyncTrial } from "../components/sync-trial";
import { useAccount } from "../lib/account";

/** The checks from ADR 0004's trial, kept until live workout replaces them. */
export default function TestToolsScreen() {
  const t = useTranslations("Trial");
  const router = useRouter();
  const colors = useColors();
  const { account } = useAccount();
  return (
    <Screen>
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("back")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
          className="size-12 items-center justify-center rounded-full active:opacity-80"
        >
          <ArrowLeft size={24} color={colors.foreground} />
        </Pressable>
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
      </View>
      <SyncTrial account={account} />
      <RestTrial />
    </Screen>
  );
}
