import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { deleteAccount } from "../lib/me";
import { holdCalls, signOutEverywhere } from "../lib/supabase";
import { Button } from "./button";
import { Field, FieldError } from "./field";
import { Sheet, SheetBody } from "./sheet";

const ERRORS = { refused: "failed", unknown: "unknown", signOutFailed: "signOutFailed" } as const;

/** Deletes the signed-in person's account (PRD §20.3), after they type the confirmation word. */
export function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations("DeleteAccount");
  const { account, me } = useAccount();
  const [typed, setTyped] = useState("");
  const [step, setStep] = useState<"idle" | "busy" | keyof typeof ERRORS>("idle");
  // The account is gone but signing out failed: that is all that's left to do.
  const [deleted, setDeleted] = useState(false);
  const word = t("confirmWord");
  const busy = step === "busy";
  const blocked = busy || (!deleted && typed.trim().toUpperCase() !== word.toUpperCase());

  // Leaving the screen counts as giving up, and after signing out the next person can call again.
  useEffect(() => () => holdCalls(false), []);

  const close = () => {
    if (!busy && !deleted) onClose();
  };

  async function submit() {
    if (blocked) return;
    setStep("busy");
    if (!deleted) {
      const result = await deleteAccount(account.id);
      if (result !== "deleted") return setStep(result);
      setDeleted(true);
    }
    try {
      // The app then leaves this screen for signing in.
      const everywhere = await signOutEverywhere();
      Alert.alert(t(everywhere ? "done" : "doneHere"));
    } catch {
      setStep("signOutFailed");
    }
  }

  return (
    <Sheet title={t("title")} closeLabel={t("close")} onClose={close}>
      <SheetBody>
        <Text className="text-base text-muted-foreground">{t("yours")}</Text>
        {me.data?.isCoach && <Text className="text-base text-muted-foreground">{t("coach")}</Text>}
        <Text className="text-base text-muted-foreground">{t("signIn")}</Text>
        {!deleted && (
          <View className="flex-row">
            <Field
              label={t("confirmLabel", { word })}
              value={typed}
              editable={!busy}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect={false}
              returnKeyType="done"
              onChangeText={setTyped}
            />
          </View>
        )}
      </SheetBody>
      {step !== "idle" && step !== "busy" && <FieldError>{t(ERRORS[step])}</FieldError>}
      <View className="flex-row gap-3">
        {!deleted && (
          <Button variant="outline" label={t("cancel")} disabled={busy} onPress={close} />
        )}
        <Button
          variant="danger"
          label={t(busy ? "deleting" : deleted ? "signOut" : "delete")}
          disabled={blocked}
          onPress={() => void submit()}
        />
      </View>
    </Sheet>
  );
}
