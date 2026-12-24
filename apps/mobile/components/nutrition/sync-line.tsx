import { Text } from "react-native";
import { useTranslations } from "use-intl";
import { useWaitingToSync } from "../../lib/stored";

/** Whether everything logged has reached the account. */
export function SyncLine({ clientId }: { clientId: string }) {
  const t = useTranslations("Live");
  const waiting = useWaitingToSync(clientId);
  return (
    <Text className="text-sm text-muted-foreground">{t(waiting ? "savedHere" : "synced")}</Text>
  );
}
