import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { AppUpdate } from "../../components/app-update";
import { Button } from "../../components/button";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { WebButton } from "../../components/web-button";
import { useAccount } from "../../lib/account";
import { signOut } from "../../lib/supabase";

export default function ProfileScreen() {
  const t = useTranslations("Profile");
  const router = useRouter();
  const { account, me } = useAccount();
  const [signingOut, setSigningOut] = useState(false);
  return (
    <Screen inTabs>
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {me.data?.displayName || t("title")}
        </Text>
        <Text className="text-base text-muted-foreground">
          {t("signedInAs", { email: account.email })}
        </Text>
      </View>
      {me.data?.isCoach && (
        <Section title={t("coachTitle")} body={t("coachBody")}>
          <WebButton path="/coach/clients" label={t("coachOpen")} />
        </Section>
      )}
      <AppUpdate />
      <Section title={t("testTitle")} body={t("testBody")}>
        <View className="flex-row">
          <Button
            variant="secondary"
            label={t("testOpen")}
            onPress={() => router.push("/test-tools")}
          />
        </View>
      </Section>
      <View className="flex-row">
        <Button
          variant="secondary"
          label={t("signOut")}
          disabled={signingOut}
          onPress={() => {
            setSigningOut(true);
            void signOut()
              .catch(() => undefined)
              .finally(() => setSigningOut(false));
          }}
        />
      </View>
    </Screen>
  );
}
