import { useState } from "react";
import { Roster } from "../../components/clients/roster";
import { Screen } from "../../components/screen";
import { useAccount } from "../../lib/account";
import { useClients } from "../../lib/clients";

/** The coach's clients and their week (PRD §13). */
export default function ClientsScreen() {
  const { inbox } = useAccount();
  const roster = useClients();
  const [refreshing, setRefreshing] = useState(false);

  async function pull() {
    setRefreshing(true);
    await Promise.all([roster.refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void pull()}>
      <Roster roster={roster} />
    </Screen>
  );
}
