import { entryStatus, type ScheduledEntry, type ScheduledStatus } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import Play from "lucide-react-native/icons/play";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { useColors } from "../colors";
import { Press } from "../press";
import { STATUS_COLOR } from "../schedule-status";
import { Text } from "../text";

const BOX: Record<ScheduledStatus, string> = {
  done: "border-success/40 bg-success/10",
  inProgress: "border-primary/40 bg-primary/10",
  missed: "border-warning/40 bg-warning/10",
  today: "border-border bg-surface-raised",
  upcoming: "border-border bg-surface-raised",
};

/** A workout on a day of the calendar, with its status. */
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
      className={`min-h-12 justify-center rounded-lg border px-2.5 py-1.5 active:opacity-80 ${BOX[status]}`}
    >
      <Text numberOfLines={1} className="text-sm font-semibold text-foreground">
        {entry.title}
      </Text>
      <View className="flex-row items-center gap-1">
        {status === "done" && <Check size={14} color={colors.success} />}
        {status === "inProgress" && <Play size={14} color={colors.primary} />}
        <Text className={`shrink text-xs font-medium ${STATUS_COLOR[status]}`}>
          {t(`status_${status}`)}
        </Text>
      </View>
    </Press>
  );
}
