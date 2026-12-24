import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { IntlProvider } from "use-intl";
import { useColors } from "../components/colors";
import { AccountProvider } from "../lib/account";
import { clearTappedPush, finishForgetting, useTappedPush } from "../lib/push";
import { onReconnect } from "../lib/reconnect";
import { onAccountChange, savedAccount } from "../lib/supabase";
import messages from "../messages/en.json";

export default function RootLayout() {
  const [account, setAccount] = useState(savedAccount);
  useEffect(() => onAccountChange(setAccount), []);
  useEffect(() => {
    finishForgetting();
    return onReconnect(finishForgetting);
  }, []);
  const screens = <Screens signedIn={account !== null} />;
  return (
    <IntlProvider locale="en" messages={messages}>
      <StatusBar />
      {account ? (
        <AccountProvider key={account.id} account={account}>
          {screens}
          <OpenTappedPush />
        </AccountProvider>
      ) : (
        screens
      )}
    </IntlProvider>
  );
}

/** A tapped alert opens the notifications, also when the tap started the app. */
function OpenTappedPush() {
  const tapped = useTappedPush();
  useEffect(() => {
    if (!tapped) return;
    clearTappedPush();
    router.navigate("/notifications");
  }, [tapped]);
  return null;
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
        <Stack.Screen name="notifications" />
        <Stack.Screen name="clients/[clientId]/index" />
        <Stack.Screen name="clients/[clientId]/calendar" />
        <Stack.Screen name="clients/[clientId]/session/[scheduledId]" />
        <Stack.Screen name="clients/[clientId]/progress" />
        <Stack.Screen name="plans/[planId]" />
        <Stack.Screen name="workout/[dayId]" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}
