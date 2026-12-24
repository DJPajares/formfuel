import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { pushIsOn, turnPushOff, turnPushOn } from "../lib/push";
import { useAlertState } from "../lib/use-alert-state";
import { Button } from "./button";
import { Section } from "./section";

/** Turns alerts for a closed app on or off, on this phone only. */
export function PushCard() {
  const t = useTranslations("Push");
  const { account, me, canSwitch, view } = useAccount();
  const [on, setOn] = useState(() => pushIsOn(account.id));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** They said no just now; Android may not ask again. */
  const [refused, setRefused] = useState(false);
  const allowed = useAlertState();
  const blocked = (on || refused) && allowed === "off";

  async function toggle() {
    setBusy(true);
    setFailed(false);
    if (on) {
      const off = await turnPushOff(account.id);
      setOn(!off);
      setFailed(!off);
    } else {
      const result = await turnPushOn(account.id, t("channel"));
      setOn(result === "on");
      setRefused(result === "blocked");
      setFailed(result === "failed");
    }
    setBusy(false);
  }

  const news = canSwitch
    ? "bodyBoth"
    : me.data?.isCoach && view === "coach"
      ? "bodyCoach"
      : "bodyClient";
  return (
    <Section title={t(on ? "onTitle" : "offTitle")} body={t(blocked ? "blocked" : news)}>
      {failed && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-danger">
          {t("failed")}
        </Text>
      )}
      <View className="flex-row gap-2">
        {blocked && (
          <Button label={t("openSettings")} onPress={() => void Linking.openSettings()} />
        )}
        {(on || !blocked) && (
          <Button
            variant={on ? "outline" : "primary"}
            label={t(on ? "turnOff" : "turnOn")}
            disabled={busy}
            onPress={() => void toggle()}
          />
        )}
      </View>
    </Section>
  );
}
