import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import type { SaveState } from "../../lib/autosave";
import { Button } from "../button";
import { Sheet } from "../sheet";
import { SpokenText } from "../spoken-text";

/** Whether what was typed has reached the server. */
export function SaveStatus({ state }: { state: SaveState }) {
  const t = useTranslations("Editor");
  if (state !== "saved" && state !== "saving") return null;
  return (
    <View accessible className="h-8 flex-row items-center gap-2">
      <View className={`size-2 rounded-full ${state === "saved" ? "bg-success" : "bg-primary"}`} />
      <Text className="text-sm text-muted-foreground">{t(`save_${state}`)}</Text>
    </View>
  );
}

/** Says that the last changes aren't saved, and why. */
export function SaveWarning({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const t = useTranslations("Editor");
  if (state === "saved" || state === "saving") return null;
  return (
    <View className="flex-row items-center gap-3">
      <SpokenText urgent className="flex-1 text-base font-medium text-danger">
        {t(`save_${state}`)}
      </SpokenText>
      {state === "failed" && (
        <Button fit variant="secondary" label={t("retry")} onPress={onRetry} />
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
