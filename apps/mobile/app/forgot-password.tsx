import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import {
  AuthHeading,
  AuthLink,
  AuthScreen,
  EmailField,
  PasswordField,
} from "../components/auth-parts";
import { Button } from "../components/button";
import { CodeForm } from "../components/code-form";
import { FieldError } from "../components/field";
import { type AuthProblem, type PasswordProblem, sendCode, setNewPassword } from "../lib/supabase";

/** An emailed code, then a new password, which signs the person in. */
export default function ForgotPasswordScreen() {
  const t = useTranslations("ForgotPassword");
  const tAuth = useTranslations("Auth");
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"email" | "code" | "password">("email");
  const [status, setStatus] = useState<"idle" | "busy" | AuthProblem>("idle");
  const busy = status === "busy";

  async function send() {
    if (busy) return;
    if (!email.trim()) return setStatus("failed");
    setStatus("busy");
    const problem = await sendCode("recovery", email.trim());
    setStatus(problem ?? "idle");
    if (!problem) setStep("code");
  }

  if (step === "code") {
    return (
      <AuthScreen>
        <CodeForm
          email={email.trim()}
          reason="recovery"
          backLabel={tAuth("useDifferentEmail")}
          onVerified={() => setStep("password")}
          onBack={() => setStep("email")}
        />
      </AuthScreen>
    );
  }
  if (step === "password") return <NewPassword />;
  return (
    <AuthScreen>
      <AuthHeading title={t("title")} body={t("intro")} />
      <EmailField
        value={email}
        editable={!busy}
        invalid={status === "failed"}
        returnKeyType="done"
        onChangeText={setEmail}
        onSubmitEditing={() => void send()}
      />
      {status === "failed" && <FieldError>{t("sendFailed")}</FieldError>}
      {(status === "offline" || status === "rateLimited") && (
        <FieldError>{tAuth(status)}</FieldError>
      )}
      <View className="flex-row">
        <Button
          label={t(busy ? "sending" : "sendCode")}
          disabled={busy}
          onPress={() => void send()}
        />
      </View>
      <AuthLink label={tAuth("backToSignIn")} onPress={() => router.dismissTo("/sign-in")} />
    </AuthScreen>
  );
}

function NewPassword() {
  const t = useTranslations("ForgotPassword");
  const tAuth = useTranslations("Auth");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "busy" | PasswordProblem>("idle");
  const busy = status === "busy";

  async function save() {
    if (busy) return;
    if (!password) return setStatus("weakPassword");
    setStatus("busy");
    // Once saved, the app leaves this screen, signed in.
    const problem = await setNewPassword(password);
    if (problem) setStatus(problem);
  }

  return (
    <AuthScreen>
      <AuthHeading title={t("newPasswordTitle")} body={t("newPasswordIntro")} />
      <PasswordField
        isNew
        label={t("newPasswordLabel")}
        value={password}
        editable={!busy}
        invalid={status === "weakPassword" || status === "samePassword"}
        returnKeyType="done"
        onChangeText={setPassword}
        onSubmitEditing={() => void save()}
      />
      {status === "failed" && <FieldError>{t("updateFailed")}</FieldError>}
      {status === "samePassword" && <FieldError>{t("samePassword")}</FieldError>}
      {(status === "weakPassword" || status === "offline" || status === "rateLimited") && (
        <FieldError>{tAuth(status)}</FieldError>
      )}
      <View className="flex-row">
        <Button
          label={t(busy ? "updating" : "updateSubmit")}
          disabled={busy}
          onPress={() => void save()}
        />
      </View>
    </AuthScreen>
  );
}
