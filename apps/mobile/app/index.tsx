import { useState } from "react";
import { Text, View } from "react-native";
import { Screen } from "../components/screen";
import { TabHeading } from "../components/tab-heading";
import { Ctx } from "../lib/account";
export default function Index() {
  const [view, setView] = useState("coach");
  return (
    <Ctx value={{ me: { data: { displayName: "Demo Coach" } }, view, canSwitch: true, switchView: setView, inbox: { unread: 3, unreadIn: (v: string) => (v === "client" ? 3 : 0) } }}>
      <Screen>
        <TabHeading><Text className="text-2xl font-bold text-foreground">Clients</Text><Text className="text-foreground">{`state=${view}`}</Text></TabHeading>
        {Array.from({ length: 25 }, (_, i) => <View key={i} className="h-16 rounded-xl border border-border" />)}
      </Screen>
    </Ctx>
  );
}
