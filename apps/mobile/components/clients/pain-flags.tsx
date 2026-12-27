import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { useTranslations } from "use-intl";
import type { PainFlag } from "../../lib/clients";
import { useDayWord } from "../../lib/day-word";
import { useToday } from "../../lib/use-today";
import { Button } from "../button";
import { FieldError } from "../field";
import { GroupLabel } from "../page-title";
import { Text } from "../text";

/**
 * The pain flags the coach hasn't reviewed, from any workout, finished or not (PRD §15). Nothing
 * when there are none.
 */
export function PainFlags({
  flags,
  acknowledge,
  onReply,
  newest = false,
  onChangePlan,
}: {
  /** Oldest first, as the API sends them. */
  flags: readonly PainFlag[];
  acknowledge: (noteId: string) => Promise<void>;
  /** Opens the reply to one, which reviews it too. Not for coaching yourself. */
  onReply?: (flag: PainFlag) => void;
  /** Only the newest one at first, with a button for the others. */
  newest?: boolean;
  /** Opens where the coach adapts the next session. */
  onChangePlan?: () => void;
}) {
  const t = useTranslations("PainFlags");
  const dayWord = useDayWord();
  const today = useToday();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [all, setAll] = useState(!newest);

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

  if (flags.length === 0) return null;
  return (
    <View className="gap-2.5">
      {/* One flag speaks for itself. */}
      {flags.length > 1 && <GroupLabel>{t("heading", { count: flags.length })}</GroupLabel>}
      {(all ? flags : flags.slice(-1)).map((flag) => {
        const about = flag.wholeWorkout ? t("wholeWorkout") : (flag.subjectName ?? t("anExercise"));
        const from = t("from", {
          workout: flag.sessionTitle ?? t("untitled"),
          day: dayWord(flag.localDate, today),
          about,
        });
        return (
          <View key={flag.id} className="gap-3.5 rounded-4xl bg-danger/12 p-[18px]">
            <View accessible className="gap-1.5">
              <Text className="text-xl leading-7 font-semibold tracking-tight text-foreground">
                {t("quote", { text: flag.body })}
              </Text>
              <Text className="text-base text-muted-foreground">{from}</Text>
            </View>
            {failed === flag.id && <FieldError>{t("failed")}</FieldError>}
            <View className="flex-row flex-wrap gap-2">
              {onReply && (
                <Button
                  fit
                  label={t("reply")}
                  accessibilityLabel={`${t("reply")}, ${from}`}
                  disabled={busy !== null}
                  onPress={() => onReply(flag)}
                />
              )}
              <Button
                fit
                variant="secondary"
                label={t(busy === flag.id ? "acknowledging" : "acknowledge")}
                accessibilityLabel={
                  busy === flag.id ? t("acknowledging") : `${t("acknowledge")}, ${from}`
                }
                disabled={busy !== null}
                onPress={() => void press(flag.id)}
              />
              {onChangePlan && (
                <Button fit variant="ghost" label={t("changeNext")} onPress={onChangePlan} />
              )}
            </View>
          </View>
        );
      })}
      {!all && flags.length > 1 && (
        <View className="flex-row">
          <Button
            fit
            variant="ghost"
            label={t("seeAll", { count: flags.length })}
            onPress={() => setAll(true)}
          />
        </View>
      )}
    </View>
  );
}
