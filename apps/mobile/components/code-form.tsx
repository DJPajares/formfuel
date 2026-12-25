import { useState } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { type AuthProblem, type CodeFor, sendCode, verifyCode } from "../lib/supabase";
import { AuthHeading } from "./auth-parts";
import { Button } from "./button";
import { Field, FieldError } from "./field";
import { SpokenText } from "./spoken-text";

/** Asks for the emailed one-time code that confirms a new account or resets a password. */
export function CodeForm({
  email,
  reason,
  backLabel,
  onVerified,
  onBack,
}: {
  email: string;
  reason: CodeFor;
  backLabel: string;
  /** Not needed for a new account: once it is confirmed, the app leaves this screen. */
  onVerified?: () => void;
  onBack: () => void;
}) {
  const t = useTranslations("Auth");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<
    | "idle"
    | "verifying"
    | "resending"
    | "codeResent"
    | "invalidCode"
    | "resendFailed"
    | Exclude<AuthProblem, "failed">
  >("idle");
  const busy = step === "verifying" || step === "resending";

  async function verify() {
    if (busy) return;
    const token = code.replaceAll(/\s/g, "");
    if (!token) return setStep("invalidCode");
    setStep("verifying");
    const problem = await verifyCode(reason, email, token);
    if (problem) return setStep(problem === "failed" ? "invalidCode" : problem);
    onVerified?.();
  }
  async function resend() {
    setStep("resending");
    const problem = await sendCode(reason, email);
    setStep(problem === "failed" ? "resendFailed" : (problem ?? "codeResent"));
  }

  return (
    <>
      <AuthHeading
        title={t(reason === "signup" ? "verifySignupTitle" : "verifyRecoveryTitle")}
        body={t("verifyBody", { email })}
      />
      <View className="flex-row">
        <Field
          label={t("codeLabel")}
          placeholder={t("codePlaceholder")}
          value={code}
          editable={!busy}
          invalid={step === "invalidCode"}
          inputMode="numeric"
          autoComplete="one-time-code"
          returnKeyType="done"
          onChangeText={setCode}
          onSubmitEditing={() => void verify()}
        />
      </View>
      {step === "codeResent" ? (
        <SpokenText className="text-sm text-muted-foreground">{t("codeResent")}</SpokenText>
      ) : (
        step !== "idle" &&
        step !== "verifying" &&
        step !== "resending" && <FieldError>{t(step)}</FieldError>
      )}
      <View className="flex-row">
        <Button
          label={t(step === "verifying" ? "verifying" : "verifyButton")}
          disabled={busy}
          onPress={() => void verify()}
        />
      </View>
      <View className="flex-row gap-3">
        <Button variant="ghost" label={backLabel} disabled={busy} onPress={onBack} />
        <Button
          variant="outline"
          label={t(step === "resending" ? "resendingCode" : "resendCode")}
          disabled={busy}
          onPress={() => void resend()}
        />
      </View>
    </>
  );
}
