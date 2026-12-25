import { Tabs } from "expo-router/js-tabs";
import Apple from "lucide-react-native/icons/apple";
import ClipboardList from "lucide-react-native/icons/clipboard-list";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import UserRound from "lucide-react-native/icons/user-round";
import Users from "lucide-react-native/icons/users";
import Library from "lucide-react-native/icons/library";
import ListChecks from "lucide-react-native/icons/list-checks";
import { type ColorValue, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { RAIL_WIDTH, SIDEBAR_WIDTH } from "../../components/breakpoints";
import { useColors } from "../../components/colors";
import { Welcome } from "../../components/welcome";
import { useAccount } from "../../lib/account";

type IconProps = { color: ColorValue; size: number };
const TodayIcon = ({ color, size }: IconProps) => <Dumbbell color={color} size={size} />;
const NutritionIcon = ({ color, size }: IconProps) => <Apple color={color} size={size} />;
const ClientsIcon = ({ color, size }: IconProps) => <Users color={color} size={size} />;
const PlansIcon = ({ color, size }: IconProps) => <ClipboardList color={color} size={size} />;
const PlanIcon = ({ color, size }: IconProps) => <ListChecks color={color} size={size} />;
const ExercisesIcon = ({ color, size }: IconProps) => <Library color={color} size={size} />;
const ProfileIcon = ({ color, size }: IconProps) => <UserRound color={color} size={size} />;

/** A bottom bar on phones, a rail on tablets and a sidebar on wider screens (PRD §4.4). */
export default function TabsLayout() {
  const t = useTranslations("Nav");
  const colors = useColors();
  const { view, newHere } = useAccount();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const beside = width >= RAIL_WIDTH;
  const wide = width >= SIDEBAR_WIDTH;
  if (newHere) return <Welcome />;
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
          // The bar sets its own minimum, wider than the labels need.
          ...(wide && { width: 240, minWidth: 240 }),
          ...(!beside && { height: 60 + insets.bottom }),
        },
        tabBarLabelStyle: wide ? undefined : { fontSize: 14, lineHeight: 20 },
        ...(wide && { tabBarActiveBackgroundColor: colors["surface-raised"] }),
        // The coach view has its own color, as on the web.
        tabBarActiveTintColor: view === "coach" ? colors.coach : colors.primary,
        tabBarInactiveTintColor: colors["muted-foreground"],
      }}
    >
      <Tabs.Protected guard={view === "client"} redirectTo="clients">
        <Tabs.Screen name="index" options={{ title: t("today"), tabBarIcon: TodayIcon }} />
        <Tabs.Screen name="plan" options={{ title: t("plan"), tabBarIcon: PlanIcon }} />
        <Tabs.Screen
          name="nutrition"
          options={{ title: t("nutrition"), tabBarIcon: NutritionIcon }}
        />
      </Tabs.Protected>
      <Tabs.Protected guard={view === "coach"} redirectTo="index">
        <Tabs.Screen name="clients" options={{ title: t("clients"), tabBarIcon: ClientsIcon }} />
        <Tabs.Screen name="plans" options={{ title: t("plans"), tabBarIcon: PlansIcon }} />
        <Tabs.Screen
          name="exercises"
          options={{ title: t("exercises"), tabBarIcon: ExercisesIcon }}
        />
      </Tabs.Protected>
      <Tabs.Screen name="profile" options={{ title: t("profile"), tabBarIcon: ProfileIcon }} />
    </Tabs>
  );
}
