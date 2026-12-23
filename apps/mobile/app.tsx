import { StatusBar } from "expo-status-bar";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { IntlProvider, useTranslations } from "use-intl";
import messages from "./messages/en.json";
import { RestTrial } from "./rest-trial";
import { SyncTrial } from "./sync-trial";

// The native trial (ADR 0004, "To prove first"): sign-in, sets that sync once, and how late the
// rest alert is on a locked phone. Real screens replace it.

export function App() {
  return (
    <IntlProvider locale="en" messages={messages}>
      <SafeAreaProvider>
        <StatusBar />
        <Trial />
      </SafeAreaProvider>
    </IntlProvider>
  );
}

function Trial() {
  const t = useTranslations("Trial");
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: insets.bottom + 24 }}
        contentContainerClassName="gap-4 px-4"
        keyboardShouldPersistTaps="handled"
      >
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
        <SyncTrial />
        <RestTrial />
      </ScrollView>
    </View>
  );
}
