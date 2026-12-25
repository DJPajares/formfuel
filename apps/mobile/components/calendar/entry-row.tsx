import { entryStatus, type ScheduledEntry } from "@formfuel/shared";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { useColors } from "../colors";
import { STATUS_COLOR } from "../schedule-status";

/** A workout on the calendar's chosen day, with its status. */
export function EntryRow({
  entry,
  today,
  onPress,
}: {
  entry: ScheduledEntry;
  today: string;
  onPress: () => void;
}) {
  const t = useTranslations("Schedule");
  const colors = useColors();
  const status = entryStatus(entry, today);
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-14 flex-row items-center gap-3 rounded-xl border border-border bg-background px-4 py-2 active:opacity-80"
    >
      <View className="flex-1">
        <Text className="text-base font-semibold text-foreground">{entry.title}</Text>
        <Text className={`text-sm font-medium ${STATUS_COLOR[status]}`}>
          {t(`status_${status}`)}
        </Text>
      </View>
      <ChevronRight size={20} color={colors["muted-foreground"]} />
    </Press>
  );
}
