import { router } from "expo-router";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { endCoaching } from "../../lib/clients";
import { Button } from "../button";
import { FieldError } from "../field";
import { Sheet } from "../sheet";

/** Asks before the coach stops coaching a client, then returns to the list. */
export function EndCoachingSheet({
  clientId,
  name,
  onClose,
}: {
  clientId: string;
  name: string;
  onClose: () => void;
}) {
  const t = useTranslations("Clients");
  const { account } = useAccount();
  const [step, setStep] = useState<"idle" | "ending" | "failed">("idle");
  const ending = step === "ending";
  // Stays open while ending, so a failure is never hidden.
  const close = () => {
    if (!ending) onClose();
  };

  async function end() {
    setStep("ending");
    if (!(await endCoaching(account.id, clientId))) return setStep("failed");
    AccessibilityInfo.announceForAccessibility(t("ended"));
    onClose();
    router.dismissTo("/clients");
  }

  return (
    <Sheet
      title={t("endConfirm", { name })}
      description={t("endExplain")}
      closeLabel={t("close")}
      onClose={close}
    >
      {step === "failed" && <FieldError>{t("endFailed")}</FieldError>}
      <View className="flex-row gap-3">
        <Button variant="outline" label={t("cancel")} disabled={ending} onPress={close} />
        <Button
          variant="danger"
          label={t(ending ? "ending" : "endConfirmButton")}
          disabled={ending}
          onPress={() => void end()}
        />
      </View>
    </Sheet>
  );
}
