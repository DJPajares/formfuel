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
import { Fake } from "../lib/fake";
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
  const [account, setAccount] = useState<any>({id:"x"});
  
  const [fontsReady, fontsFailed] = useFonts(FONTS);
  // They come with the app, so this is a moment behind the splash screen.
  if (!fontsReady && !fontsFailed) return null;
  const screens = <Screens signedIn={account !== null} />;
  return (
    <IntlProvider locale="en" messages={messages}>
      <StatusBar />
      {account ? (
        <Fake>
          <Shell>{screens}</Shell>
        </Fake>
      ) : (
        screens
      )}
    </IntlProvider>
  );
}

function Screens(_: any) {
  const colors = useColors();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}
