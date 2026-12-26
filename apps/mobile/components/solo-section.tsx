import { router } from "expo-router";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import { useState } from "react";
import { Switch, View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { isSolo, useAccount } from "../lib/account";
import { useChangeMe } from "../lib/me";
import { Button } from "./button";
import { useColors } from "./colors";
import { FieldError } from "./field";
import { Pill } from "./pill";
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

const LOOK = {
  on: { box: "bg-primary/15", icon: "primary" },
  off: { box: "bg-surface-raised", icon: "muted-foreground" },
  paused: { box: "bg-warning/15", icon: "warning" },
} as const;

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

  const look = LOOK[status];

  async function set(on: boolean) {
    setStep("saving");
    const saved = await change({ selfCoached: on });
    if (saved) void overview.renew();
    setStep(saved ? "idle" : "failed");
  }

  return (
    <View
      className={`gap-4 rounded-2xl border bg-card p-4 md:p-5 ${
        status === "on" ? "border-primary/40" : "border-border"
      }`}
    >
      <View className="flex-row items-start gap-4">
        <View className={`size-12 items-center justify-center rounded-xl ${look.box}`}>
          <Dumbbell size={24} color={colors[look.icon]} />
        </View>
        <View className="flex-1 gap-1">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text accessibilityRole="header" className="text-lg font-bold text-card-foreground">
              {t("title")}
            </Text>
            {status === "paused" && <Pill small tone="warning" label={t("paused")} />}
          </View>
          <SpokenText className="text-base text-muted-foreground md:text-sm">
            {t(`status_${status}`)}
          </SpokenText>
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
