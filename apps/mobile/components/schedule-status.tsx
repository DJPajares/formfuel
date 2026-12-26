import type { ScheduledStatus } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import Play from "lucide-react-native/icons/play";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { type Color, useColors } from "./colors";
import { Text } from "./text";

/** A scheduled workout's status is always in words too, never by color alone (PRD §8.3). */
export const STATUS_COLOR: Record<ScheduledStatus, string> = {
  done: "text-success",
  inProgress: "text-primary",
  today: "text-muted-foreground",
  upcoming: "text-muted-foreground",
  missed: "text-warning",
};

const ICON: Partial<Record<ScheduledStatus, { icon: typeof Check; color: Color }>> = {
  done: { icon: Check, color: "success" },
  inProgress: { icon: Play, color: "primary" },
};

export function StatusLabel({
  status,
  large = false,
}: {
  status: ScheduledStatus;
  large?: boolean;
}) {
  const t = useTranslations("Schedule");
  const colors = useColors();
  const mark = ICON[status];
  return (
    <View className="flex-row items-center gap-1">
      {mark && <mark.icon size={large ? 16 : 14} color={colors[mark.color]} />}
      <Text className={`font-medium ${large ? "text-base" : "text-sm"} ${STATUS_COLOR[status]}`}>
        {t(`status_${status}`)}
      </Text>
    </View>
  );
}
