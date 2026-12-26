import { PROFILE_LIMITS } from "@formfuel/shared";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../components/text";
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
import { Field, FieldError } from "../components/field";
import { signUp, type SignUpResult } from "../lib/supabase";

/** Email and password, then the emailed code that confirms the account. Or Google. */
export default function SignUpScreen() {
  const t = useTranslations("SignUp");
  const tAuth = useTranslations("Auth");
  const tName = useTranslations("DisplayName");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<
    "idle" | "busy" | "google" | "noName" | "missing" | SignUpResult
  >("idle");
  const busy = step === "busy" || step === "google" || step === "signedIn";

  async function submit() {
    if (busy) return;
    if (!name.trim()) return setStep("noName");
    if (!email.trim() || !password) return setStep("missing");
    setStep("busy");
    setStep(await signUp(name.trim(), email.trim(), password));
  }

  if (step === "codeSent") {
    return (
      <AuthScreen>
        <CodeForm
          email={email.trim()}
          reason="signup"
          backLabel={tAuth("useDifferentEmail")}
          onBack={() => setStep("idle")}
        />
      </AuthScreen>
    );
  }
  return (
    <AuthScreen>
      <AuthHeading title={t("title")} body={t("intro")} />
      <View className="gap-2">
        <View className="flex-row">
          <Field
            label={tName("label")}
            placeholder={t("namePlaceholder")}
            value={name}
            maxLength={PROFILE_LIMITS.displayNameMax}
            editable={!busy}
            invalid={step === "noName"}
            autoCapitalize="words"
            autoComplete="name"
            onChangeText={setName}
          />
        </View>
        <Text className="text-sm text-muted-foreground">{tName("hint")}</Text>
      </View>
      <EmailField value={email} editable={!busy} onChangeText={setEmail} />
      <PasswordField
        isNew
        label={tAuth("passwordLabel")}
        value={password}
        editable={!busy}
        invalid={step === "weakPassword"}
        returnKeyType="done"
        onChangeText={setPassword}
        onSubmitEditing={() => void submit()}
      />
      {(step === "noName" || step === "missing" || step === "failed") && (
        <FieldError>{t(step)}</FieldError>
      )}
      {(step === "weakPassword" || step === "offline" || step === "rateLimited") && (
        <FieldError>{tAuth(step)}</FieldError>
      )}
      <View className="flex-row">
        <Button
          label={t(step === "busy" ? "creating" : "submit")}
          disabled={busy}
          onPress={() => void submit()}
        />
      </View>
      <GoogleButton disabled={busy} onBusy={(on) => setStep(on ? "google" : "idle")} />
      <AuthLink
        before={t("hasAccount")}
        label={t("signIn")}
        onPress={() => router.dismissTo("/sign-in")}
      />
    </AuthScreen>
  );
}
