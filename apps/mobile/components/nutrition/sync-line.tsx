import { useNetworkState } from "expo-network";
import CloudAlert from "lucide-react-native/icons/cloud-alert";
import LoaderCircle from "lucide-react-native/icons/loader-circle";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { useWaitingToSync } from "../../lib/stored";
import { useColors } from "../colors";

/** What hasn't reached the account yet. With everything there, there is nothing to say. */
export function SyncLine({
  clientId,
  refused = false,
  short = false,
  oneLine = false,
}: {
  clientId: string;
  /** The account turned some of it down. */
  refused?: boolean;
  /** Beside a page's title. Offline the frame around the page says it already. */
  short?: boolean;
  /** Where a second line would cover something. */
  oneLine?: boolean;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  const waiting = useWaitingToSync(clientId);
  const { isInternetReachable } = useNetworkState();
  if (!refused && !waiting) return null;
  if (short && isInternetReachable === false) return null;
  const Icon = refused ? CloudAlert : LoaderCircle;
  return (
    <View className="flex-row items-center gap-1.5">
      <Icon size={14} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
      <Text
        numberOfLines={oneLine ? 1 : undefined}
        maxFontSizeMultiplier={oneLine ? 1.2 : undefined}
        className="shrink text-sm text-muted-foreground"
      >
        {t(refused ? "refused" : short ? "saving" : "savedHere")}
      </Text>
    </View>
  );
}
