import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Stepper } from "../components/live/set-panel";
import { RestBar } from "../components/live/rest-bar";
import { Ring } from "../components/summary";
import { Stat } from "../components/stat";
import { Text } from "../components/text";
const V = ["10", "8", "62.5", "102.5", "1002.5", "1:30"];
export default function I() {
  const [n, setN] = useState(10);
  const [e] = useState(() => new Date(Date.now() + 600000).toISOString());
  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-1 px-4 pt-12 pb-10">
      <Text numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false} style={{ fontSize: 88, lineHeight: 92.4, height: 84 }} className="text-center font-bold text-foreground">OLD</Text>
      <Stepper caption="live" label="Live" value={String(n)} canLower canRaise onStep={(d) => setN(n + d)} />
      {V.map((v) => <Stepper key={v} caption={v} label="V" value={v} canLower canRaise onStep={() => {}} />)}
      <RestBar rest={{ endsAt: e as any, seconds: 900, active: false } as any} upNext={null} alerts={null} onExtend={() => {}} onOver={() => {}} onDone={() => {}} />
      <View className="flex-row gap-2"><Ring value={0.5} label="12/14" size={112} /><Ring value={0.5} label="1,240" size={88} /><Ring value={0.4} label="3" size={56} /></View>
      <View className="flex-row"><Stat value="12,450 kg" label="Volume" /><Stat value="42" label="Sets" /><Stat value="1:05" label="Time" /></View>
    </ScrollView>
  );
}
