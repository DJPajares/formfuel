import { useState } from "react";
import { View } from "react-native";
import Copy from "lucide-react-native/icons/copy";
import { Screen } from "../components/screen";
import { TitleFields } from "../components/editor/title-fields";
import { SearchField } from "../components/search-field";
import { ChipRow } from "../components/chip-row";
import { MoreMenu } from "../components/more-menu";
import { MonthGrid } from "../components/calendar/month-grid";
import { BackLink } from "../components/page-title";
import { Text } from "../components/text";
export default function Index() {
  const [title, setTitle] = useState("Upper / Lower, 4 days");
  const [about, setAbout] = useState("Two upper and two lower days. Add a rep before adding load.");
  const [q, setQ] = useState(""); const [chip, setChip] = useState("a"); const [day, setDay] = useState("2026-12-26"); const [hit, setHit] = useState("none");
  return (
    <Screen>
      <BackLink look="arrow" label="Demo Client" to="/" />
      <TitleFields large title={title} description={about} words={{ title: "Title", description: "About", rename: "Rename", describe: "Describe" }} onTitle={setTitle} onDescription={setAbout} />
      <View className="flex-row items-center justify-between"><Text className="text-base text-foreground">{`hit=${hit}`}</Text>
        <MoreMenu label="More options" items={[{ icon: Copy, label: "Duplicate", onPress: () => setHit("dup") }, { icon: Copy, label: "Delete", danger: true, onPress: () => setHit("del") }]} /></View>
      <SearchField round label="Search" placeholder="Search name, muscle, or type" value={q} onChange={setQ} />
      <ChipRow label="Chips" value={chip} onChange={setChip} options={[{ value: "a", label: "All" }, { value: "b", label: "Strength" }, { value: "c", label: "Cardio" }, { value: "d", label: "Warm-up" }, { value: "e", label: "Stretching" }]} />
      <View className="rounded-2xl border border-border bg-card p-2"><MonthGrid month="2026-12-01" onMonth={() => {}} selected={day} onSelect={setDay} today="2026-12-26" entries={[]} /></View>
    </Screen>
  );
}
