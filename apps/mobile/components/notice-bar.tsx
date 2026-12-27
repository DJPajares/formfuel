import X from "lucide-react-native/icons/x";
import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "./button";

export type Notice = { text: string; undo?: () => void };

/** What just changed, with a way to undo it. Belongs in a screen's footer. */
export function NoticeBar({
  notice,
  onDismiss,
  raised = false,
}: {
  notice: Notice;
  onDismiss: () => void;
  /** In a sheet, where a secondary button would blend in. */
  raised?: boolean;
}) {
  const t = useTranslations("Notice");
  return (
    <View className="flex-row items-center gap-2">
      <Text className="flex-1 text-base text-foreground">{notice.text}</Text>
      {notice.undo && (
        <Button
          fit
          variant={raised ? "card" : "secondary"}
          label={t("undo")}
          onPress={notice.undo}
        />
      )}
      <IconButton icon={X} label={t("dismiss")} onPress={onDismiss} />
    </View>
  );
}
