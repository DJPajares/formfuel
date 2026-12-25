import { router } from "expo-router";
import { type ComponentRef, useRef, useState } from "react";
import { type TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import {
  AuthHeading,
  AuthLink,
  AuthScreen,
  EmailField,
  GoogleButton,
  PasswordField,
} from "../components/auth-parts";
import { Button } from "../components/button";
import { CodeForm } from "../components/code-form";
import { FieldError } from "../components/field";
import { signIn, type SignInResult } from "../lib/supabase";

export default function SignInScreen() {
  const t = useTranslations("SignIn");
  const tAuth = useTranslations("Auth");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<"idle" | "busy" | "google" | "missing" | SignInResult>("idle");
  /** Entering the code for an account that was never confirmed. */
  const [confirming, setConfirming] = useState(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const busy = step === "busy" || step === "google" || step === "signedIn";

  async function submit() {
    if (busy) return;
    if (!email.trim() || !password) return setStep("missing");
    setStep("busy");
    // Once signed in, the app leaves this screen.
    setStep(await signIn(email.trim(), password));
  }

  if (confirming) {
    return (
      <AuthScreen>
        <CodeForm
          email={email.trim()}
          reason="signup"
          backLabel={tAuth("backToSignIn")}
          onBack={() => {
            setConfirming(false);
            setStep("idle");
          }}
        />
      </AuthScreen>
    );
  }
  return (
    <AuthScreen>
      <AuthHeading title={t("title")} body={t("intro")} />
      <EmailField
        value={email}
        editable={!busy}
        invalid={step === "invalidCredentials"}
        returnKeyType="next"
        submitBehavior="submit"
        onChangeText={setEmail}
        onSubmitEditing={() => passwordInput.current?.focus()}
      />
      <PasswordField
        ref={passwordInput}
        label={tAuth("passwordLabel")}
        value={password}
        editable={!busy}
        invalid={step === "invalidCredentials"}
        returnKeyType="done"
        onChangeText={setPassword}
        onSubmitEditing={() => void submit()}
      />
      {(step === "missing" || step === "failed") && <FieldError>{t(step)}</FieldError>}
      {(step === "invalidCredentials" || step === "emailNotConfirmed") && (
        <FieldError>{t(step)}</FieldError>
      )}
      {(step === "offline" || step === "rateLimited") && <FieldError>{tAuth(step)}</FieldError>}
      {step === "emailNotConfirmed" && (
        <View className="flex-row">
          <Button variant="secondary" label={t("enterCode")} onPress={() => setConfirming(true)} />
        </View>
      )}
      <View className="flex-row">
        <Button
          label={t(step === "busy" ? "signingIn" : "submit")}
          disabled={busy}
          onPress={() => void submit()}
        />
      </View>
      <AuthLink label={t("forgotPassword")} onPress={() => router.navigate("/forgot-password")} />
      <GoogleButton disabled={busy} onBusy={(on) => setStep(on ? "google" : "idle")} />
      <AuthLink
        before={t("noAccount")}
        label={t("createAccount")}
        onPress={() => router.navigate("/sign-up")}
      />
    </AuthScreen>
  );
}
