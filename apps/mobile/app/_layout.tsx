import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { IntlProvider } from "use-intl";
import { useColors } from "../components/colors";
import { AccountProvider } from "../lib/account";
import { onAccountChange, savedAccount } from "../lib/supabase";
import { applyTheme } from "../lib/theme";
import messages from "../messages/en.json";

applyTheme();

export default function RootLayout() {
  const [account, setAccount] = useState(savedAccount);
  useEffect(() => onAccountChange(setAccount), []);
  const screens = <Screens signedIn={account !== null} />;
  return (
    <IntlProvider locale="en" messages={messages}>
      <StatusBar />
      {account ? (
        <AccountProvider key={account.id} account={account}>
          {screens}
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
        <Stack.Screen name="calendar" />
        <Stack.Screen name="gyms/index" />
        <Stack.Screen name="gyms/exercises" />
        <Stack.Screen name="invite" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="coach-profile" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="clients/[clientId]/index" />
        <Stack.Screen name="clients/[clientId]/calendar" />
        <Stack.Screen name="clients/[clientId]/session/[scheduledId]" />
        <Stack.Screen name="clients/[clientId]/progress" />
        <Stack.Screen name="clients/[clientId]/nutrition" />
        <Stack.Screen name="clients/[clientId]/week" />
        <Stack.Screen name="plans/[planId]" />
        <Stack.Screen name="workout/[dayId]" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="sign-up" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
    </Stack>
  );
}
