import { Tabs } from "expo-router/js-tabs";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import UserRound from "lucide-react-native/icons/user-round";
import { type ColorValue, useWindowDimensions } from "react-native";
import { useTranslations } from "use-intl";
import { useColors } from "../../components/colors";

type IconProps = { color: ColorValue; size: number };
const TodayIcon = ({ color, size }: IconProps) => <Dumbbell color={color} size={size} />;
const ProfileIcon = ({ color, size }: IconProps) => <UserRound color={color} size={size} />;

/** A bottom bar on phones, a rail on tablets and a sidebar on wider screens (PRD §4.4). */
export default function TabsLayout() {
  const t = useTranslations("Nav");
  const colors = useColors();
  const { width } = useWindowDimensions();
  const beside = width >= 768;
  const wide = width >= 1024;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarPosition: beside ? "left" : "bottom",
        tabBarVariant: beside && !wide ? "material" : "uikit",
        tabBarLabelPosition: wide ? "beside-icon" : "below-icon",
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          ...(wide && { width: 240 }),
        },
        tabBarLabelStyle: wide ? undefined : { fontSize: 12, lineHeight: 16 },
        ...(wide && { tabBarActiveBackgroundColor: colors["surface-raised"] }),
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors["muted-foreground"],
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("today"), tabBarIcon: TodayIcon }} />
      <Tabs.Screen name="profile" options={{ title: t("profile"), tabBarIcon: ProfileIcon }} />
    </Tabs>
  );
}
