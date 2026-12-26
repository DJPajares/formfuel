import { useLocalSearchParams } from "expo-router";
import { useTranslations } from "use-intl";
import { WorkoutView } from "../../../../components/progress/workout-view";
import { useAccount } from "../../../../lib/account";
import { useClients } from "../../../../lib/clients";

/** One of a client's workouts, for their coach to read and answer its notes. */
export default function ClientWorkoutScreen() {
  const t = useTranslations("Clients");
  const { account } = useAccount();
  const { clientId, sessionId } = useLocalSearchParams<{ clientId: string; sessionId: string }>();
  // A notification can open this before their list was ever loaded here.
  const { clients } = useClients();
  const client = clients?.find((one) => one.clientId === clientId);
  const name = client ? client.name || t("unnamed") : "";
  return (
    <WorkoutView
      key={sessionId}
      sessionId={sessionId}
      client={clientId === account.id ? undefined : { clientId, name }}
    />
  );
}
