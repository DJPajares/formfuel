import { router } from "expo-router";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import TrendingUp from "lucide-react-native/icons/trending-up";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { AppUpdate } from "../../components/app-update";
import { Button } from "../../components/button";
import { Choices } from "../../components/choices";
import { useColors } from "../../components/colors";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { WebButton } from "../../components/web-button";
import { useAccount, type View as AccountView } from "../../lib/account";
import { signOut } from "../../lib/supabase";

export default function ProfileScreen() {
  const t = useTranslations("Profile");
  const tProgress = useTranslations("Progress");
  const colors = useColors();
  const { account, me, view, canSwitch, setView } = useAccount();
  // The other view's first tab exists only once the switch has rendered.
  const switched = useRef(false);
  useEffect(() => {
    if (!switched.current) return;
    switched.current = false;
    router.navigate(view === "coach" ? "/clients" : "/");
  }, [view]);
  const views: { value: AccountView; label: string }[] = [
    { value: "client", label: t("clientView") },
    { value: "coach", label: t("coachView") },
  ];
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
      {canSwitch && (
        <Section
          title={t("viewTitle")}
          body={t(view === "coach" ? "viewBodyCoach" : "viewBodyClient")}
        >
          <Choices
            label={t("viewTitle")}
            options={views}
            value={view}
            onChange={(next) => {
              switched.current = next !== view;
              setView(next);
            }}
          />
        </Section>
      )}
      {view === "client" && (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.navigate("/progress")}
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80"
        >
          <TrendingUp size={24} color={colors.primary} />
          <View className="flex-1 gap-0.5">
            <Text className="text-lg font-semibold text-card-foreground">
              {tProgress("gatewayTitle")}
            </Text>
            <Text className="text-sm text-muted-foreground">{tProgress("gatewayDescription")}</Text>
          </View>
          <ChevronRight size={20} color={colors["muted-foreground"]} />
        </Pressable>
      )}
      {view === "coach" && (
        <Section title={t("webTitle")} body={t("coachWeb")}>
          <WebButton path="/coach/plans" label={t("coachOpen")} />
        </Section>
      )}
      <AppUpdate />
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
