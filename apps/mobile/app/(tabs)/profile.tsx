import { router } from "expo-router";
import MapPin from "lucide-react-native/icons/map-pin";
import TrendingUp from "lucide-react-native/icons/trending-up";
import UserPlus from "lucide-react-native/icons/user-plus";
import { View } from "react-native";
import { Text } from "../../components/text";
import { useTranslations } from "use-intl";
import { AppUpdate } from "../../components/app-update";
import { CoachProfile } from "../../components/coach-profile";
import { CoachSection } from "../../components/coach-section";
import { useColors } from "../../components/colors";
import { LinkCard } from "../../components/link-card";
import { PageTitle, TextLink } from "../../components/page-title";
import { ProfileCard, ProfileColumns } from "../../components/profile-card";
import { Screen } from "../../components/screen";
import { useAccount } from "../../lib/account";
import { useAvailabilityAnswer } from "../../lib/availability";

export default function ProfileScreen() {
  const { view } = useAccount();
  return view === "coach" ? <CoachProfile /> : <ClientProfile />;
}

function ClientProfile() {
  const t = useTranslations("Profile");
  const tProgress = useTranslations("Progress");
  const tInvite = useTranslations("AcceptInvite");
  return (
    <Screen>
      <PageTitle title={t("title")} />
      <ProfileColumns card={<ProfileCard />}>
        <LinkCard
          icon={TrendingUp}
          title={tProgress("gatewayTitle")}
          body={tProgress("gatewayDescription")}
          onPress={() => router.navigate("/progress")}
        />
        <CoachSection />
        <LinkCard
          icon={UserPlus}
          title={tInvite("profileTitle")}
          body={tInvite("profileBody")}
          onPress={() => router.navigate("/invite")}
        />
        <WhereITrain />
        <AppUpdate />
      </ProfileColumns>
    </Screen>
  );
}

/** The person's gyms. They are changed in Settings. */
function WhereITrain() {
  const t = useTranslations("Gyms");
  const colors = useColors();
  const { data } = useAvailabilityAnswer();
  if (!data) return null;
  const { gyms, exercises, of } = data;
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="min-h-11 flex-row items-center justify-between gap-3">
        <Text accessibilityRole="header" className="text-base font-semibold text-card-foreground">
          {t("profileTitle")}
        </Text>
        <TextLink
          label={t(gyms.length === 0 ? "profileAdd" : "profileEdit")}
          onPress={() => router.navigate("/settings")}
        />
      </View>
      {gyms.length === 0 ? (
        <Text className="text-sm text-muted-foreground">{t("profileEmpty")}</Text>
      ) : (
        <View className="gap-2">
          {gyms.map((gym) => (
            <View
              key={gym.id}
              accessible
              className="min-h-12 flex-row items-center gap-3 rounded-xl bg-surface-raised px-3 py-2"
            >
              <MapPin size={16} color={colors.primary} style={{ flexShrink: 0 }} />
              <Text numberOfLines={1} className="flex-1 text-base font-medium text-foreground">
                {gym.name}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {t("exerciseCount", {
                  count: exercises.filter((exercise) =>
                    of(exercise.exerciseId)?.gymIds.includes(gym.id),
                  ).length,
                })}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
