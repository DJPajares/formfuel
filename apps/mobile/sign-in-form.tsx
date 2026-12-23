import { type ComponentRef, useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "./button";
import { signIn, type SignInResult } from "./lib/supabase";
import { Section } from "./section";

const INPUT =
  "min-h-12 rounded-xl border border-input px-4 text-base text-foreground placeholder:text-muted-foreground";

export function SignInForm() {
  const t = useTranslations("SignIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Exclude<SignInResult, "signedIn"> | "missing" | null>(null);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  async function submit() {
    if (busy) return;
    if (!email.trim() || !password) return setError("missing");
    setBusy(true);
    setError(null);
    const result = await signIn(email, password).catch(() => "failed" as const);
    // Once signed in, the session listener swaps this form for the sync trial.
    if (result === "signedIn") return;
    setBusy(false);
    setError(result);
  }

  return (
    <Section title={t("title")} body={t("body")}>
      <View className="gap-2">
        <Text className="text-sm font-medium text-foreground">{t("email")}</Text>
        <TextInput
          accessibilityLabel={t("email")}
          className={INPUT}
          value={email}
          onChangeText={setEmail}
          editable={!busy}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          inputMode="email"
          returnKeyType="next"
          onSubmitEditing={() => passwordInput.current?.focus()}
        />
      </View>
      <View className="gap-2">
        <Text className="text-sm font-medium text-foreground">{t("password")}</Text>
        <TextInput
          ref={passwordInput}
          accessibilityLabel={t("password")}
          className={INPUT}
          value={password}
          onChangeText={setPassword}
          editable={!busy}
          autoCapitalize="none"
          autoComplete="current-password"
          secureTextEntry
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
        />
      </View>
      {error && (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          className="text-sm text-danger"
        >
          {t(error)}
        </Text>
      )}
      <View className="flex-row">
        <Button
          label={busy ? t("signingIn") : t("submit")}
          disabled={busy}
          onPress={() => void submit()}
        />
      </View>
    </Section>
  );
}
