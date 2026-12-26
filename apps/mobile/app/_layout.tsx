import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Geist_700Bold } from "@expo-google-fonts/geist/700Bold";
import { Geist_800ExtraBold } from "@expo-google-fonts/geist/800ExtraBold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { IntlProvider } from "use-intl";
import { useColors } from "../components/colors";
import { Shell } from "../components/shell";
import { AccountProvider } from "../lib/account";
import { onAccountChange, savedAccount } from "../lib/supabase";
import { applyTheme } from "../lib/theme";
import messages from "../messages/en.json";

applyTheme();

/** The brand's typeface, named as in global.css. */
const FONTS = {
  Geist_400Regular,
  Geist_500Medium,
  Geist_600SemiBold,
  Geist_700Bold,
  Geist_800ExtraBold,
};

export default function RootLayout() {
  const [account, setAccount] = useState(savedAccount);
  useEffect(() => onAccountChange(setAccount), []);
  const [fontsReady, fontsFailed] = useFonts(FONTS);
  // They come with the app, so this is a moment behind the splash screen.
  if (!fontsReady && !fontsFailed) return null;
  const screens = <Screens signedIn={account !== null} />;
  return (
    <IntlProvider locale="en" messages={messages}>
      <StatusBar />
      {account ? (
        <AccountProvider key={account.id} account={account}>
          <Shell>{screens}</Shell>
        </AccountProvider>
      ) : (
        screens
      )}
    </IntlProvider>
  );
}

function Screens({ signedIn }: { signedIn: boolean }) {
  const colors = useColors();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="progress" />
        <Stack.Screen name="workouts/[sessionId]" />
        <Stack.Screen name="calendar" />
        <Stack.Screen name="gyms/exercises" />
        <Stack.Screen name="invite" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="clients/[clientId]/index" />
        <Stack.Screen name="clients/[clientId]/calendar" />
        <Stack.Screen name="clients/[clientId]/session/[scheduledId]" />
        <Stack.Screen name="clients/[clientId]/progress" />
        <Stack.Screen name="clients/[clientId]/workout/[sessionId]" />
        <Stack.Screen name="clients/[clientId]/nutrition" />
        <Stack.Screen name="clients/[clientId]/week" />
        <Stack.Screen name="plans/[planId]" />
        <Stack.Screen
          name="workout/[dayId]"
          options={{ gestureEnabled: false, animation: "none" }}
        />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="sign-up" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
    </Stack>
  );
}
