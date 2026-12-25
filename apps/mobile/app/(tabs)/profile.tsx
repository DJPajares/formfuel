import { router } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import MapPin from "lucide-react-native/icons/map-pin";
import TrendingUp from "lucide-react-native/icons/trending-up";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { AppUpdate } from "../../components/app-update";
import { Button } from "../../components/button";
import { Choices } from "../../components/choices";
import { CoachSection } from "../../components/coach-section";
import { useColors } from "../../components/colors";
import { TabHeading } from "../../components/tab-heading";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { WebButton } from "../../components/web-button";
import { useAccount, useOpenView, type View as AccountView } from "../../lib/account";
import { signOut } from "../../lib/supabase";

export default function ProfileScreen() {
  const t = useTranslations("Profile");
  const tProgress = useTranslations("Progress");
  const tGyms = useTranslations("Gyms");
  const { account, me, view, canSwitch } = useAccount();
  const openView = useOpenView();
  const views: { value: AccountView; label: string }[] = [
    { value: "client", label: t("clientView") },
    { value: "coach", label: t("coachView") },
  ];
  const [signingOut, setSigningOut] = useState(false);
  return (
    <Screen inTabs>
      <TabHeading>
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {me.data?.displayName || t("title")}
        </Text>
        <Text className="text-base text-muted-foreground">
          {t("signedInAs", { email: account.email })}
        </Text>
      </TabHeading>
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
              if (next !== view) openView(next);
            }}
          />
        </Section>
      )}
      {view === "client" && (
        <>
          <CoachSection />
          <LinkCard
            icon={TrendingUp}
            title={tProgress("gatewayTitle")}
            body={tProgress("gatewayDescription")}
            onPress={() => router.navigate("/progress")}
          />
          <LinkCard
            icon={MapPin}
            title={tGyms("title")}
            body={tGyms("description")}
            onPress={() => router.navigate("/gyms")}
          />
        </>
      )}
      {view === "coach" && (
        <Section title={t("webTitle")} body={t("coachWeb")}>
          <WebButton path="/coach/profile" label={t("coachOpen")} />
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

/** Opens a screen of its own. */
function LinkCard({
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
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80"
    >
      <Icon size={24} color={colors.primary} />
      <View className="flex-1 gap-0.5">
        <Text className="text-lg font-semibold text-card-foreground">{title}</Text>
        <Text className="text-sm text-muted-foreground">{body}</Text>
      </View>
      <ChevronRight size={20} color={colors["muted-foreground"]} />
    </Pressable>
  );
}
