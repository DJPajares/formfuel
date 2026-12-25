import { useState } from "react";
import { Text, View } from "react-native";
import { Button } from "../components/button";
import { Press } from "../components/press";
import { Screen } from "../components/screen";
import { Sheet as OldSheet, SheetBody as OldBody } from "../components/old-sheet";
import { Sheet, SheetBody, SheetList } from "../components/sheet";
const rows = (n: number) => Array.from({ length: n }, (_, i) => i);
export default function Index() {
  const [open, setOpen] = useState("");
  const [taps, setTaps] = useState(0);
  const row = (i: number) => (
    <Press key={i} onPress={() => setTaps(taps + 1)} className="min-h-14 rounded-xl border border-border p-4">
      <Text className="text-foreground">{`Row ${i}`}</Text>
    </Press>
  );
  const props = { title: `Sheet ${open}`, closeLabel: "Close", onClose: () => setOpen("") };
  return (
    <Screen>
      <Text className="text-foreground">{`state=${open || "none"} taps=${taps}`}</Text>
      {["old", "short", "long", "list"].map((k) => (
        <View key={k} className="flex-row"><Button label={`open ${k}`} onPress={() => setOpen(k)} /></View>
      ))}
      {rows(30).map(row)}
      {open === "old" && <OldSheet {...props}><OldBody>{rows(4).map(row)}</OldBody></OldSheet>}
      {open === "short" && <Sheet {...props}><SheetBody>{rows(4).map(row)}</SheetBody></Sheet>}
      {open === "long" && <Sheet {...props}><SheetBody>{rows(40).map(row)}</SheetBody></Sheet>}
      {open === "list" && (
        <Sheet tall {...props}><SheetList data={rows(60)} keyExtractor={String} renderItem={({ item }) => row(item)} /></Sheet>
      )}
    </Screen>
  );
}
