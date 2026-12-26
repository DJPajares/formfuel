import { View } from "react-native";
import { Text } from "./text";

const tabular = { fontVariant: ["tabular-nums" as const] };

/** One number of a card, with what it counts under it. It takes its share of a row. */
export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View accessible className="flex-1">
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={tabular}
        className="text-3xl leading-9 font-bold tracking-tight text-card-foreground"
      >
        {value}
      </Text>
      <Text className="text-sm text-muted-foreground">{label}</Text>
    </View>
  );
}

/** One number of a sheet, in a box of its own. */
export function StatTile({
  value,
  label,
  best = false,
}: {
  value: string;
  label: string;
  /** In the color of records. */
  best?: boolean;
}) {
  return (
    <View accessible className="grow gap-0.5 rounded-2xl bg-surface p-3.5">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <Text style={tabular} className={`text-lg font-bold ${best ? "text-pr" : "text-foreground"}`}>
        {value}
      </Text>
    </View>
  );
}
