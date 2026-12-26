import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import { type ComponentProps, type ReactNode, useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "./text";
import { useTranslations } from "use-intl";
import { Press } from "./press";
import { type GoogleResult, signInWithGoogle } from "../lib/google";
import { Button, IconButton } from "./button";
import { Field, FieldError, INPUT, INVALID_INPUT } from "./field";
import { Screen } from "./screen";

// What the screens before signing in share.

/** A narrow form in the middle of the screen. */
export function AuthScreen({ children }: { children: ReactNode }) {
  return (
    <Screen>
      <View className="w-full max-w-md gap-5 self-center pt-6">{children}</View>
    </Screen>
  );
}

export function AuthHeading({ title, body }: { title: string; body: string }) {
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
        {title}
      </Text>
      <Text className="text-base text-muted-foreground">{body}</Text>
    </View>
  );
}

export function EmailField(input: Omit<ComponentProps<typeof Field>, "label">) {
  const t = useTranslations("Auth");
  return (
    <View className="flex-row">
      <Field
        label={t("emailLabel")}
        placeholder={t("emailPlaceholder")}
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        inputMode="email"
        {...input}
      />
    </View>
  );
}

/** A password with a button that shows it. */
export function PasswordField({
  label,
  isNew = false,
  invalid = false,
  ...input
}: {
  label: string;
  /** For a password being chosen, so the phone offers to make and keep one. */
  isNew?: boolean;
  invalid?: boolean;
} & ComponentProps<typeof TextInput>) {
  const t = useTranslations("Auth");
  const [shown, setShown] = useState(false);
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <View className="justify-center">
        <TextInput
          accessibilityLabel={label}
          className={`${invalid ? INVALID_INPUT : INPUT} pr-14`}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={isNew ? "new-password" : "current-password"}
          secureTextEntry={!shown}
          {...input}
        />
        <View className="absolute right-0">
          <IconButton
            icon={shown ? EyeOff : Eye}
            label={t(shown ? "hidePassword" : "showPassword")}
            onPress={() => setShown(!shown)}
          />
        </View>
      </View>
    </View>
  );
}

/** "or", then signing in with Google, which also creates an account. */
export function GoogleButton({
  disabled,
  onBusy,
}: {
  disabled: boolean;
  /** The rest of the form waits while this runs. */
  onBusy: (busy: boolean) => void;
}) {
  const t = useTranslations("SignIn");
  const tAuth = useTranslations("Auth");
  const [step, setStep] = useState<"idle" | "busy" | GoogleResult>("idle");

  async function start() {
    setStep("busy");
    onBusy(true);
    const result = await signInWithGoogle();
    // Once signed in, the app leaves this screen.
    if (result === "signedIn") return;
    onBusy(false);
    setStep(result);
  }

  return (
    <>
      <View className="flex-row items-center gap-3">
        <View className="h-px flex-1 bg-border" />
        <Text className="text-sm text-muted-foreground">{t("or")}</Text>
        <View className="h-px flex-1 bg-border" />
      </View>
      <View className="flex-row">
        <Button
          variant="outline"
          label={t(step === "busy" ? "googleStarting" : "google")}
          disabled={disabled}
          onPress={() => void start()}
        />
      </View>
      {step === "offline" && <FieldError>{tAuth("offline")}</FieldError>}
      {step === "unavailable" && <FieldError>{t("googleUnavailable")}</FieldError>}
      {step === "failed" && <FieldError>{t("googleFailed")}</FieldError>}
    </>
  );
}

/** A quiet link to another screen before signing in, with the words that lead to it. */
export function AuthLink({
  before,
  label,
  onPress,
}: {
  before?: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <View className="flex-row flex-wrap items-center justify-center gap-1">
      {before && <Text className="text-base text-muted-foreground">{before}</Text>}
      <Press
        accessibilityRole="link"
        onPress={onPress}
        className="min-h-12 justify-center px-1 active:opacity-80"
      >
        <Text className="text-base font-semibold text-foreground underline">{label}</Text>
      </Press>
    </View>
  );
}
