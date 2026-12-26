import type { ScheduledStatus } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import Play from "lucide-react-native/icons/play";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { type Color, useColors } from "./colors";
import { useShortDate } from "./calendar/words";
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

/** A dated workout's status, and the date it was planned on when the client moved it. */
export function useStatusText() {
  const t = useTranslations("Schedule");
  const shortDate = useShortDate();
  return (status: ScheduledStatus, movedFrom?: string | null) =>
    movedFrom
      ? t("statusMoved", {
          upcoming: status === "upcoming" ? "yes" : "no",
          status: t(`status_${status}`),
          date: shortDate(movedFrom),
        })
      : t(`status_${status}`);
}

export function StatusLabel({
  status,
  movedFrom,
  large = false,
}: {
  status: ScheduledStatus;
  movedFrom?: string | null;
  large?: boolean;
}) {
  const statusText = useStatusText();
  const colors = useColors();
  const mark = ICON[status];
  return (
    <View className="flex-row items-center gap-1">
      {mark && <mark.icon size={large ? 16 : 14} color={colors[mark.color]} />}
      <Text
        className={`shrink font-medium ${large ? "text-base" : "text-sm"} ${STATUS_COLOR[status]}`}
      >
        {statusText(status, movedFrom)}
      </Text>
    </View>
  );
}
