import { router } from "expo-router";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { endCoaching } from "../../lib/clients";
import { Button } from "../button";
import { FieldError } from "../field";
import { Sheet } from "../sheet";
import { useSince } from "./since";

/** Since when the coach coaches a client, and ending it: it asks first, then returns to the list. */
export function EndCoachingSheet({
  clientId,
  name,
  since,
  onClose,
}: {
  clientId: string;
  name: string;
  since: string | null;
  onClose: () => void;
}) {
  const t = useTranslations("Clients");
  const tHub = useTranslations("ClientHub");
  const sinceWords = useSince();
  const { account } = useAccount();
  const [step, setStep] = useState<"info" | "asking" | "ending" | "failed">("info");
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

  if (step === "info") {
    return (
      <Sheet
        title={tHub("coachingHeading")}
        description={tHub("coachingSince", { since: sinceWords(since) })}
        closeLabel={t("close")}
        onClose={close}
      >
        <View className="flex-row">
          <Button variant="danger" label={t("end")} onPress={() => setStep("asking")} />
        </View>
      </Sheet>
    );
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
