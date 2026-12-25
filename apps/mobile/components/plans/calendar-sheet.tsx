import { router } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { useTranslations } from "use-intl";
import { useClients } from "../../lib/clients";
import { LoadState } from "../calendar/load-state";
import { PickRow } from "../calendar/pick-row";
import { FieldError } from "../field";
import { Sheet, SheetBody } from "../sheet";

/** Whose calendar a plan goes on. The calendar then asks when it starts. */
export function CalendarSheet({
  planId,
  save,
  onClose,
}: {
  planId: string;
  /** The calendar copies the plan as the server has it, so open changes must be saved first. */
  save?: () => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useTranslations("Plan");
  const tClients = useTranslations("Clients");
  const roster = useClients();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function pick(clientId: string) {
    setBusy(true);
    setFailed(false);
    const saved = save ? await save() : true;
    setBusy(false);
    if (!saved) return setFailed(true);
    onClose();
    router.push({ pathname: "/clients/[clientId]/calendar", params: { clientId, planId } });
  }

  return (
    <Sheet
      title={t("addToCalendar")}
      description={t("addToCalendarBody")}
      closeLabel={t("closeCalendar")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetBody>
        {!roster.clients ? (
          <LoadState answer={roster} error={t("clientsFailed")} />
        ) : roster.clients.length === 0 ? (
          <Text className="text-base text-muted-foreground">{t("noClients")}</Text>
        ) : (
          roster.clients.map(({ clientId, self, name }) => (
            <PickRow
              key={clientId}
              title={self ? t("ownCalendar") : name || tClients("unnamed")}
              disabled={busy}
              onPress={() => void pick(clientId)}
            />
          ))
        )}
        {failed && <FieldError>{t("needsSave")}</FieldError>}
      </SheetBody>
    </Sheet>
  );
}
