import X from "lucide-react-native/icons/x";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "./button";

export type Notice = { text: string; undo?: () => void };

/** What just changed, with a way to undo it. Belongs in a screen's footer. */
export function NoticeBar({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  const t = useTranslations("Notice");
  return (
    <View className="flex-row items-center gap-2">
      <Text className="flex-1 text-base text-foreground">{notice.text}</Text>
      {notice.undo && (
        <View className="flex-row">
          <Button variant="secondary" label={t("undo")} onPress={notice.undo} />
        </View>
      )}
      <IconButton icon={X} label={t("dismiss")} onPress={onDismiss} />
    </View>
  );
}
