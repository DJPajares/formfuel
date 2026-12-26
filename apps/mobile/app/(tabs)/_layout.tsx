import { Tabs } from "expo-router/js-tabs";
import { useColors } from "../../components/colors";
import { Welcome } from "../../components/welcome";
import { useAccount } from "../../lib/account";

/** The first page of each tab. The bars that open them belong to the frame around every page. */
export default function TabsLayout() {
  const colors = useColors();
  const { view, newHere } = useAccount();
  if (newHere) return <Welcome />;
  return (
    <Tabs
      tabBar={noBar}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
    >
      <Tabs.Protected guard={view === "client"} redirectTo="clients">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="plan" />
        <Tabs.Screen name="nutrition" />
      </Tabs.Protected>
      <Tabs.Protected guard={view === "coach"} redirectTo="index">
        <Tabs.Screen name="clients" />
        <Tabs.Screen name="plans" />
        <Tabs.Screen name="exercises" />
      </Tabs.Protected>
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

const noBar = () => null;
