import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import type { SaveState } from "../../lib/autosave";
import { Button } from "../button";
import { Sheet } from "../sheet";

/** Whether what was typed has reached the server. */
export function SaveStatus({ state }: { state: SaveState }) {
  const t = useTranslations("Editor");
  if (state !== "saved" && state !== "saving") return null;
  return <Text className="text-sm text-muted-foreground">{t(`save_${state}`)}</Text>;
}

/** Says that the last changes aren't saved, and why. */
export function SaveWarning({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const t = useTranslations("Editor");
  if (state === "saved" || state === "saving") return null;
  return (
    <View className="flex-row items-center gap-3">
      <Text
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
        className="flex-1 text-base font-medium text-danger"
      >
        {t(`save_${state}`)}
      </Text>
      {state === "failed" && (
        <View className="flex-row">
          <Button variant="secondary" label={t("retry")} onPress={onRetry} />
        </View>
      )}
    </View>
  );
}

/** Asked when they leave and the last changes couldn't be saved. */
export function LeaveSheet({
  state,
  onStay,
  onLeave,
}: {
  state: SaveState;
  onStay: () => void;
  onLeave: () => void;
}) {
  const t = useTranslations("Editor");
  return (
    <Sheet
      title={t("leaveTitle")}
      description={t(
        state === "incomplete"
          ? "leaveIncomplete"
          : state === "refused"
            ? "leaveRefused"
            : "leaveFailed",
      )}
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
