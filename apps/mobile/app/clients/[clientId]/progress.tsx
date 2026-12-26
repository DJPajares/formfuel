import { useLocalSearchParams } from "expo-router";
import { useTranslations } from "use-intl";
import { ProgressView } from "../../../components/progress/progress-view";
import { useAccount } from "../../../lib/account";
import { savedClient } from "../../../lib/clients";

/** A client's streaks, records and logged workouts, for their coach (PRD §13). */
export default function ClientProgressScreen() {
  const t = useTranslations("Clients");
  const { account } = useAccount();
  const { clientId } = useLocalSearchParams<{ clientId: string }>();
  const name = savedClient(account.id, clientId)?.name || t("unnamed");
  return clientId === account.id ? (
    <ProgressView fromClients />
  ) : (
    <ProgressView key={clientId} client={{ clientId, name }} />
  );
}
