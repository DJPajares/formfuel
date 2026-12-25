import { router } from "expo-router";
import { useState } from "react";
import { Switch, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { isSolo, useAccount } from "../lib/account";
import { useChangeMe } from "../lib/me";
import { Button } from "./button";
import { useColors } from "./colors";
import { FieldError } from "./field";
import { SpokenText } from "./spoken-text";

/** Opens the person's own page among their clients, where they plan their training. */
export function SoloSetUp() {
  const t = useTranslations("Solo");
  const { account } = useAccount();
  return (
    <View className="flex-row">
      <Button
        label={t("setUp")}
        onPress={() =>
          router.navigate({
            pathname: "/clients/[clientId]",
            params: { clientId: account.id },
          })
        }
      />
    </View>
  );
}

/** Solo mode on or off (PRD §19). It pauses while they train with a coach's plan. */
export function SoloSection() {
  const t = useTranslations("Solo");
  const colors = useColors();
  const { me, overview } = useAccount();
  const change = useChangeMe();
  const [step, setStep] = useState<"idle" | "saving" | "failed">("idle");
  if (!me.data) return null;
  const { selfCoached } = me.data;
  const status = !selfCoached ? "off" : isSolo(me.data) ? "on" : "paused";

  async function set(on: boolean) {
    setStep("saving");
    const saved = await change({ selfCoached: on });
    if (saved) void overview.renew();
    setStep(saved ? "idle" : "failed");
  }

  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-center gap-3">
        <View className="flex-1 gap-1">
          <Text accessibilityRole="header" className="text-lg font-semibold text-card-foreground">
            {t("title")}
          </Text>
          <SpokenText className="text-sm text-muted-foreground">{t(`status_${status}`)}</SpokenText>
        </View>
        <Switch
          accessibilityLabel={t("title")}
          value={selfCoached}
          disabled={step === "saving"}
          trackColor={{ true: colors.primary, false: colors["surface-raised"] }}
          thumbColor={colors.foreground}
          onValueChange={(on) => void set(on)}
        />
      </View>
      {step === "failed" && <FieldError>{t("saveFailed")}</FieldError>}
      {status === "on" && <SoloSetUp />}
    </View>
  );
}
