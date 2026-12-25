import { router } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import IdCard from "lucide-react-native/icons/id-card";
import MapPin from "lucide-react-native/icons/map-pin";
import Pencil from "lucide-react-native/icons/pencil";
import Settings from "lucide-react-native/icons/settings";
import TrendingUp from "lucide-react-native/icons/trending-up";
import UserPlus from "lucide-react-native/icons/user-plus";
import { useState } from "react";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "../../components/press";
import { AppUpdate } from "../../components/app-update";
import { IconButton } from "../../components/button";
import { Choices } from "../../components/choices";
import { Avatar } from "../../components/clients/avatar";
import { CoachSection } from "../../components/coach-section";
import { useColors } from "../../components/colors";
import { DisplayNameSheet } from "../../components/display-name";
import { TabHeading } from "../../components/tab-heading";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import {
  isSolo,
  type Me,
  useAccount,
  useOpenView,
  type View as AccountView,
} from "../../lib/account";
import { useMyStats } from "../../lib/me";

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
  const tSettings = useTranslations("Settings");
  const tInvite = useTranslations("AcceptInvite");
  const tCoach = useTranslations("CoachProfile");
  const tCard = useTranslations("ProfileCard");
  const [naming, setNaming] = useState(false);
  return (
    <Screen inTabs>
      <TabHeading>
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
      </TabHeading>
      <View className="gap-4 rounded-2xl border border-border bg-card p-4">
        <View className="flex-row items-center gap-3">
          <Avatar name={me.data?.displayName ?? ""} large />
          <View className="flex-1 gap-0.5">
            <Text accessibilityRole="header" className="text-xl font-bold text-card-foreground">
              {me.data?.displayName || (me.data && tCard("noNameTitle"))}
            </Text>
            <Text className="text-sm text-muted-foreground">{account.email}</Text>
            {me.data && <Roles me={me.data} />}
          </View>
          {me.data && (
            <IconButton icon={Pencil} label={tCard("editName")} onPress={() => setNaming(true)} />
          )}
        </View>
        <Numbers view={view} />
      </View>
      {naming && <DisplayNameSheet onClose={() => setNaming(false)} />}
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
            icon={UserPlus}
            title={tInvite("profileTitle")}
            body={tInvite("profileBody")}
            onPress={() => router.navigate("/invite")}
          />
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
        <LinkCard
          icon={IdCard}
          title={tCoach("title")}
          body={tCoach("subtitle")}
          onPress={() => router.navigate("/coach-profile")}
        />
      )}
      <LinkCard
        icon={Settings}
        title={tSettings("title")}
        body={tSettings("subtitle")}
        onPress={() => router.navigate("/settings")}
      />
      <AppUpdate />
    </Screen>
  );
}

/** What the person is here: a coach, a client, their own coach, or several of these. */
function Roles({ me }: { me: Me }) {
  const t = useTranslations("Account");
  const roles = [
    me.isCoach && t("roleCoach"),
    me.hasActiveCoach && t("roleClient"),
    isSolo(me) && t("roleSolo"),
  ].filter(Boolean);
  if (roles.length === 0) return null;
  return <Text className="text-sm font-semibold text-primary">{roles.join(" · ")}</Text>;
}

/** Three of the person's own numbers. Hidden while they can't be asked for. */
function Numbers({ view }: { view: AccountView }) {
  const t = useTranslations("ProfileCard");
  const format = useFormatter();
  const stats = useMyStats();
  const { client, coach } = stats ?? {};
  let numbers: [label: string, value: string][] = [];
  if (view === "client" && client) {
    const { workouts, thisMonth, streak } = client;
    numbers = [
      [t("workouts", { count: workouts }), format.number(workouts)],
      [t("thisMonth"), format.number(thisMonth)],
      [
        t("weekStreak"),
        streak.current > 0 ? t("streakValue", { weeks: streak.current }) : t("streakNone"),
      ],
    ];
  } else if (view === "coach" && coach) {
    const { activeClients, plans, clientWorkoutsThisWeek } = coach;
    numbers = [
      [t("activeClients", { count: activeClients }), format.number(activeClients)],
      [t("plans", { count: plans }), format.number(plans)],
      [t("clientWorkouts"), format.number(clientWorkoutsThisWeek)],
    ];
  }
  if (numbers.length === 0) return null;
  return (
    <View className="flex-row gap-2">
      {numbers.map(([label, value]) => (
        <View key={label} accessible className="flex-1 gap-0.5 rounded-xl bg-surface-raised p-3">
          <Text className="text-xl font-bold text-foreground">{value}</Text>
          <Text className="text-sm text-muted-foreground">{label}</Text>
        </View>
      ))}
    </View>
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
    <Press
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
    </Press>
  );
}
