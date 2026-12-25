import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import type { PainFlag } from "../../lib/clients";
import { calendarDate } from "../../lib/dates";
import { Button } from "../button";
import { useColors } from "../colors";
import { FieldError } from "../field";

/** The pain flags the coach hasn't acknowledged, from any workout, finished or not (PRD §15). */
export function PainFlags({
  flags,
  acknowledge,
}: {
  flags: readonly PainFlag[];
  acknowledge: (noteId: string) => Promise<void>;
}) {
  const t = useTranslations("PainFlags");
  const format = useFormatter();
  const colors = useColors();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function press(id: string) {
    setBusy(id);
    setFailed(null);
    try {
      await acknowledge(id);
      AccessibilityInfo.announceForAccessibility(
        t("acknowledgedStatus", { count: flags.length - 1 }),
      );
    } catch {
      setFailed(id);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        <TriangleAlert size={20} color={colors.danger} />
        <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
          {t("heading", { count: flags.length })}
        </Text>
      </View>
      {flags.map((flag) => {
        const about = flag.wholeWorkout ? t("wholeWorkout") : (flag.subjectName ?? t("anExercise"));
        const date = format.dateTime(calendarDate(flag.localDate), {
          dateStyle: "medium",
          timeZone: "UTC",
        });
        return (
          <View key={flag.id} className="gap-3 rounded-2xl border border-danger/50 bg-card p-4">
            <View accessible className="gap-1">
              <Text className="text-sm text-muted-foreground">
                {t("context", {
                  date,
                  workout: flag.sessionTitle ?? t("untitled"),
                  about,
                })}
              </Text>
              <Text className="text-base text-card-foreground">{flag.body}</Text>
            </View>
            {failed === flag.id && <FieldError>{t("failed")}</FieldError>}
            <View className="flex-row">
              <Button
                variant="outline"
                label={t(busy === flag.id ? "acknowledging" : "acknowledge")}
                accessibilityLabel={
                  busy === flag.id ? t("acknowledging") : t("acknowledgeLabel", { about, date })
                }
                disabled={busy !== null}
                onPress={() => void press(flag.id)}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}
