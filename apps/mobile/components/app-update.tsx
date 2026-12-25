import * as Updates from "expo-updates";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useFormatter, useTranslations } from "use-intl";
import { Button } from "./button";
import { Section } from "./section";

/**
 * Shows which version runs and gets a newer one without reinstalling. The app also looks for one
 * at each launch and uses it from the next launch on.
 */
export function AppUpdate() {
  const t = useTranslations("AppUpdate");
  const format = useFormatter();
  const { currentlyRunning, isChecking, isDownloading, isUpdatePending } = Updates.useUpdates();
  const [result, setResult] = useState<"latest" | "failed" | null>(null);
  if (!Updates.isEnabled) return null;

  const check = async () => {
    setResult(null);
    try {
      const found = await Updates.checkForUpdateAsync();
      if (found.isAvailable || found.isRollBackToEmbedded) await Updates.fetchUpdateAsync();
      else setResult("latest");
    } catch {
      setResult("failed");
    }
  };
  const restart = () => void Updates.reloadAsync().catch(() => setResult("failed"));

  const status = isUpdatePending && result !== "failed" ? t("ready") : result && t(result);
  const { createdAt } = currentlyRunning;
  return (
    <Section
      title={t("title")}
      body={
        createdAt &&
        t("running", {
          date: format.dateTime(createdAt, {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
          }),
        })
      }
    >
      {status && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-card-foreground">
          {status}
        </Text>
      )}
      <View className="flex-row">
        {isUpdatePending ? (
          <Button label={t("restart")} onPress={restart} />
        ) : (
          <Button
            variant="secondary"
            label={isDownloading ? t("downloading") : isChecking ? t("checking") : t("check")}
            disabled={isChecking || isDownloading}
            onPress={() => void check()}
          />
        )}
      </View>
    </Section>
  );
}
