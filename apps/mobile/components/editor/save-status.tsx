import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import type { SaveState } from "../../lib/autosave";
import { Button } from "../button";
import { Sheet } from "../sheet";

/** Whether what was typed has reached the server, with a way to try again. */
export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const t = useTranslations("Editor");
  const bad = state === "failed" || state === "incomplete";
  return (
    <View className="flex-row items-center gap-1">
      <Text
        accessibilityLiveRegion={bad ? "assertive" : "none"}
        className={`text-sm ${bad ? "font-medium text-danger" : "text-muted-foreground"}`}
      >
        {t(`save_${state}`)}
      </Text>
      {state === "failed" && (
        <View className="flex-row">
          <Button variant="ghost" label={t("retry")} onPress={onRetry} />
        </View>
      )}
    </View>
  );
}

/** Asked when they leave and the last changes couldn't be saved. */
export function LeaveSheet({
  incomplete,
  onStay,
  onLeave,
}: {
  incomplete: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  const t = useTranslations("Editor");
  return (
    <Sheet
      title={t("leaveTitle")}
      description={t(incomplete ? "leaveIncomplete" : "leaveFailed")}
      closeLabel={t("stay")}
      onClose={onStay}
    >
      <View className="flex-row gap-3">
        <Button variant="danger" label={t("leave")} onPress={onLeave} />
        <Button label={t("stay")} onPress={onStay} />
      </View>
    </Sheet>
  );
}
