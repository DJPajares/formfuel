import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { Press } from "./press";
import { useAccount } from "../lib/account";
import { useChangeMe } from "../lib/me";
import { signOut } from "../lib/supabase";
import { Button } from "./button";
import { DeleteAccountSheet } from "./delete-account";
import { FieldError } from "./field";
import { Screen } from "./screen";

/**
 * For someone who neither coaches nor trains with a plan yet: how will they use the app (PRD §3.6)?
 * Also after their only coach ended coaching, so their account stays in reach.
 */
export function Welcome() {
  const t = useTranslations("Welcome");
  const tAccount = useTranslations("Account");
  const tDelete = useTranslations("DeleteAccount");
  const { openView } = useAccount();
  const change = useChangeMe();
  const [step, setStep] = useState<"idle" | "saving" | "failed">("idle");
  const [deleting, setDeleting] = useState(false);
  const saving = step === "saving";

  async function choose(role: "coach" | "solo") {
    setStep("saving");
    // Solo mode brings the coach tools, to build their own plan (PRD §19).
    if (!(await change(role === "coach" ? { isCoach: true } : { selfCoached: true }))) {
      return setStep("failed");
    }
    openView("coach", role === "solo" ? "own" : undefined);
  }
  const roles = [
    ["coach", () => void choose("coach")],
    ["solo", () => void choose("solo")],
    ["invited", () => router.navigate("/invite")],
  ] as const;

  return (
    <Screen>
      <View className="gap-2 pt-6">
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
        <Text className="text-base text-muted-foreground">{t("intro")}</Text>
      </View>
      <View className="gap-3 lg:flex-row">
        {roles.map(([role, start]) => (
          <Press
            key={role}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving }}
            disabled={saving}
            onPress={start}
            className={`min-h-24 justify-center gap-1 rounded-2xl border border-border bg-card p-4 active:opacity-80 lg:flex-share ${
              saving ? "opacity-50" : ""
            }`}
          >
            <Text className="text-lg font-semibold text-card-foreground">{t(role)}</Text>
            <Text className="text-base text-muted-foreground">{t(`${role}Hint`)}</Text>
          </Press>
        ))}
      </View>
      {step === "failed" && <FieldError>{t("saveFailed")}</FieldError>}
      <View className="gap-1 md:flex-row">
        <View className="flex-row md:flex-share">
          <Button
            variant="ghost"
            label={t("useAnother")}
            disabled={saving}
            onPress={() => void signOut().catch(() => Alert.alert(tAccount("signOutFailed")))}
          />
        </View>
        <View className="flex-row md:flex-share">
          <Button
            variant="ghost"
            label={tDelete("open")}
            disabled={saving}
            onPress={() => setDeleting(true)}
          />
        </View>
      </View>
      {deleting && <DeleteAccountSheet onClose={() => setDeleting(false)} />}
    </Screen>
  );
}
